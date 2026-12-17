import type {} from "@deepseek-ai/dsh-compaction"
import { freezeMessage, type Message, type UserMessage } from "@deepseek-ai/dsh-llm"
import {
  type SessionEventInput,
  SessionSeq,
  type ToolResultMessage,
} from "@deepseek-ai/dsh-session"
import type { ResolvedBlock, ResolvedEdit, ResolvedOperation } from "../core/types"
import type { UndoPlan } from "./revert"
import { APPENDED_SUMMARY, EDIT_SOURCE } from "./sources"
import { messageAt, pruneInput, type SurfaceSession } from "./surface"

export interface BatchPorts {
  readonly session: SurfaceSession
  estimate(message: Message): number
  newMessage(content: ResolvedBlock[], source: UserMessage["source"]): UserMessage
}

export interface EditBatch {
  inputs: SessionEventInput[]
  deferred: UserMessage[]
  undo: UndoPlan
}

export function editBatch(ports: BatchPorts, edit: ResolvedEdit): EditBatch {
  const batch: EditBatch = { inputs: [], deferred: [], undo: { entries: [], stuck: [] } }
  for (const operation of edit.operations) addOperation(ports, batch, operation)
  return batch
}

function addOperation(ports: BatchPorts, batch: EditBatch, operation: ResolvedOperation): void {
  switch (operation.kind) {
    case "replace-user": {
      const seqs = operation.shadowedSeqs.map(SessionSeq)
      const startSeq = SessionSeq(operation.startSeq)
      const endSeq = SessionSeq(operation.endSeq)
      batch.inputs.push(pruneInput(ports, seqs), [
        "user/message",
        ports.newMessage(operation.content, { kind: EDIT_SOURCE }),
        { surfaceOp: { op: "replace", startSeq, endSeq }, sourceEventSeqs: seqs },
      ])
      recordUserUndo(ports, batch, operation, startSeq, batch.inputs.length - 1)
      return
    }
    case "replace-tool-result": {
      const seq = SessionSeq(operation.seq)
      const event = ports.session.eventAt(seq)
      if (event?.type !== "tool/result") {
        throw new Error(`freehand: surface node ${operation.seq} is not a tool result`)
      }
      const original = freezeMessage<ToolResultMessage>({
        ...event.data.message,
        content: operation.content,
      })
      batch.inputs.push(pruneInput(ports, [seq]), [
        "tool/result",
        { ...event.data, message: original },
        { surfaceOp: { op: "replace", startSeq: seq, endSeq: seq }, sourceEventSeqs: [seq] },
      ])
      batch.undo.entries.push({
        inputIndex: batch.inputs.length - 1,
        restore: { kind: "tool-result", data: event.data },
      })
      return
    }
    case "append-user":
      batch.deferred.push(
        ports.newMessage(operation.content, {
          kind: EDIT_SOURCE,
          form: "notice",
          summary: APPENDED_SUMMARY,
        }),
      )
      batch.undo.stuck.push("a new item was added at the end")
      return
  }
}

function recordUserUndo(
  ports: BatchPorts,
  batch: EditBatch,
  operation: Extract<ResolvedOperation, { kind: "replace-user" }>,
  startSeq: SessionSeq,
  inputIndex: number,
): void {
  const first = operation.shadowedSeqs[0]
  const last = operation.shadowedSeqs.at(-1)
  if (first === last && first !== undefined) {
    const original = messageAt(ports, startSeq)
    if (original.role === "user") {
      batch.undo.entries.push({
        inputIndex,
        restore: { kind: "user", content: original.content, source: original.source },
      })
      return
    }
    batch.undo.stuck.push(`item ${first} was replaced by one item`)
    return
  }
  batch.undo.stuck.push(`items ${first}-${last} were replaced by one item`)
}
