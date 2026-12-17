import { describe, expect, it } from "vitest"
import type {
  SessionListState,
  SessionStatus,
  SessionSummary,
  WorkspaceSnapshot,
} from "../src/client/types"
import { buildInboxView, findRow, type InboxSource } from "../src/client/view-model"
import type { InboxSnapshot } from "../src/shared/model"

const NOW = 50 * 86_400_000

function summary(id: string, overrides: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id,
    title: `Title ${id}`,
    displayTitle: `Title ${id}`,
    running: false,
    blank: false,
    updatedAt: NOW - 1000,
    retainedBy: {},
    ...overrides,
  }
}

function list(
  summaries: readonly SessionSummary[],
  children: Record<string, string[]> = {},
): SessionListState {
  return {
    ids: summaries.map((entry) => entry.id),
    byId: Object.fromEntries(summaries.map((entry) => [entry.id, entry])),
    phase: "ready",
    projectionsBySession: Object.fromEntries(
      Object.entries(children).map(([parent, ids]) => [
        parent,
        { values: { subagentCatalog: ids.map((id) => ({ id })) } },
      ]),
    ),
  }
}

const workspaces: WorkspaceSnapshot = {
  items: [{ workspaceId: "w1", path: "/repo", title: "repo", sessionIds: ["a", "b"] }],
  archivedSessionIds: [],
  pinnedSessionIds: [],
  phase: "ready",
}

const snapshot: InboxSnapshot = {
  marks: {},
  settings: { autoSettleDays: 7 },
  capabilities: { contentSearch: true },
}

function source(overrides: Partial<InboxSource>): InboxSource {
  return {
    list: list([summary("a")]),
    statuses: new Map(),
    workspaces,
    snapshot,
    now: NOW,
    panelActive: false,
    hidden: new Set(),
    groups: [],
    ...overrides,
  }
}

describe("buildInboxView", () => {
  it("describes each visible session as a row", () => {
    const view = buildInboxView(source({}))
    expect(view.sections.active).toEqual([
      {
        id: "a",
        title: "Title a",
        workspace: "repo",
        pinned: false,
        status: { kind: "idle" },
        attention: false,
        selected: false,
        group: null,
        placement: {
          section: "active",
          returnedAt: NOW - 1000,
          settledAt: null,
          snoozedUntil: null,
          woke: false,
        },
      },
    ])
  })

  it("leaves out blank, subagent, and archived sessions", () => {
    const view = buildInboxView(
      source({
        list: list([
          summary("a"),
          summary("blank", { blank: true }),
          summary("child", { origin: "subagent" }),
          summary("old"),
        ]),
        workspaces: { ...workspaces, archivedSessionIds: ["old"] },
      }),
    )
    expect(view.sections.active.map((row) => row.id)).toEqual(["a"])
    expect(view.count).toBe(1)
  })

  it("leaves out sessions another plugin hides", () => {
    const view = buildInboxView(
      source({ list: list([summary("a"), summary("bot")]), hidden: new Set(["bot"]) }),
    )
    expect(view.sections.active.map((row) => row.id)).toEqual(["a"])
  })

  it("uses no title for a session without a stored title, and no workspace outside one", () => {
    const view = buildInboxView(source({ list: list([summary("c", { title: "" })]) }))
    expect(view.sections.active[0]).toMatchObject({ title: null, workspace: null })
  })

  it("reads live status, pending interactions, and running subagents", () => {
    const statuses = new Map<string, SessionStatus>([
      ["a", { running: false, pendingInteraction: { kind: "approval" }, completionUnread: false }],
      ["b", { running: true, pendingInteraction: undefined, completionUnread: false }],
      ["kid", { running: true, pendingInteraction: undefined, completionUnread: false }],
    ])
    const view = buildInboxView(
      source({
        list: list(
          [summary("a"), summary("b"), summary("c"), summary("kid", { origin: "subagent" })],
          {
            c: ["kid"],
          },
        ),
        statuses,
      }),
    )
    expect(view.sections.active.map((row) => [row.id, row.status.kind, row.attention])).toEqual([
      ["a", "approval", true],
    ])
    expect(view.sections.working.map((row) => [row.id, row.status])).toEqual([
      ["b", { kind: "working", since: null }],
      ["c", { kind: "subagents", count: 1 }],
    ])
  })

  it("uses the summary running state until a live status is known", () => {
    const view = buildInboxView(source({ list: list([summary("a", { running: true })]) }))
    expect(view.sections.working.map((row) => row.id)).toEqual(["a"])
  })

  it("ignores pending interactions it does not know", () => {
    const statuses = new Map<string, SessionStatus>([
      ["a", { running: false, pendingInteraction: { kind: "other" }, completionUnread: false }],
    ])
    const view = buildInboxView(source({ statuses }))
    expect(view.sections.active[0]?.status).toEqual({ kind: "idle" })
  })

  it("uses the activity projection and the marks", () => {
    const view = buildInboxView(
      source({
        list: list([
          summary("a", {
            projectionValues: {
              inboxActivity: {
                turnStartedAt: null,
                lastTurnEndedAt: NOW - 500,
                lastTurnOutcome: "completed",
              },
            },
          }),
          summary("b"),
        ]),
        snapshot: {
          ...snapshot,
          marks: {
            b: { settledAt: NOW - 10, returnedAt: null, snoozedAt: null, snoozedUntil: null },
          },
        },
      }),
    )
    expect(view.sections.active[0]?.placement.returnedAt).toBe(NOW - 500)
    expect(view.sections.settled.map((row) => row.id)).toEqual(["b"])
  })

  it("orders pinned rows by the pin list", () => {
    const view = buildInboxView(
      source({
        list: list([summary("a"), summary("b")]),
        workspaces: { ...workspaces, pinnedSessionIds: ["b", "a"] },
      }),
    )
    expect(view.sections.pinned.map((row) => [row.id, row.pinned])).toEqual([
      ["b", true],
      ["a", true],
    ])
  })

  it("marks the session open in the main view as selected while no panel covers it", () => {
    const sessions = list([summary("a", { retainedBy: { mainView: 1 } })])
    expect(buildInboxView(source({ list: sessions })).sections.active[0]?.selected).toBe(true)
    expect(
      buildInboxView(source({ list: sessions, panelActive: true })).sections.active[0]?.selected,
    ).toBe(false)
  })

  it("moves Active and Working sessions of a group into the group, newest first", () => {
    const statuses = new Map<string, SessionStatus>([
      ["c", { running: true, pendingInteraction: undefined, completionUnread: false }],
    ])
    const view = buildInboxView(
      source({
        list: list([
          summary("a"),
          summary("b", { updatedAt: NOW - 1000 }),
          summary("c", { updatedAt: NOW - 500 }),
          summary("d"),
          summary("e"),
          summary("f"),
        ]),
        statuses,
        workspaces: { ...workspaces, pinnedSessionIds: ["e"] },
        snapshot: {
          ...snapshot,
          marks: {
            d: { settledAt: NOW - 10, returnedAt: null, snoozedAt: null, snoozedUntil: null },
            f: { settledAt: null, returnedAt: null, snoozedAt: NOW - 10, snoozedUntil: NOW + 1000 },
          },
        },
        groups: [{ id: "bot:x", label: "X", sessionIds: ["b", "c", "d", "e", "f"] }],
      }),
    )
    expect(view.sections.active.map((row) => row.id)).toEqual(["a"])
    expect(view.sections.working).toEqual([])
    expect(view.sections.pinned.map((row) => row.id)).toEqual(["e"])
    expect(view.sections.snoozed.map((row) => row.id)).toEqual(["f"])
    expect(view.sections.settled.map((row) => row.id)).toEqual(["d"])
    expect(
      view.groups.map((group) => [group.id, group.label, group.rows.map((row) => row.id)]),
    ).toEqual([["bot:x", "X", ["c", "b"]]])
    expect(view.groups[0]?.rows[0]?.group).toEqual({ id: "bot:x", label: "X" })
    expect(view.sections.settled[0]?.group).toBeNull()
    expect(view.count).toBe(6)
  })

  it("counts the rows of a group that need attention", () => {
    const statuses = new Map<string, SessionStatus>([
      ["a", { running: false, pendingInteraction: { kind: "question" }, completionUnread: false }],
      ["b", { running: false, pendingInteraction: undefined, completionUnread: true }],
    ])
    const view = buildInboxView(
      source({
        list: list([summary("a"), summary("b"), summary("c")]),
        statuses,
        groups: [{ id: "g", label: "G", sessionIds: ["a", "c"] }],
      }),
    )
    expect(view.groups.map((group) => group.attention)).toEqual([1])
    expect(view.attention).toBe(2)
  })

  it("leaves out a hidden session even when a group lists it", () => {
    const view = buildInboxView(
      source({
        list: list([summary("a"), summary("b")]),
        hidden: new Set(["b"]),
        groups: [{ id: "g", label: "G", sessionIds: ["b"] }],
      }),
    )
    expect(view.groups).toEqual([])
    expect(view.count).toBe(1)
  })

  it("finds a grouped row by its session id", () => {
    const view = buildInboxView(
      source({
        list: list([summary("a"), summary("b")]),
        groups: [{ id: "g", label: "G", sessionIds: ["b"] }],
      }),
    )
    expect(findRow(view, "b")?.group).toEqual({ id: "g", label: "G" })
    expect(findRow(view, "a")?.group).toBeNull()
  })

  it("counts the rows that need attention", () => {
    const statuses = new Map<string, SessionStatus>([
      ["a", { running: false, pendingInteraction: undefined, completionUnread: true }],
    ])
    const view = buildInboxView(source({ list: list([summary("a"), summary("b")]), statuses }))
    expect(view.attention).toBe(1)
  })
})
