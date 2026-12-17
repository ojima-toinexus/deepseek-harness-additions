import { describe, expect, it } from "vitest"
import { EDIT_NODE_KIND, type EditRowState, editRowDefinition } from "../src/client/edit-rows"
import { bashMetaOf } from "../src/core/bash-meta"
import { editLoadedNote, editRejectedNote } from "../src/core/transcript"

const STATUS =
  "[harness] turn 2 | context 10 tokens | total in 10 (cached 0) out 1 | 0.1 min elapsed"
const LOADED = editLoadedNote({ before: 6, after: 1 }, 2)
const exited = { kind: "exited", exitCode: 0, durationMs: 10, cwd: "/w" } as const

function toolResult(seq: number, meta: unknown, surfaceOp: unknown = "append") {
  return {
    type: "tool/result",
    seq,
    time: 1,
    surfaceOp,
    data: { turn: 1, step: 2, message: {}, meta },
  }
}

function note(
  seq: number,
  source: Record<string, unknown>,
  value: string,
  surfaceOp: unknown = "append",
) {
  return {
    type: "user/message",
    seq,
    time: 1,
    surfaceOp,
    data: { id: `m${seq}`, role: "user", source, content: [{ type: "text", text: value }] },
  }
}

const NOTICE = { kind: "freehand-edit", form: "notice", summary: "Note about transcript.json" }

function matchOf(event: { type: string }) {
  const handler = editRowDefinition.match[event.type]
  return handler === undefined ? null : handler(event as never)
}

describe("edit row matching", () => {
  it("matches a bash result whose notes say an edit was loaded", () => {
    const event = toolResult(12, bashMetaOf(exited, [LOADED, STATUS]))
    expect(matchOf(event)).toEqual({ id: "command-12", role: "start" })
  })

  it("claims a note that an edit made between turns was loaded", () => {
    expect(matchOf(note(20, NOTICE, LOADED))).toEqual({
      id: "note-20",
      role: "start",
      exclusive: true,
    })
  })

  it.each([
    ["a bash result without an edit", toolResult(3, bashMetaOf(exited, [STATUS]))],
    [
      "a bash result with a rejected edit",
      toolResult(3, bashMetaOf(exited, [editRejectedNote("x"), STATUS])),
    ],
    ["another tool's result", toolResult(3, { cwd: "/w" })],
    [
      "a replaced bash result",
      toolResult(3, bashMetaOf(exited, [LOADED]), { op: "replace", startSeq: 3, endSeq: 3 }),
    ],
    ["a rejected edit note", note(4, NOTICE, editRejectedNote("x"))],
    ["the person's message", note(4, { kind: "user" }, LOADED)],
    [
      "an item added by the edit",
      note(4, { ...NOTICE, summary: "Added from the edited transcript.json" }, "hello"),
    ],
    ["a replaced note", note(4, NOTICE, LOADED, { op: "replace", startSeq: 1, endSeq: 3 })],
  ])("ignores %s", (_name, event) => {
    expect(matchOf(event)).toBeNull()
  })

  it("listens only to results and messages", () => {
    expect(Object.keys(editRowDefinition.match).sort()).toEqual(["tool/result", "user/message"])
  })
})

function contextFor(event: ReturnType<typeof toolResult> | ReturnType<typeof note>, id: string) {
  const location = { kind: "step", turn: { turn: 1 }, step: { step: 2 } }
  const match = { event, role: "start" as const, location }
  const base = {
    key: `k-${id}`,
    kind: EDIT_NODE_KIND,
    id,
    matches: [match],
    start: match,
    current: new Map(),
  }
  const state = editRowDefinition.start({ ...base, state: undefined } as never, match as never)
  return { context: { ...base, state }, state, location }
}

describe("edit row node", () => {
  it("places an edit made by a command right after the command's card", () => {
    const { context, state, location } = contextFor(
      toolResult(12, bashMetaOf(exited, [LOADED, STATUS])),
      "command-12",
    )
    expect(state).toEqual<EditRowState>({
      seq: 12,
      origin: "command",
      edits: [{ before: 6, after: 1, note: LOADED, position: 0 }],
    })
    expect(editRowDefinition.buildViewNode(context as never)).toEqual({
      key: "k-command-12",
      kind: EDIT_NODE_KIND,
      id: "command-12",
      target: "chat",
      anchorSeq: 12.1,
      location,
      visibility: "visible",
      groupTree: "process",
      data: state,
    })
  })

  it("keeps every edit of one command in order", () => {
    const second = editLoadedNote({ before: 1, after: 2 }, 0)
    const { state } = contextFor(toolResult(5, bashMetaOf(exited, [LOADED, second])), "command-5")
    expect(state.edits.map((edit) => [edit.before, edit.after, edit.position])).toEqual([
      [6, 1, 0],
      [1, 2, 1],
    ])
  })

  it("places an edit made between turns at its note", () => {
    const { context, state } = contextFor(note(20, NOTICE, LOADED), "note-20")
    expect(state).toEqual({
      seq: 20,
      origin: "between-turns",
      edits: [{ before: 6, after: 1, note: LOADED, position: 0 }],
    })
    expect(editRowDefinition.buildViewNode(context as never)).toMatchObject({
      anchorSeq: 20,
      groupTree: "process",
    })
  })

  it("builds nothing before its start is loaded", () => {
    const { context } = contextFor(note(20, NOTICE, LOADED), "note-20")
    expect(editRowDefinition.buildViewNode({ ...context, state: undefined } as never)).toBeNull()
  })
})
