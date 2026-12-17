import { describe, expect, it } from "vitest"
import { planEdit } from "../src/core/planner"
import { transcriptDocument } from "../src/core/transcript"
import type { EditedItem, EditPlanResult, SurfaceNode } from "../src/core/types"
import {
  assistant,
  call,
  developer,
  file,
  image,
  sourceKind,
  system,
  text,
  tool,
  user,
  userFrom,
} from "./nodes"

const nodes: SurfaceNode[] = [
  system(0, "You are a coding agent."),
  developer(1, { type: "tool-addition", toolName: "bash" }),
  user(2, text("Fix the build."), image("sha256:aa"), file("sha256:ff")),
  assistant(3, text("Looking."), call("call_1", "ls")),
  tool(4, "call_1", "a long listing"),
  assistant(5, call("call_2", "make")),
  tool(6, "call_2", "make output"),
  user(7, text("Also run the tests.")),
  assistant(8, call("call_3", "make test")),
]

function items(from: readonly SurfaceNode[] = nodes): EditedItem[] {
  return structuredClone(transcriptDocument(from).items)
}

function withoutIds(list: EditedItem[], ...ids: number[]): EditedItem[] {
  return list.filter((item) => item.id === null || !ids.includes(item.id))
}

function newUser(value: string): EditedItem {
  return { id: null, role: "user", content: [{ type: "text", text: value }] }
}

function insertBefore(list: EditedItem[], id: number, ...added: EditedItem[]): EditedItem[] {
  const index = list.findIndex((item) => item.id === id)
  return [...list.slice(0, index), ...added, ...list.slice(index)]
}

function reason(result: EditPlanResult): string {
  if (result.ok) throw new Error("expected a rejection")
  return result.reason
}

function operations(result: EditPlanResult) {
  if (!result.ok) throw new Error(`unexpected rejection: ${result.reason}`)
  return result.plan.operations
}

function setContent(list: EditedItem[], id: number, content: EditedItem["content"]): EditedItem[] {
  return list.map((item) => (item.id === id ? { ...item, content } : item))
}

describe("plans that keep the transcript", () => {
  it("plans nothing when nothing changed and counts the items", () => {
    expect(planEdit(nodes, items())).toEqual({
      ok: true,
      plan: { operations: [], counts: { before: 8, after: 8 } },
    })
  })
})

describe("plans for kept items", () => {
  it("replaces the content of a tool result", () => {
    const edited = setContent(items(), 4, [{ type: "text", text: "short" }])
    expect(operations(planEdit(nodes, edited))).toEqual([
      { kind: "replace-tool-result", seq: 4, content: [{ type: "text", text: "short" }] },
    ])
  })

  it("replaces one user message and keeps its other data", () => {
    const edited = setContent(items(), 2, [
      { type: "text", text: "Fix the build fast." },
      { type: "image", ref: "sha256:aa" },
    ])
    expect(operations(planEdit(nodes, edited))).toEqual([
      {
        kind: "replace-user",
        startSeq: 2,
        endSeq: 2,
        shadowedSeqs: [2],
        content: [{ type: "text", text: "Fix the build fast." }, image("sha256:aa")],
      },
    ])
  })

  it("keeps a known file and adds a new image given by path", () => {
    const edited = setContent(items(), 7, [
      { type: "file", ref: "sha256:ff" },
      { type: "image", path: "/tmp/shot.png" },
    ])
    expect(operations(planEdit(nodes, edited))).toEqual([
      {
        kind: "replace-user",
        startSeq: 7,
        endSeq: 7,
        shadowedSeqs: [7],
        content: [file("sha256:ff"), { type: "image-from-path", path: "/tmp/shot.png" }],
      },
    ])
  })

  it("orders operations as the surface is ordered", () => {
    let edited = setContent(items(), 7, [{ type: "text", text: "later" }])
    edited = setContent(edited, 4, [{ type: "text", text: "earlier" }])
    expect(operations(planEdit(nodes, edited)).map((operation) => operation.kind)).toEqual([
      "replace-tool-result",
      "replace-user",
    ])
  })
})

describe("plans for removed items", () => {
  it("replaces a removed run with the one new user item in its place", () => {
    const edited = insertBefore(withoutIds(items(), 3, 4), 5, newUser("I listed the files."))
    const result = planEdit(nodes, edited)
    expect(operations(result)).toEqual([
      {
        kind: "replace-user",
        startSeq: 3,
        endSeq: 4,
        shadowedSeqs: [3, 4],
        content: [{ type: "text", text: "I listed the files." }],
      },
    ])
    expect(result.ok && result.plan.counts).toEqual({ before: 8, after: 7 })
  })

  it("absorbs a removed run into the kept user item before it", () => {
    expect(operations(planEdit(nodes, withoutIds(items(), 3, 4)))).toEqual([
      {
        kind: "replace-user",
        startSeq: 2,
        endSeq: 4,
        shadowedSeqs: [2, 3, 4],
        content: [{ type: "text", text: "Fix the build." }, image("sha256:aa"), file("sha256:ff")],
      },
    ])
  })

  it("absorbs a removed run into the edited content of the user item before it", () => {
    const edited = setContent(withoutIds(items(), 3, 4, 5, 6), 2, [
      { type: "text", text: "Fix the build. It is fixed now." },
    ])
    expect(operations(planEdit(nodes, edited))).toEqual([
      {
        kind: "replace-user",
        startSeq: 2,
        endSeq: 6,
        shadowedSeqs: [2, 3, 4, 5, 6],
        content: [{ type: "text", text: "Fix the build. It is fixed now." }],
      },
    ])
  })

  it("absorbs a removed run into the kept user item after it", () => {
    expect(operations(planEdit(nodes, withoutIds(items(), 5, 6)))).toEqual([
      {
        kind: "replace-user",
        startSeq: 5,
        endSeq: 7,
        shadowedSeqs: [5, 6, 7],
        content: [{ type: "text", text: "Also run the tests." }],
      },
    ])
  })

  it("makes one range when a user item absorbs runs on both sides", () => {
    const surface = [
      assistant(1, text("Hello.")),
      user(2, text("Count the files.")),
      assistant(3, call("call_1", "ls | wc -l")),
      tool(4, "call_1", "12"),
      assistant(5, text("There are 12.")),
      user(6, text("Thanks.")),
    ]
    expect(operations(planEdit(surface, withoutIds(items(surface), 1, 3, 4)))).toEqual([
      {
        kind: "replace-user",
        startSeq: 1,
        endSeq: 4,
        shadowedSeqs: [1, 2, 3, 4],
        content: [{ type: "text", text: "Count the files." }],
      },
    ])
  })

  it("replaces a removed tail with the one new item after it", () => {
    const surface = [user(1, text("Hi.")), assistant(2, text("Hello.")), assistant(3, text("Bye."))]
    const edited = [...withoutIds(items(surface), 3), newUser("Said bye.")]
    expect(operations(planEdit(surface, edited))).toEqual([
      {
        kind: "replace-user",
        startSeq: 3,
        endSeq: 3,
        shadowedSeqs: [3],
        content: [{ type: "text", text: "Said bye." }],
      },
    ])
  })
})

describe("plans for new items at the end", () => {
  it("appends new user items after the last item", () => {
    const edited = [
      ...items(),
      newUser("Remember the port is 8080."),
      {
        id: null,
        role: "user" as const,
        content: [{ type: "image" as const, path: "/tmp/a.png" }],
      },
    ]
    expect(operations(planEdit(nodes, edited))).toEqual([
      { kind: "append-user", content: [{ type: "text", text: "Remember the port is 8080." }] },
      { kind: "append-user", content: [{ type: "image-from-path", path: "/tmp/a.png" }] },
    ])
  })

  it("puts appends after replacements", () => {
    const edited = [...setContent(items(), 4, [{ type: "text", text: "x" }]), newUser("y")]
    expect(operations(planEdit(nodes, edited)).map((operation) => operation.kind)).toEqual([
      "replace-tool-result",
      "append-user",
    ])
  })
})

describe("rejected edits", () => {
  it("reports every problem of an edit in one message", () => {
    let edited = setContent(items(), 3, [{ type: "text", text: "changed" }])
    edited = setContent(edited, 7, [])
    edited = [
      ...edited,
      { id: null, role: "assistant" as const, content: [{ type: "text" as const, text: "x" }] },
    ]
    expect(reason(planEdit(nodes, edited))).toBe(
      "the new item at position 9 must have role user; item 3 is an assistant item; keep it as it is or remove it; item 7 must not be empty",
    )
  })

  it("reports every unknown or repeated id in one message", () => {
    const list = items()
    expect(
      reason(planEdit(nodes, [...list, { ...newUser("x"), id: 98 }, { ...newUser("y"), id: 99 }])),
    ).toBe(
      "item 98 is not in the transcript; a new item has no id; item 99 is not in the transcript; a new item has no id",
    )
  })

  it("rejects an id that is not in the transcript", () => {
    expect(reason(planEdit(nodes, [...items(), { ...newUser("x"), id: 99 }]))).toBe(
      "item 99 is not in the transcript; a new item has no id",
    )
  })

  it("rejects the system node", () => {
    expect(reason(planEdit(nodes, [{ ...newUser("x"), id: 0 }, ...items()]))).toBe(
      "item 0 is not in the transcript; a new item has no id",
    )
  })

  it("rejects an id used twice", () => {
    const list = items()
    expect(reason(planEdit(nodes, [...list, list[1] as EditedItem]))).toBe(
      "item 2 appears more than once",
    )
  })

  it("rejects items out of their original order", () => {
    const list = items()
    const swapped = [list[0], list[2], list[1], ...list.slice(3)] as EditedItem[]
    expect(reason(planEdit(nodes, swapped))).toBe(
      "item 2 is out of order; keep the items in their original order",
    )
  })

  it("rejects a changed role", () => {
    const edited = items().map((item) =>
      item.id === 5 ? { id: 5, role: "user" as const, content: item.content } : item,
    )
    expect(reason(planEdit(nodes, edited))).toBe("item 5 must keep its role assistant")
  })

  it("rejects a changed assistant item", () => {
    const edited = setContent(items(), 3, [{ type: "text", text: "Looking." }])
    expect(reason(planEdit(nodes, edited))).toBe(
      "item 3 is an assistant item; keep it as it is or remove it",
    )
  })

  it("rejects a changed developer item", () => {
    const edited = setContent(items(), 1, [])
    expect(reason(planEdit(nodes, edited))).toBe("item 1 is a developer item; keep it as it is")
  })

  it("rejects a removed developer item", () => {
    expect(reason(planEdit(nodes, withoutIds(items(), 1)))).toBe(
      "item 1 is a developer item; keep it as it is",
    )
  })

  it("rejects a changed from field of a user item", () => {
    const surface = [userFrom(1, sourceKind("schedule"), text("a"))]
    const edited = items(surface).map((item) => ({ ...item, from: "user" }))
    expect(reason(planEdit(surface, edited))).toBe('item 1 must keep its "from" field "schedule"')
  })

  it("rejects a dropped from field of a user item", () => {
    const surface = [userFrom(1, sourceKind("goal"), text("a"))]
    const edited = items(surface).map((item) => ({
      id: item.id,
      role: "user" as const,
      content: item.content,
    }))
    expect(reason(planEdit(surface, edited))).toBe('item 1 must keep its "from" field "goal"')
  })

  it("rejects a from field on a user item the person sent", () => {
    const edited = items().map((item) => (item.id === 7 ? { ...item, from: "schedule" } : item))
    expect(reason(planEdit(nodes, edited))).toBe('item 7 must not have a "from" field')
  })

  it("rejects a from field on a new item", () => {
    const edited = [...items(), { ...newUser("x"), from: "schedule" }]
    expect(reason(planEdit(nodes, edited))).toBe(
      'the new item at position 9 must not have a "from" field',
    )
  })

  it("keeps the from field of a user item whose content changes", () => {
    const surface = [userFrom(1, sourceKind("schedule"), text("a"))]
    const edited = setContent(items(surface), 1, [{ type: "text", text: "b" }])
    expect(operations(planEdit(surface, edited))).toEqual([
      {
        kind: "replace-user",
        startSeq: 1,
        endSeq: 1,
        shadowedSeqs: [1],
        content: [{ type: "text", text: "b" }],
      },
    ])
  })

  it("rejects a changed toolCallId", () => {
    const edited = items().map((item) =>
      item.id === 4 && item.role === "tool" ? { ...item, toolCallId: "call_9" } : item,
    )
    expect(reason(planEdit(nodes, edited))).toBe("item 4 must keep its toolCallId call_1")
  })

  it("keeps a known image in a tool result", () => {
    const edited = setContent(items(), 4, [
      { type: "text", text: "a long listing" },
      { type: "image", ref: "sha256:aa" },
    ])
    expect(operations(planEdit(nodes, edited))).toEqual([
      {
        kind: "replace-tool-result",
        seq: 4,
        content: [{ type: "text", text: "a long listing" }, image("sha256:aa")],
      },
    ])
  })

  it("adds a new image to a tool result by its path", () => {
    const edited = setContent(items(), 4, [{ type: "image", path: "/tmp/a.png" }])
    expect(operations(planEdit(nodes, edited))).toEqual([
      {
        kind: "replace-tool-result",
        seq: 4,
        content: [{ type: "image-from-path", path: "/tmp/a.png" }],
      },
    ])
  })

  it("rejects blocks a user item cannot hold", () => {
    const edited = setContent(items(), 2, [{ type: "reasoning", text: "hmm" }])
    expect(reason(planEdit(nodes, edited))).toBe("item 2 can only hold text, image and file blocks")
  })

  it("rejects an empty user item", () => {
    expect(reason(planEdit(nodes, setContent(items(), 7, [])))).toBe("item 7 must not be empty")
  })

  it("rejects an unknown image ref", () => {
    const edited = setContent(items(), 7, [{ type: "image", ref: "sha256:zz" }])
    expect(reason(planEdit(nodes, edited))).toBe(
      'item 7: image ref "sha256:zz" is not known; give a new image by its "path"',
    )
  })

  it("rejects an unknown file ref", () => {
    const edited = setContent(items(), 7, [{ type: "file", ref: "sha256:zz" }])
    expect(reason(planEdit(nodes, edited))).toBe('item 7: file ref "sha256:zz" is not known')
  })

  it("rejects a relative image path", () => {
    const edited = setContent(items(), 7, [{ type: "image", path: "shot.png" }])
    expect(reason(planEdit(nodes, edited))).toBe('item 7: image path "shot.png" must be absolute')
  })

  it("rejects a new item that is not a user item", () => {
    const edited = [
      ...items(),
      { id: null, role: "assistant" as const, content: [{ type: "text" as const, text: "x" }] },
    ]
    expect(reason(planEdit(nodes, edited))).toBe("the new item at position 9 must have role user")
  })

  it("rejects a new item with blocks other than text and image", () => {
    const edited = [
      ...items(),
      { id: null, role: "user" as const, content: [{ type: "file" as const, ref: "sha256:ff" }] },
    ]
    expect(reason(planEdit(nodes, edited))).toBe(
      "the new item at position 9 can only hold text and image blocks",
    )
  })

  it("rejects an empty new item", () => {
    const edited = [...items(), { id: null, role: "user" as const, content: [] }]
    expect(reason(planEdit(nodes, edited))).toBe("the new item at position 9 must not be empty")
  })

  it("rejects more than one new item in the place of removed items", () => {
    const edited = insertBefore(withoutIds(items(), 3, 4), 5, newUser("a"), newUser("b"))
    expect(reason(planEdit(nodes, edited))).toBe(
      "the new items at positions 3 and 4 take the place of items 3-4; use one new item there",
    )
  })

  it("rejects two new items in the place of a removed tail", () => {
    const surface = [user(1, text("Hi.")), assistant(2, text("Hello.")), assistant(3, text("Bye."))]
    const edited = [...withoutIds(items(surface), 3), newUser("a"), newUser("b")]
    expect(reason(planEdit(surface, edited))).toBe(
      "the new items at positions 3 and 4 take the place of item 3; use one new item there",
    )
  })

  it("rejects a new item between kept items", () => {
    const edited = insertBefore(items(), 5, newUser("a"))
    expect(reason(planEdit(nodes, edited))).toBe(
      "the new item at position 5 is between kept items; a new item can only take the place of removed items or go at the end",
    )
  })

  it("rejects a removed run with no user item next to it", () => {
    const surface = [developer(1, text("tools")), assistant(2, text("a")), assistant(3, text("b"))]
    expect(reason(planEdit(surface, withoutIds(items(surface), 2)))).toBe(
      "the removed item 2 needs a kept user item next to it or one new user item in its place",
    )
  })

  it("names the whole run when a removed run has no user item next to it", () => {
    const surface = [
      developer(1, text("tools")),
      assistant(2, text("a")),
      assistant(3, text("b")),
      assistant(4, text("c")),
    ]
    expect(reason(planEdit(surface, withoutIds(items(surface), 2, 3)))).toBe(
      "the removed items 2-3 need a kept user item next to them or one new user item in their place",
    )
  })

  it("names the result to remove when a range keeps the call", () => {
    const edited = insertBefore(withoutIds(items(), 4), 5, newUser("x"))
    expect(reason(planEdit(nodes, edited))).toBe(
      "item 4 is the result of the tool call call_1 in item 3, which stays in your list: remove item 3 too, or keep item 4",
    )
  })

  it("names the call to remove when a range keeps the result", () => {
    const edited = insertBefore(withoutIds(items(), 5), 6, newUser("x"))
    expect(reason(planEdit(nodes, edited))).toBe(
      "item 5 holds the tool call call_2, and its result item 6 stays in your list: remove item 6 too, or keep item 5",
    )
  })

  it("names the items to keep or remove when keeping only the last items splits a tool pair", () => {
    const surface = [
      user(1, text("task")),
      assistant(2, call("call_1", "ls")),
      tool(3, "call_1", "a"),
      assistant(4, call("call_2", "cat a")),
      tool(5, "call_2", "b"),
      assistant(6, text("done")),
    ]
    const keepLast = items(surface).slice(-4)
    expect(reason(planEdit(surface, keepLast))).toBe(
      "the removed items 1-2 need a kept user item next to them or one new user item in their place; item 2 holds the tool call call_1, and its result item 3 stays in your list: remove item 3 too, or keep item 2",
    )
  })

  it("rejects removing a step whose parallel call has no result in the file", () => {
    const surface = [
      user(1, text("Build and test.")),
      assistant(2, call("call_1", "make"), call("call_2", "make test")),
      tool(3, "call_1", "built"),
    ]
    expect(reason(planEdit(surface, withoutIds(items(surface), 2, 3)))).toBe(
      "item 2 holds the tool call call_2, which has no result in the file; keep it",
    )
  })

  it("replaces a range that holds a later system message", () => {
    const surface = [user(1, text("a")), system(2, "rules"), assistant(3, text("b"))]
    expect(operations(planEdit(surface, withoutIds(items(surface), 3)))).toEqual([
      {
        kind: "replace-user",
        startSeq: 1,
        endSeq: 3,
        shadowedSeqs: [1, 2, 3],
        content: [{ type: "text", text: "a" }],
      },
    ])
  })

  it("never covers the system prompt at the first node", () => {
    const surface = [system(0, "prompt"), user(1, text("a")), assistant(2, text("b"))]
    expect(operations(planEdit(surface, withoutIds(items(surface), 2)))).toEqual([
      {
        kind: "replace-user",
        startSeq: 1,
        endSeq: 2,
        shadowedSeqs: [1, 2],
        content: [{ type: "text", text: "a" }],
      },
    ])
  })
})
