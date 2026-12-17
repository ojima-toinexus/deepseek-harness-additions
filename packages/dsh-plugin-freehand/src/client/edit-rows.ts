import { EDIT_SOURCE } from "../agent/sources"
import { readBashMeta } from "../core/bash-meta"
import { type LoadedEdit, loadedEditOf } from "../core/edit-note"

export const EDIT_NODE_KIND = "freehand-edit"

const COMMAND_ROW_OFFSET = 0.1

export type EditOrigin = "command" | "between-turns"

export interface EditRowEdit extends LoadedEdit {
  readonly position: number
}

export interface EditRowState {
  readonly seq: number
  readonly origin: EditOrigin
  readonly edits: readonly EditRowEdit[]
}

export interface EditEvent {
  readonly type: string
  readonly seq: number
  readonly surfaceOp?: unknown
  readonly data: unknown
}

export interface EditMatch {
  readonly id: string
  readonly role: "start"
  readonly exclusive?: true
}

interface EditStartMatch {
  readonly event: EditEvent
  readonly location: unknown
}

export interface EditRowContext {
  readonly key: string
  readonly id: string
  readonly start: EditStartMatch | undefined
  readonly state: EditRowState | undefined
}

export interface EditRowNode {
  readonly key: string
  readonly kind: typeof EDIT_NODE_KIND
  readonly id: string
  readonly target: "chat"
  readonly anchorSeq: number
  readonly location: unknown
  readonly visibility: "visible"
  readonly groupTree: "process"
  readonly data: EditRowState
}

export const editRowDefinition = {
  kind: EDIT_NODE_KIND,
  target: "chat",
  match: {
    "tool/result": (event: EditEvent): EditMatch | null =>
      commandEdits(event).length === 0 ? null : { id: `command-${event.seq}`, role: "start" },
    "user/message": (event: EditEvent): EditMatch | null =>
      noteEdit(event) === null ? null : { id: `note-${event.seq}`, role: "start", exclusive: true },
  } as Readonly<Record<string, (event: EditEvent) => EditMatch | null>>,
  start: (_context: EditRowContext, match: EditStartMatch): EditRowState => stateOf(match.event),
  update: (context: EditRowContext & { readonly state: EditRowState }): EditRowState =>
    context.state,
  buildViewNode: (context: EditRowContext): EditRowNode | null => {
    const { state, start } = context
    if (state === undefined || start === undefined) return null
    return {
      key: context.key,
      kind: EDIT_NODE_KIND,
      id: context.id,
      target: "chat",
      anchorSeq: state.origin === "command" ? state.seq + COMMAND_ROW_OFFSET : state.seq,
      location: start.location,
      visibility: "visible",
      groupTree: "process",
      data: state,
    }
  },
}

function stateOf(event: EditEvent): EditRowState {
  if (event.type === "tool/result") {
    return { seq: event.seq, origin: "command", edits: positioned(commandEdits(event)) }
  }
  const edit = noteEdit(event)
  if (edit === null) throw new Error(`freehand: event ${event.seq} carries no loaded edit`)
  return { seq: event.seq, origin: "between-turns", edits: positioned([edit]) }
}

function positioned(edits: readonly LoadedEdit[]): EditRowEdit[] {
  return edits.map((edit, position) => ({ ...edit, position }))
}

function commandEdits(event: EditEvent): LoadedEdit[] {
  if (event.surfaceOp !== "append" || !isRecord(event.data)) return []
  const meta = readBashMeta(event.data.meta)
  if (meta === null) return []
  return meta.notes.flatMap((note) => {
    const edit = loadedEditOf(note)
    return edit === null ? [] : [edit]
  })
}

function noteEdit(event: EditEvent): LoadedEdit | null {
  if (event.surfaceOp !== "append" || !isRecord(event.data)) return null
  const { source, content } = event.data
  if (!isRecord(source) || source.kind !== EDIT_SOURCE || !Array.isArray(content)) return null
  const [only] = content
  if (content.length !== 1 || !isRecord(only) || only.type !== "text") return null
  return typeof only.text === "string" ? loadedEditOf(only.text) : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
