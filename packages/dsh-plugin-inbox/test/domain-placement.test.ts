import { describe, expect, it } from "vitest"
import { type LiveStatus, type PlacementInput, placeSession } from "../src/domain/placement"
import type { ActivityView } from "../src/shared/activity"
import { EMPTY_MARK } from "../src/shared/model"

const DAY = 86_400_000
const NOW = 100 * DAY

const quiet: LiveStatus = {
  running: false,
  runningChildren: 0,
  pending: null,
  completionUnread: false,
}

const ended = (
  at: number,
  outcome: ActivityView["lastTurnOutcome"] = "completed",
): ActivityView => ({
  turnStartedAt: null,
  lastTurnEndedAt: at,
  lastTurnOutcome: outcome,
})

function input(overrides: Partial<PlacementInput>): PlacementInput {
  return {
    pinned: false,
    mark: null,
    lastPromptAt: NOW - 1000,
    activity: null,
    live: quiet,
    now: NOW,
    autoSettleDays: 7,
    ...overrides,
  }
}

describe("placeSession", () => {
  it("puts a quiet session in Active, ordered by its last prompt", () => {
    expect(placeSession(input({}))).toEqual({
      section: "active",
      returnedAt: NOW - 1000,
      settledAt: null,
      snoozedUntil: null,
      woke: false,
    })
  })

  it("orders Active by the newest of prompt, turn end, and return", () => {
    const placement = placeSession(
      input({
        lastPromptAt: NOW - 5000,
        activity: ended(NOW - 3000),
        mark: { ...EMPTY_MARK, returnedAt: NOW - 4000 },
      }),
    )
    expect(placement.returnedAt).toBe(NOW - 3000)
  })

  it("puts a running session that needs nothing in Working", () => {
    expect(placeSession(input({ live: { ...quiet, running: true } })).section).toBe("working")
    expect(placeSession(input({ live: { ...quiet, runningChildren: 2 } })).section).toBe("working")
  })

  it("keeps a running session that waits for you in Active", () => {
    const live: LiveStatus = { ...quiet, running: true, pending: "approval" }
    expect(placeSession(input({ live })).section).toBe("active")
  })

  it("puts a pinned session in Pinned, even when it runs", () => {
    expect(placeSession(input({ pinned: true, live: { ...quiet, running: true } })).section).toBe(
      "pinned",
    )
  })

  it("settles a session settled after its latest activity", () => {
    const placement = placeSession(
      input({ activity: ended(NOW - 900), mark: { ...EMPTY_MARK, settledAt: NOW - 500 } }),
    )
    expect(placement.section).toBe("settled")
    expect(placement.settledAt).toBe(NOW - 500)
  })

  it("brings a settled session back when a later turn ends", () => {
    const placement = placeSession(
      input({ activity: ended(NOW - 100), mark: { ...EMPTY_MARK, settledAt: NOW - 500 } }),
    )
    expect(placement.section).toBe("active")
  })

  it("brings a settled session back when a later prompt arrives", () => {
    const placement = placeSession(
      input({ lastPromptAt: NOW - 100, mark: { ...EMPTY_MARK, settledAt: NOW - 500 } }),
    )
    expect(placement.section).toBe("active")
  })

  it("brings a settled session back when a later turn starts without a prompt", () => {
    const placement = placeSession(
      input({
        activity: {
          turnStartedAt: NOW - 100,
          lastTurnEndedAt: NOW - 900,
          lastTurnOutcome: "completed",
        },
        live: { ...quiet, running: true },
        mark: { ...EMPTY_MARK, settledAt: NOW - 500 },
      }),
    )
    expect(placement.section).toBe("working")
  })

  it("keeps a settled session that waits for you in Active", () => {
    const placement = placeSession(
      input({
        live: { ...quiet, pending: "question" },
        mark: { ...EMPTY_MARK, settledAt: NOW - 500 },
      }),
    )
    expect(placement.section).toBe("active")
  })

  it("settles a pinned session that you settled", () => {
    const placement = placeSession(input({ pinned: true, mark: { ...EMPTY_MARK, settledAt: NOW } }))
    expect(placement.section).toBe("settled")
  })

  describe("auto-settle", () => {
    it("settles a session without activity for the period", () => {
      const placement = placeSession(input({ lastPromptAt: NOW - 8 * DAY }))
      expect(placement).toEqual({
        section: "settled",
        returnedAt: NOW - 8 * DAY,
        settledAt: NOW - DAY,
        snoozedUntil: null,
        woke: false,
      })
    })

    it("keeps a session whose last turn ended inside the period", () => {
      const placement = placeSession(
        input({ lastPromptAt: NOW - 8 * DAY, activity: ended(NOW - 6 * DAY) }),
      )
      expect(placement.section).toBe("active")
    })

    it("counts a manual return as activity", () => {
      const placement = placeSession(
        input({ lastPromptAt: NOW - 30 * DAY, mark: { ...EMPTY_MARK, returnedAt: NOW - DAY } }),
      )
      expect(placement.section).toBe("active")
    })

    it("never settles pinned, running, or waiting sessions by itself", () => {
      const old = NOW - 30 * DAY
      expect(placeSession(input({ lastPromptAt: old, pinned: true })).section).toBe("pinned")
      expect(
        placeSession(input({ lastPromptAt: old, live: { ...quiet, running: true } })).section,
      ).toBe("working")
      expect(
        placeSession(input({ lastPromptAt: old, live: { ...quiet, pending: "approval" } })).section,
      ).toBe("active")
    })

    it("is off when the period is zero", () => {
      const placement = placeSession(input({ lastPromptAt: NOW - 300 * DAY, autoSettleDays: 0 }))
      expect(placement.section).toBe("active")
    })
  })

  describe("snooze", () => {
    const mark = { ...EMPTY_MARK, snoozedAt: NOW - 1000, snoozedUntil: NOW + 1000 }

    it("hides a session until its wake time", () => {
      expect(placeSession(input({ mark }))).toEqual({
        section: "snoozed",
        returnedAt: NOW - 1000,
        settledAt: null,
        snoozedUntil: NOW + 1000,
        woke: false,
      })
    })

    it("hides a pinned or running session as well", () => {
      expect(placeSession(input({ mark, pinned: true })).section).toBe("snoozed")
      expect(placeSession(input({ mark, live: { ...quiet, running: true } })).section).toBe(
        "snoozed",
      )
    })

    it("wakes a session at its wake time and orders it by that time", () => {
      const placement = placeSession(input({ mark, now: NOW + 1000 }))
      expect(placement).toEqual({
        section: "active",
        returnedAt: NOW + 1000,
        settledAt: null,
        snoozedUntil: null,
        woke: true,
      })
    })

    it("wakes a session early when it waits for you", () => {
      const placement = placeSession(input({ mark, live: { ...quiet, pending: "plan-review" } }))
      expect(placement.section).toBe("active")
      expect(placement.woke).toBe(true)
    })

    it("wakes a session early when a turn fails after the snooze", () => {
      const placement = placeSession(input({ mark, activity: ended(NOW - 500, "error") }))
      expect(placement.section).toBe("active")
      expect(placement.woke).toBe(true)
      expect(placement.returnedAt).toBe(NOW - 500)
    })

    it("stays asleep after a turn that ends normally", () => {
      const placement = placeSession(input({ mark, activity: ended(NOW - 500) }))
      expect(placement.section).toBe("snoozed")
    })

    it("does not count a failure from before the snooze", () => {
      const placement = placeSession(input({ mark, activity: ended(NOW - 5000, "error") }))
      expect(placement.section).toBe("snoozed")
    })

    it("places a woken pinned session in Pinned", () => {
      const placement = placeSession(input({ mark, pinned: true, now: NOW + 2000 }))
      expect(placement.section).toBe("pinned")
      expect(placement.woke).toBe(true)
    })
  })
})
