import { describe, expect, it } from "vitest"
import { attentionCount, contentQuery, searchRows } from "../src/client/search"
import type { SessionListState, SessionStatus } from "../src/client/types"
import type { InboxRow, InboxView } from "../src/client/view-model"

function row(id: string, title: string | null, workspace: string | null = null): InboxRow {
  return {
    id,
    title,
    workspace,
    pinned: false,
    status: { kind: "idle" },
    attention: false,
    selected: false,
    group: null,
    placement: {
      section: "active",
      returnedAt: 0,
      settledAt: null,
      snoozedUntil: null,
      woke: false,
    },
  }
}

const VIEW: InboxView = {
  sections: {
    pinned: [row("p", "Pinned webhook")],
    active: [row("a", "Fix the webhook", "mni-cloud"), row("b", "Write docs", "dsh")],
    working: [],
    snoozed: [],
    settled: [row("s", "Old cleanup", "mni-cloud")],
  },
  groups: [
    {
      id: "bot:x",
      label: "X",
      rows: [{ ...row("g", "Bot task", "mni-cloud"), group: { id: "bot:x", label: "X" } }],
      attention: 0,
    },
  ],
  count: 5,
  attention: 0,
}

describe("searchRows", () => {
  it("lists title and workspace matches in section order, then content matches", () => {
    const results = searchRows(
      VIEW,
      "mni",
      [
        { sessionId: "b", snippet: "mni was mentioned" },
        { sessionId: "a", snippet: "dup" },
        { sessionId: "gone", snippet: "x" },
      ],
      20,
    )
    expect(results.map((result) => [result.row.id, result.snippet])).toEqual([
      ["a", null],
      ["g", null],
      ["s", null],
      ["b", "mni was mentioned"],
    ])
  })

  it("caps the results", () => {
    expect(searchRows(VIEW, "webhook", [], 1).map((result) => result.row.id)).toEqual(["p"])
  })

  it("matches nothing for a blank query", () => {
    expect(searchRows(VIEW, "   ", [], 20)).toEqual([])
  })
})

describe("contentQuery", () => {
  it("sends the trimmed query when message search is on", () => {
    expect(contentQuery("  webhook  ", true)).toBe("webhook")
  })

  it("sends nothing when message search is off", () => {
    expect(contentQuery("webhook", false)).toBeNull()
  })

  it("sends nothing for a blank query", () => {
    expect(contentQuery("   ", true)).toBeNull()
  })
})

describe("attentionCount", () => {
  const list: SessionListState = {
    ids: ["a", "b", "c", "d"],
    byId: {
      a: { id: "a", displayTitle: "a", running: false, blank: false, updatedAt: 0, retainedBy: {} },
      b: { id: "b", displayTitle: "b", running: false, blank: false, updatedAt: 0, retainedBy: {} },
      c: {
        id: "c",
        displayTitle: "c",
        origin: "subagent",
        running: false,
        blank: false,
        updatedAt: 0,
        retainedBy: {},
      },
      d: { id: "d", displayTitle: "d", running: false, blank: false, updatedAt: 0, retainedBy: {} },
    },
    phase: "ready",
    projectionsBySession: {},
  }
  const status = (pending: boolean, unread: boolean): SessionStatus => ({
    running: false,
    pendingInteraction: pending ? { kind: "question" } : undefined,
    completionUnread: unread,
  })

  it("counts listed sessions that wait for you or finished unread", () => {
    const statuses = new Map([
      ["a", status(true, false)],
      ["b", status(false, true)],
      ["c", status(true, false)],
      ["d", status(true, false)],
    ])
    expect(attentionCount(list, statuses, new Set(["d"]), new Set())).toBe(2)
    expect(attentionCount(list, statuses, new Set(["d"]), new Set(["a"]))).toBe(1)
  })
})
