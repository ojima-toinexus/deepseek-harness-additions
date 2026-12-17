import { type SessionEvent, type SessionEventInput, SessionSeq } from "@deepseek-ai/dsh-session"
import { describe, expect, it } from "vitest"
import type { RevertPorts, UndoPlan } from "../src/agent/revert"
import {
  EditHistory,
  handleRequestError,
  pendingEdit,
  recoverRejectedEdit,
  revertInputs,
} from "../src/agent/revert"
import { keptEdits, revertFailureNote, revertNote } from "../src/core/revert"
import type { SurfaceNode } from "../src/core/types"
import { image, text, tool, user } from "./nodes"
import { fakeSession } from "./session-support"

const nodes: SurfaceNode[] = [
  user(1, text("task")),
  tool(3, "c1", "very long output"),
  user(5, text("more")),
  user(20, text("task")),
  tool(21, "c2", "0123456789abcdef"),
]

function setup() {
  let next = 100
  const appended: SessionEventInput[] = []
  const base = fakeSession(nodes)
  const session = {
    ...base,
    append: (inputs: readonly SessionEventInput[]) => {
      appended.push(...inputs)
      return inputs.map(() => ({ seq: next++, type: "user/message" }) as unknown as SessionEvent)
    },
  }
  const ports: RevertPorts = {
    session: session as never,
    estimate: (message) =>
      message.content[0]?.type === "text" ? message.content[0].text.length : 1,
    newMessage: (content, source) => ({ id: "note", role: "user", content, source }) as never,
    note: (value) =>
      [
        "user/message",
        {
          id: "note",
          role: "user",
          content: [{ type: "text", text: value }],
          source: { kind: "freehand-revert", form: "notice", summary: "s" },
        } as never,
        { surfaceOp: "append" },
      ] as never,
  }
  return { ports, appended, session }
}

const toolData = { turn: 1, step: 2, message: tool(3, "c1", "very long output").message }

function planOf(partial: Partial<UndoPlan> = {}): UndoPlan {
  return { entries: [], stuck: [], ...partial }
}

describe("pending edit of an applied plan", () => {
  it("turns a content change into an undo of the replacement node", () => {
    const undo = planOf({
      entries: [
        {
          inputIndex: 1,
          restore: { kind: "user", content: [text("task")], source: { kind: "user" } },
        },
      ],
    })
    const events = [event(10), event(11)]
    expect(pendingEdit(undo, events)).toEqual({
      actions: [{ kind: "user", seq: 11, content: [text("task")], source: { kind: "user" } }],
      stuck: [],
    })
  })

  it("keeps what an edit cannot undo", () => {
    const undo = planOf({ stuck: ["items 1-3 were replaced by one item"] })
    expect(pendingEdit(undo, [])).toEqual({
      actions: [],
      stuck: ["items 1-3 were replaced by one item"],
    })
  })
})

describe("edit history", () => {
  it("keeps the last edit of a session and counts the ones before it", () => {
    const history = new EditHistory()
    const first = { actions: [], stuck: ["a"] }
    const second = { actions: [], stuck: ["b"] }
    history.record("s1", first)
    history.record("s1", second)
    expect(history.take("s1")).toEqual({ edit: second, earlier: 1 })
    expect(history.take("s1")).toBeNull()
  })

  it("forgets a session when a request was accepted", () => {
    const history = new EditHistory()
    history.record("s1", { actions: [], stuck: [] })
    history.clear("s1")
    expect(history.take("s1")).toBeNull()
  })
})

describe("inputs that undo an edit", () => {
  it("replaces a rewritten user item with its original content and source", () => {
    const { ports } = setup()
    const inputs = revertInputs(ports, {
      actions: [
        {
          kind: "user",
          seq: SessionSeq(20),
          content: [text("task"), image("sha256:aa")],
          source: { kind: "schedule" } as never,
        },
      ],
      stuck: [],
    })
    expect(inputs).toEqual([
      [
        "compaction/prune",
        { shadowedRange: { start: 20, end: 20 }, shadowedSeqs: [20], shadowedTokenCount: 4 },
      ],
      [
        "user/message",
        {
          id: "note",
          role: "user",
          content: [text("task"), image("sha256:aa")],
          source: { kind: "schedule" },
        },
        { surfaceOp: { op: "replace", startSeq: 20, endSeq: 20 }, sourceEventSeqs: [20] },
      ],
    ])
  })

  it("puts the original data of a rewritten tool result back", () => {
    const { ports } = setup()
    const inputs = revertInputs(ports, {
      actions: [{ kind: "tool-result", seq: SessionSeq(21), data: toolData as never }],
      stuck: [],
    })
    expect(inputs).toEqual([
      [
        "compaction/prune",
        { shadowedRange: { start: 21, end: 21 }, shadowedSeqs: [21], shadowedTokenCount: 16 },
      ],
      [
        "tool/result",
        toolData,
        { surfaceOp: { op: "replace", startSeq: 21, endSeq: 21 }, sourceEventSeqs: [21] },
      ],
    ])
  })
})

describe("recovering from a rejected edit", () => {
  it("appends the undo and the note, then asks for a retry", () => {
    const { ports, appended } = setup()
    const outcome = recoverRejectedEdit(
      ports,
      {
        edit: {
          actions: [
            {
              kind: "user",
              seq: SessionSeq(20),
              content: [text("task")],
              source: { kind: "user" } as never,
            },
          ],
          stuck: [],
        },
        earlier: 0,
      },
      "bad request",
    )
    expect(outcome).toEqual({ restored: 1, retry: true })
    expect(appended.at(-1)?.[0]).toBe("user/message")
    expect(noteTextOf(appended.at(-1))).toBe(
      "[harness] the API rejected your edited transcript (HTTP 400); the last accepted transcript was restored. Error: bad request",
    )
  })

  it("tells the model what stayed when nothing could be undone", () => {
    const { ports, appended } = setup()
    const outcome = recoverRejectedEdit(
      ports,
      { edit: { actions: [], stuck: ["items 1-3 were replaced by one item"] }, earlier: 1 },
      "bad request",
    )
    expect(outcome).toEqual({ restored: 0, retry: true })
    expect(noteTextOf(appended.at(-1))).toBe(
      "[harness] the API rejected your edited transcript (HTTP 400); nothing could be undone: items 1-3 were replaced by one item; an earlier edit of this turn was kept. Only a fork from a message before the edit restores the session. Error: bad request",
    )
  })

  it("says so when the session refuses the undo", () => {
    const { ports, appended, session } = setup()
    let calls = 0
    const refusing = {
      ...session,
      append: (inputs: readonly SessionEventInput[]) => {
        calls += 1
        if (calls === 1) throw new Error("surface replace: start seq 20 not found in surface")
        return session.append(inputs)
      },
    }
    expect(
      recoverRejectedEdit(
        { ...ports, session: refusing as never },
        {
          edit: {
            actions: [
              {
                kind: "user",
                seq: SessionSeq(20),
                content: [text("task")],
                source: { kind: "user" } as never,
              },
            ],
            stuck: [],
          },
          earlier: 0,
        },
        "bad request",
      ),
    ).toEqual({ restored: 0, retry: false })
    expect(appended).toHaveLength(1)
    expect(noteTextOf(appended[0])).toBe(
      "[harness] the API rejected your edited transcript (HTTP 400), and the edit could not be undone (surface replace: start seq 20 not found in surface); only a fork from a message before the edit restores the session. Error: bad request",
    )
  })
})

describe("request error handling", () => {
  it("ignores an error that is not a 400", () => {
    const { ports } = setup()
    const history = new EditHistory()
    history.record("s1", { actions: [], stuck: [] })
    expect(
      handleRequestError(history, { id: "s1" } as never, ports, {
        status: 500,
        code: "X",
        message: "x",
      }),
    ).toBeNull()
    expect(history.take("s1")).not.toBeNull()
  })

  it("ignores a 400 when no edit is waiting for acceptance", () => {
    const { ports } = setup()
    const history = new EditHistory()
    expect(
      handleRequestError(history, { id: "s1" } as never, ports, {
        status: 400,
        code: "X",
        message: "x",
      }),
    ).toBeNull()
  })

  it("asks for a retry when the provider reports 400 only in the message", () => {
    const { ports } = setup()
    const history = new EditHistory()
    history.record("s1", { actions: [], stuck: [] })
    expect(
      handleRequestError(history, { id: "s1" } as never, ports, {
        code: "INVALID_REQUEST",
        message: '400: {"message":"invalid message order"}',
      }),
    ).toEqual({ kind: "retry" })
  })

  it("ignores a message that starts with another status", () => {
    const { ports } = setup()
    const history = new EditHistory()
    history.record("s1", { actions: [], stuck: [] })
    expect(
      handleRequestError(history, { id: "s1" } as never, ports, {
        code: "SERVER",
        message: "500: the server failed",
      }),
    ).toBeNull()
  })

  it("asks for a retry after it restored an edit", () => {
    const { ports } = setup()
    const history = new EditHistory()
    history.record("s1", {
      actions: [
        {
          kind: "user",
          seq: SessionSeq(20),
          content: [text("task")],
          source: { kind: "user" } as never,
        },
      ],
      stuck: [],
    })
    expect(
      handleRequestError(history, { id: "s1" } as never, ports, {
        status: 400,
        code: "X",
        message: "x",
      }),
    ).toEqual({ kind: "retry" })
    expect(history.take("s1")).toBeNull()
  })
})

describe("notes", () => {
  it("uses Freehand's words when everything came back", () => {
    expect(revertNote({ undone: 1, notUndone: [], error: "bad request" })).toBe(
      "[harness] the API rejected your edited transcript (HTTP 400); the last accepted transcript was restored. Error: bad request",
    )
  })

  it("names the edits it could not undo", () => {
    expect(
      revertNote({ undone: 1, notUndone: ["items 1-3 were replaced by one item"], error: "bad" }),
    ).toBe(
      "[harness] the API rejected your edited transcript (HTTP 400); 1 content change was undone, but these edits cannot be undone: items 1-3 were replaced by one item. Only a fork from a message before the edit restores the session. Error: bad",
    )
  })

  it("says that nothing could be undone", () => {
    expect(
      revertNote({ undone: 0, notUndone: ["a new item was added at the end"], error: "bad" }),
    ).toBe(
      "[harness] the API rejected your edited transcript (HTTP 400); nothing could be undone: a new item was added at the end. Only a fork from a message before the edit restores the session. Error: bad",
    )
  })

  it("cuts a long error like Freehand", () => {
    const note = revertNote({ undone: 1, notUndone: [], error: "x".repeat(2000) })
    expect(note).toContain("x".repeat(1500))
    expect(note).not.toContain("x".repeat(1501))
  })

  it("says why the undo failed", () => {
    expect(revertFailureNote("surface replace: start seq 20 not found in surface", "bad")).toBe(
      "[harness] the API rejected your edited transcript (HTTP 400), and the edit could not be undone (surface replace: start seq 20 not found in surface); only a fork from a message before the edit restores the session. Error: bad",
    )
  })

  it("counts the earlier edits of a turn", () => {
    expect(keptEdits(1)).toBe("an earlier edit of this turn was kept")
    expect(keptEdits(3)).toBe("3 earlier edits of this turn were kept")
  })
})

function noteTextOf(input: readonly unknown[] | undefined): string {
  const note = input as [string, { content: [{ text: string }] }]
  return note[1].content[0].text
}

function event(seq: number): SessionEvent {
  return { seq, type: "user/message" } as unknown as SessionEvent
}
