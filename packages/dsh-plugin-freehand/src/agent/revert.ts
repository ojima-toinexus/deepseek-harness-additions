import type { RequestErrorAction } from "@deepseek-ai/dsh-agent"
import type {} from "@deepseek-ai/dsh-compaction"
import type {
  ContentBlock,
  LlmFailure,
  Message,
  MessageSource,
  UserMessage,
} from "@deepseek-ai/dsh-llm"
import type {
  Session,
  SessionEvent,
  SessionEventInput,
  SessionEventMap,
  SessionSeq,
} from "@deepseek-ai/dsh-session"
import { keptEdits, revertFailureNote, revertNote } from "../core/revert"
import { pruneInput } from "./surface"

export type UndoRestore =
  | {
      readonly kind: "user"
      readonly content: readonly ContentBlock[]
      readonly source: MessageSource
    }
  | { readonly kind: "tool-result"; readonly data: SessionEventMap["tool/result"] }

export interface UndoEntry {
  readonly inputIndex: number
  readonly restore: UndoRestore
}

export interface UndoPlan {
  entries: UndoEntry[]
  stuck: string[]
}

export type UndoAction =
  | {
      readonly kind: "user"
      readonly seq: SessionSeq
      readonly content: readonly ContentBlock[]
      readonly source: MessageSource
    }
  | {
      readonly kind: "tool-result"
      readonly seq: SessionSeq
      readonly data: SessionEventMap["tool/result"]
    }

export interface PendingEdit {
  readonly actions: readonly UndoAction[]
  readonly stuck: readonly string[]
}

export interface PendingWindow {
  readonly edit: PendingEdit
  readonly earlier: number
}

export interface RevertOutcome {
  readonly restored: number
  readonly retry: boolean
}

export type RevertSession = Pick<Session, "surface" | "eventAt" | "deriveEventMessage" | "append">

export interface RevertPorts {
  readonly session: RevertSession
  estimate(message: Message): number
  newMessage(content: readonly ContentBlock[], source: MessageSource): UserMessage
  note(text: string): SessionEventInput
}

export class EditHistory {
  private readonly windows = new Map<string, PendingWindow>()

  record(sessionId: string, edit: PendingEdit): void {
    const previous = this.windows.get(sessionId)
    this.windows.set(sessionId, {
      edit,
      earlier: previous === undefined ? 0 : previous.earlier + 1,
    })
  }

  take(sessionId: string): PendingWindow | null {
    const window = this.windows.get(sessionId) ?? null
    this.windows.delete(sessionId)
    return window
  }

  clear(sessionId: string): void {
    this.windows.delete(sessionId)
  }
}

export function pendingEdit(undo: UndoPlan, events: readonly SessionEvent[]): PendingEdit {
  return {
    actions: undo.entries.map((entry) => actionOf(entry, events)),
    stuck: undo.stuck,
  }
}

export function revertInputs(ports: RevertPorts, edit: PendingEdit): SessionEventInput[] {
  const inputs: SessionEventInput[] = []
  for (const action of edit.actions) {
    const seq = action.seq
    inputs.push(pruneInput(ports, [seq]))
    if (action.kind === "user") {
      inputs.push(["user/message", ports.newMessage(action.content, action.source), replaceOp(seq)])
      continue
    }
    inputs.push(["tool/result", action.data, replaceOp(seq)])
  }
  return inputs
}

export function recoverRejectedEdit(
  ports: RevertPorts,
  window: PendingWindow,
  error: string,
): RevertOutcome {
  const notUndone = notUndoneOf(window)
  try {
    ports.session.append([
      ...revertInputs(ports, window.edit),
      ports.note(revertNote({ undone: window.edit.actions.length, notUndone, error })),
    ])
    return { restored: window.edit.actions.length, retry: true }
  } catch (failure) {
    ports.session.append([ports.note(revertFailureNote(messageOf(failure), error))])
    return { restored: 0, retry: false }
  }
}

export function handleRequestError(
  history: EditHistory,
  session: Pick<Session, "id">,
  ports: RevertPorts,
  failure: LlmFailure,
): RequestErrorAction | null {
  if (statusOf(failure) !== 400) return null
  const window = history.take(session.id)
  if (window === null) return null
  const outcome = recoverRejectedEdit(ports, window, failure.message)
  return outcome.retry ? { kind: "retry" } : null
}

function statusOf(failure: LlmFailure): number | null {
  if (failure.status !== undefined) return failure.status
  const match = /^(\d{3})\b/.exec(failure.message)
  return match === null ? null : Number(match[1])
}

function notUndoneOf(window: PendingWindow): string[] {
  return window.earlier === 0
    ? [...window.edit.stuck]
    : [...window.edit.stuck, keptEdits(window.earlier)]
}

function actionOf(entry: UndoEntry, events: readonly SessionEvent[]): UndoAction {
  const seq = events[entry.inputIndex]?.seq
  if (seq === undefined) {
    throw new Error(`freehand: the replacement at input ${entry.inputIndex} was not recorded`)
  }
  return { ...entry.restore, seq }
}

function replaceOp(seq: SessionSeq): {
  surfaceOp: { op: "replace"; startSeq: SessionSeq; endSeq: SessionSeq }
  sourceEventSeqs: SessionSeq[]
} {
  return { surfaceOp: { op: "replace", startSeq: seq, endSeq: seq }, sourceEventSeqs: [seq] }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
