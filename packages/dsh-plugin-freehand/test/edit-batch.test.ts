import type { TextBlock, UserMessage } from "@deepseek-ai/dsh-llm"
import { describe, expect, it } from "vitest"
import { type BatchPorts, editBatch } from "../src/agent/edit-batch"
import type { ResolvedEdit } from "../src/core/types"
import { assistant, call, image, text as node, system, tool, user } from "./nodes"
import { fakeSession } from "./session-support"

function text(value: string): TextBlock {
  return { type: "text", text: value }
}

const nodes = [
  system(0, "prompt"),
  user(1, node("task")),
  assistant(2, call("c1", "cat big")),
  tool(3, "c1", "very long output"),
  assistant(4, call("c2", "ls")),
]

function setup() {
  let next = 0
  const ports: BatchPorts = {
    session: fakeSession(nodes) as never,
    estimate: (message) =>
      message.content[0]?.type === "text" ? message.content[0].text.length : 1,
    newMessage: (content, source) => {
      next += 1
      return { id: `new-${next}`, role: "user", content, source } as unknown as UserMessage
    },
  }
  return ports
}

function edit(operations: ResolvedEdit["operations"]): ResolvedEdit {
  return { operations, counts: { before: 4, after: 3 } }
}

describe("edit batch", () => {
  it("prices and replaces a range with one fresh user message", () => {
    const content = [text("summary"), image("sha256:a")]
    const batch = editBatch(
      setup(),
      edit([
        {
          kind: "replace-user",
          startSeq: 1,
          endSeq: 3,
          shadowedSeqs: [1, 2, 3],
          content: [text("summary"), image("sha256:a")],
        },
      ]),
    )
    expect(batch.deferred).toEqual([])
    expect(batch.inputs).toEqual([
      [
        "compaction/prune",
        {
          shadowedRange: { start: 1, end: 3 },
          shadowedSeqs: [1, 2, 3],
          shadowedTokenCount: 4 + 1 + 16,
        },
      ],
      [
        "user/message",
        { id: "new-1", role: "user", content, source: { kind: "freehand-edit" } },
        { surfaceOp: { op: "replace", startSeq: 1, endSeq: 3 }, sourceEventSeqs: [1, 2, 3] },
      ],
    ])
  })

  it("replaces only the content of a tool result", () => {
    const batch = editBatch(
      setup(),
      edit([{ kind: "replace-tool-result", seq: 3, content: [text("short")] }]),
    )
    const original = tool(3, "c1", "very long output").message
    expect(batch.inputs).toEqual([
      [
        "compaction/prune",
        { shadowedRange: { start: 3, end: 3 }, shadowedSeqs: [3], shadowedTokenCount: 16 },
      ],
      [
        "tool/result",
        { turn: 1, step: 2, message: { ...original, content: [text("short")] } },
        { surfaceOp: { op: "replace", startSeq: 3, endSeq: 3 }, sourceEventSeqs: [3] },
      ],
    ])
    const replacement = batch.inputs[1]?.[1] as { message: object } | undefined
    expect(Object.isFrozen(replacement?.message)).toBe(true)
  })

  it("defers new items at the end as notices", () => {
    const batch = editBatch(
      setup(),
      edit([{ kind: "append-user", content: [text("note to self")] }]),
    )
    expect(batch.inputs).toEqual([])
    expect(batch.deferred).toEqual([
      {
        id: "new-1",
        role: "user",
        content: [text("note to self")],
        source: {
          kind: "freehand-edit",
          form: "notice",
          summary: "Added from the edited transcript.json",
        },
      },
    ])
  })

  it("keeps the plan order", () => {
    const batch = editBatch(
      setup(),
      edit([
        {
          kind: "replace-user",
          startSeq: 1,
          endSeq: 1,
          shadowedSeqs: [1],
          content: [text("new task")],
        },
        { kind: "replace-tool-result", seq: 3, content: [text("short")] },
        { kind: "append-user", content: [text("end")] },
      ]),
    )
    expect(batch.inputs.map((input) => input[0])).toEqual([
      "compaction/prune",
      "user/message",
      "compaction/prune",
      "tool/result",
    ])
    expect(batch.deferred).toHaveLength(1)
  })

  it("records how to undo a rewritten user item", () => {
    const batch = editBatch(
      setup(),
      edit([
        {
          kind: "replace-user",
          startSeq: 1,
          endSeq: 1,
          shadowedSeqs: [1],
          content: [text("new task")],
        },
      ]),
    )
    expect(batch.undo).toEqual({
      entries: [
        {
          inputIndex: 1,
          restore: {
            kind: "user",
            content: [node("task")],
            source: { kind: "user" },
          },
        },
      ],
      stuck: [],
    })
  })

  it("records how to undo a rewritten tool result", () => {
    const batch = editBatch(
      setup(),
      edit([{ kind: "replace-tool-result", seq: 3, content: [text("short")] }]),
    )
    expect(batch.undo).toEqual({
      entries: [
        {
          inputIndex: 1,
          restore: {
            kind: "tool-result",
            data: { turn: 1, step: 2, message: tool(3, "c1", "very long output").message },
          },
        },
      ],
      stuck: [],
    })
  })

  it("says which replacements it cannot undo", () => {
    const batch = editBatch(
      setup(),
      edit([
        {
          kind: "replace-user",
          startSeq: 1,
          endSeq: 3,
          shadowedSeqs: [1, 2, 3],
          content: [text("summary")],
        },
        {
          kind: "replace-user",
          startSeq: 4,
          endSeq: 4,
          shadowedSeqs: [4],
          content: [text("done")],
        },
        { kind: "append-user", content: [text("note")] },
      ]),
    )
    expect(batch.undo).toEqual({
      entries: [],
      stuck: [
        "items 1-3 were replaced by one item",
        "item 4 was replaced by one item",
        "a new item was added at the end",
      ],
    })
  })

  it("fails on a tool replacement over a node that is not a tool result", () => {
    expect(() =>
      editBatch(setup(), edit([{ kind: "replace-tool-result", seq: 1, content: [text("x")] }])),
    ).toThrow("not a tool result")
  })
})
