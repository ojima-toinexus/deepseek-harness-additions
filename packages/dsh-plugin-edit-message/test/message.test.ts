import { describe, expect, it } from "vitest"
import {
  type ChatSnapshot,
  editableMessage,
  editUnavailable,
  findMessageNode,
  type MessageNode,
} from "../src/client/message"

function userNode(overrides: Partial<MessageNode> = {}): MessageNode {
  return {
    kind: "user",
    data: { messageId: "m1", content: [{ type: "text", text: "hi" }] },
    location: { kind: "step", turn: { turn: 3, start: { seq: 40 } }, step: { step: 1 } },
    ...overrides,
  }
}

function snapshot(nodes: MessageNode[]): ChatSnapshot {
  return { nodes: { values: () => nodes } }
}

describe("editableMessage", () => {
  it("accepts the prompt that opens a turn", () => {
    expect(editableMessage(userNode())).toEqual({
      turn: 3,
      turnStartSeq: 40,
      content: [{ type: "text", text: "hi" }],
      parts: { text: "hi", images: [], hasFiles: false },
    })
  })

  it("rejects steering, later steps, and turns without a known start", () => {
    expect(editableMessage(userNode({ kind: "steering" }))).toBeUndefined()
    expect(
      editableMessage(
        userNode({
          location: { kind: "step", turn: { turn: 3, start: { seq: 40 } }, step: { step: 2 } },
        }),
      ),
    ).toBeUndefined()
    expect(
      editableMessage(
        userNode({ location: { kind: "step", turn: { turn: 3 }, step: { step: 1 } } }),
      ),
    ).toBeUndefined()
    expect(editableMessage(userNode({ location: { kind: "session" } }))).toBeUndefined()
  })
})

describe("findMessageNode", () => {
  it("returns the user node carrying the message id", () => {
    const node = userNode()
    expect(findMessageNode(snapshot([userNode({ kind: "steering" }), node]), "m1")).toBe(node)
  })

  it("ignores other messages and kinds", () => {
    expect(
      findMessageNode(snapshot([userNode({ data: { messageId: "m2" } })]), "m1"),
    ).toBeUndefined()
    expect(findMessageNode(snapshot([]), "m1")).toBeUndefined()
  })
})

describe("editUnavailable", () => {
  it("reports the first reason that blocks editing", () => {
    expect(editUnavailable({ forkAllowed: false, running: true, hasFiles: true })).toBe("noAccess")
    expect(editUnavailable({ forkAllowed: true, running: true, hasFiles: true })).toBe("running")
    expect(editUnavailable({ forkAllowed: true, running: false, hasFiles: true })).toBe("files")
    expect(editUnavailable({ forkAllowed: true, running: false, hasFiles: false })).toBeUndefined()
  })
})
