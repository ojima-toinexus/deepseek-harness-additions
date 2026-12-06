import { describe, expect, it } from "vitest"
import { elapsedParts, relativeTime } from "../src/domain/time"

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

describe("relativeTime", () => {
  it("uses the largest whole unit", () => {
    const now = 1000 * DAY
    expect(relativeTime(now - 30_000, now)).toEqual({ unit: "now" })
    expect(relativeTime(now - 5 * MINUTE, now)).toEqual({ unit: "minutes", n: 5 })
    expect(relativeTime(now - 3 * HOUR, now)).toEqual({ unit: "hours", n: 3 })
    expect(relativeTime(now - 2 * DAY, now)).toEqual({ unit: "days", n: 2 })
    expect(relativeTime(now - 65 * DAY, now)).toEqual({ unit: "months", n: 2 })
    expect(relativeTime(now - 800 * DAY, now)).toEqual({ unit: "years", n: 2 })
  })

  it("treats a time in the future as now", () => {
    expect(relativeTime(2000, 1000)).toEqual({ unit: "now" })
  })
})

describe("elapsedParts", () => {
  it("splits a duration into hours and minutes", () => {
    expect(elapsedParts(0, 45_000)).toEqual({ hours: 0, minutes: 0 })
    expect(elapsedParts(0, 7 * MINUTE)).toEqual({ hours: 0, minutes: 7 })
    expect(elapsedParts(0, 2 * HOUR + 5 * MINUTE)).toEqual({ hours: 2, minutes: 5 })
  })

  it("treats a start in the future as zero", () => {
    expect(elapsedParts(5000, 1000)).toEqual({ hours: 0, minutes: 0 })
  })
})
