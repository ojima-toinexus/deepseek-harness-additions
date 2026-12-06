import { describe, expect, it } from "vitest"
import { applyMarkAction, isEmptyMark } from "../src/domain/marks"
import { EMPTY_MARK, type InboxMark } from "../src/shared/model"

const NOW = 1_000_000

const snoozed: InboxMark = {
  settledAt: null,
  returnedAt: null,
  snoozedAt: 10,
  snoozedUntil: 5_000_000,
}

describe("applyMarkAction", () => {
  it("settles a session and drops its snooze", () => {
    expect(applyMarkAction(snoozed, { kind: "settle" }, NOW)).toEqual({
      status: "ok",
      value: { settledAt: NOW, returnedAt: null, snoozedAt: null, snoozedUntil: null },
    })
  })

  it("unsettles a session and records when it came back", () => {
    const settled: InboxMark = { ...EMPTY_MARK, settledAt: 5 }
    expect(applyMarkAction(settled, { kind: "unsettle" }, NOW)).toEqual({
      status: "ok",
      value: { settledAt: null, returnedAt: NOW, snoozedAt: null, snoozedUntil: null },
    })
  })

  it("snoozes a session until a later time", () => {
    const settled: InboxMark = { ...EMPTY_MARK, settledAt: 5 }
    expect(applyMarkAction(settled, { kind: "snooze", until: NOW + 60_000 }, NOW)).toEqual({
      status: "ok",
      value: { settledAt: null, returnedAt: null, snoozedAt: NOW, snoozedUntil: NOW + 60_000 },
    })
  })

  it("refuses a wake time that is not in the future", () => {
    const result = applyMarkAction(EMPTY_MARK, { kind: "snooze", until: NOW }, NOW)
    expect(result.status).toBe("error")
    if (result.status === "error") expect(result.error.code).toBe("invalid-time")
  })

  it("wakes a snoozed session and records when it came back", () => {
    expect(applyMarkAction(snoozed, { kind: "wake" }, NOW)).toEqual({
      status: "ok",
      value: { settledAt: null, returnedAt: NOW, snoozedAt: null, snoozedUntil: null },
    })
  })

  it("restores an earlier mark as it was", () => {
    expect(applyMarkAction(EMPTY_MARK, { kind: "restore", mark: snoozed }, NOW)).toEqual({
      status: "ok",
      value: snoozed,
    })
  })
})

describe("isEmptyMark", () => {
  it("is true only when every field is empty", () => {
    expect(isEmptyMark(EMPTY_MARK)).toBe(true)
    expect(isEmptyMark(snoozed)).toBe(false)
  })
})
