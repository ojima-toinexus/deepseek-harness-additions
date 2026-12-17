import { describe, expect, it, vi } from "vitest"
import type { InboxActions } from "../src/client/actions"
import { createInboxMenus, type MenuDeps } from "../src/client/menus"
import type { ViewMode } from "../src/client/state/mode"
import { createStore } from "../src/client/state/store"
import type { InboxRow, InboxView } from "../src/client/view-model"
import type { Section } from "../src/domain/placement"

function row(id: string, section: Section, woke = false): InboxRow {
  return {
    id,
    title: id === "untitled" ? null : `Title ${id}`,
    workspace: null,
    pinned: false,
    status: { kind: "idle" },
    attention: false,
    selected: false,
    group: null,
    placement: { section, returnedAt: 0, settledAt: null, snoozedUntil: null, woke },
  }
}

const VIEW: InboxView = {
  sections: {
    pinned: [],
    active: [row("a", "active"), row("w", "active", true), row("untitled", "active")],
    working: [],
    snoozed: [row("s", "snoozed")],
    settled: [row("d", "settled")],
  },
  groups: [
    {
      id: "bot:x",
      label: "X",
      rows: [{ ...row("g", "working"), group: { id: "bot:x", label: "X" } }],
      attention: 0,
    },
  ],
  count: 6,
  attention: 0,
}

function harness(initialMode: ViewMode = "inbox") {
  const actions: InboxActions = {
    settle: vi.fn(async () => {}),
    unsettle: vi.fn(async () => {}),
    snooze: vi.fn(async () => {}),
    wake: vi.fn(async () => {}),
  }
  const mode = createStore<ViewMode>(initialMode)
  const view = createStore<InboxView | null>(VIEW)
  const openSnoozeMenu = vi.fn()
  const deps: MenuDeps = {
    mode,
    view,
    actions,
    t: (key, params) => (params === undefined ? key : `${key}:${Object.values(params).join("|")}`),
    presets: () => [{ id: "hour", until: 99, label: "In 1 hour", timeLabel: "22:00" }],
    openSnoozeMenu,
  }
  return { menus: createInboxMenus(deps), actions, mode, view, openSnoozeMenu }
}

const signal = new AbortController().signal

async function ids(h: ReturnType<typeof harness>, sessionId: string) {
  const items = await h.menus.session.resolve({ sessionId, displayTitle: "" }, signal)
  return items.map((item) => item.id)
}

describe("inbox menus", () => {
  it("adds settle and snooze to an active session", async () => {
    const h = harness()
    expect(await ids(h, "a")).toEqual(["settle", "snooze"])
  })

  it("offers to unsettle a settled session and to wake a snoozed one", async () => {
    const h = harness()
    expect(await ids(h, "d")).toEqual(["unsettle", "snooze"])
    expect(await ids(h, "s")).toEqual(["settle", "wake"])
  })

  it("adds settle and snooze to a session in a group shelf", async () => {
    const h = harness()
    expect(await ids(h, "g")).toEqual(["settle", "snooze"])
  })

  it("treats a session that already woke as an active one", async () => {
    const h = harness()
    expect(await ids(h, "w")).toEqual(["settle", "snooze"])
  })

  it("offers neither settle nor snooze while the session waits for you", async () => {
    const h = harness()
    const waiting = { ...row("q", "active"), status: { kind: "question" as const } }
    h.view.set({ ...VIEW, sections: { ...VIEW.sections, active: [waiting] } })
    expect(await ids(h, "q")).toEqual([])
  })

  it("adds nothing outside the inbox view or for an unknown session", async () => {
    expect(await ids(harness("workspaces"), "a")).toEqual([])
    expect(await ids(harness(), "missing")).toEqual([])
  })

  it("runs each action for the session", async () => {
    const h = harness()
    const items = await h.menus.session.resolve({ sessionId: "untitled", displayTitle: "" }, signal)
    await items[0]?.run()
    await items[1]?.run()
    expect(h.actions.settle).toHaveBeenCalledWith("untitled", "untitled")
    expect(h.openSnoozeMenu).toHaveBeenCalledWith("untitled")
  })

  it("lists snooze presets with their wake time", async () => {
    const h = harness()
    const items = await h.menus.snooze.resolve({ sessionId: "a" }, signal)
    expect(items.map((item) => item.label)).toEqual(["snooze.at:In 1 hour|22:00"])
    await items[0]?.run()
    expect(h.actions.snooze).toHaveBeenCalledWith("a", 99, "22:00")
  })

  it("re-resolves when the view or the mode changes", () => {
    const h = harness()
    expect(h.menus.session.observe?.({ sessionId: "a", displayTitle: "" })).toHaveLength(2)
  })
})
