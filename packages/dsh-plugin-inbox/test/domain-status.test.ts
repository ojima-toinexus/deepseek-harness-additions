import { describe, expect, it } from "vitest"
import type { LiveStatus } from "../src/domain/placement"
import { needsAttention, rowStatus, waitsForYou } from "../src/domain/status"
import type { ActivityView } from "../src/shared/activity"

const quiet: LiveStatus = {
  running: false,
  runningChildren: 0,
  pending: null,
  completionUnread: false,
}
const running: ActivityView = {
  turnStartedAt: 500,
  lastTurnEndedAt: 100,
  lastTurnOutcome: "completed",
}
const failed: ActivityView = { turnStartedAt: null, lastTurnEndedAt: 900, lastTurnOutcome: "error" }

describe("rowStatus", () => {
  it("shows what waits for you first", () => {
    expect(rowStatus({ ...quiet, running: true, pending: "approval" }, running, true)).toEqual({
      kind: "approval",
    })
    expect(rowStatus({ ...quiet, pending: "plan-review" }, null, false)).toEqual({
      kind: "plan-review",
    })
    expect(rowStatus({ ...quiet, pending: "question" }, null, false)).toEqual({ kind: "question" })
  })

  it("shows a woken session before its live state", () => {
    expect(rowStatus({ ...quiet, running: true }, running, true)).toEqual({ kind: "woke" })
  })

  it("shows a running session with its turn start when known", () => {
    expect(rowStatus({ ...quiet, running: true }, running, false)).toEqual({
      kind: "working",
      since: 500,
    })
    expect(rowStatus({ ...quiet, running: true }, null, false)).toEqual({
      kind: "working",
      since: null,
    })
  })

  it("shows running subagents of an idle session", () => {
    expect(rowStatus({ ...quiet, runningChildren: 2 }, null, false)).toEqual({
      kind: "subagents",
      count: 2,
    })
  })

  it("shows an unread failure and an unread completion", () => {
    expect(rowStatus({ ...quiet, completionUnread: true }, failed, false)).toEqual({
      kind: "failed",
    })
    expect(rowStatus({ ...quiet, completionUnread: true }, null, false)).toEqual({ kind: "done" })
  })

  it("shows nothing for a read, quiet session", () => {
    expect(rowStatus(quiet, failed, false)).toEqual({ kind: "idle" })
  })
})

describe("waitsForYou", () => {
  it("is true only while an approval, a plan review, or an answer is pending", () => {
    expect(waitsForYou({ kind: "approval" })).toBe(true)
    expect(waitsForYou({ kind: "plan-review" })).toBe(true)
    expect(waitsForYou({ kind: "question" })).toBe(true)
    expect(waitsForYou({ kind: "woke" })).toBe(false)
    expect(waitsForYou({ kind: "done" })).toBe(false)
  })
})

describe("needsAttention", () => {
  it("is true for states that ask you to act or read", () => {
    const kinds = ["approval", "plan-review", "question", "woke", "failed", "done"] as const
    for (const kind of kinds) expect(needsAttention({ kind })).toBe(true)
  })

  it("is false for running and quiet states", () => {
    expect(needsAttention({ kind: "working", since: null })).toBe(false)
    expect(needsAttention({ kind: "subagents", count: 1 })).toBe(false)
    expect(needsAttention({ kind: "idle" })).toBe(false)
  })
})
