import { describe, expect, it } from "vitest"
import { clockLabel, elapsedLabel, relativeLabel, statusLabel } from "../src/client/format"
import { en } from "../src/client/i18n"
import type { Translate } from "../src/client/types"

const t: Translate = (key, params = {}) =>
  (en[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ""))

const MINUTE = 60_000

describe("relativeLabel", () => {
  it("uses the compact unit labels", () => {
    expect(relativeLabel(0, 30_000, t)).toBe("now")
    expect(relativeLabel(0, 5 * MINUTE, t)).toBe("5m")
    expect(relativeLabel(0, 3 * 60 * MINUTE, t)).toBe("3h")
  })
})

describe("elapsedLabel", () => {
  it("shows minutes, then hours and minutes", () => {
    expect(elapsedLabel(0, 7 * MINUTE, t)).toBe("7m")
    expect(elapsedLabel(0, 125 * MINUTE, t)).toBe("2h 5m")
  })
})

describe("statusLabel", () => {
  const now = 10 * MINUTE
  it("names each state", () => {
    expect(statusLabel({ kind: "approval" }, now, t)).toBe("Approval")
    expect(statusLabel({ kind: "plan-review" }, now, t)).toBe("Plan review")
    expect(statusLabel({ kind: "question" }, now, t)).toBe("Answer")
    expect(statusLabel({ kind: "woke" }, now, t)).toBe("Woke")
    expect(statusLabel({ kind: "subagents", count: 1 }, now, t)).toBe("1 subagent")
    expect(statusLabel({ kind: "subagents", count: 2 }, now, t)).toBe("2 subagents")
    expect(statusLabel({ kind: "failed" }, now, t)).toBe("Failed")
    expect(statusLabel({ kind: "done" }, now, t)).toBe("Done")
    expect(statusLabel({ kind: "idle" }, now, t)).toBeNull()
  })

  it("adds the elapsed time to a running session when its start is known", () => {
    expect(statusLabel({ kind: "working", since: 7 * MINUTE }, now, t)).toBe("Working 3m")
    expect(statusLabel({ kind: "working", since: null }, now, t)).toBe("Working")
  })
})

describe("clockLabel", () => {
  it("shows only the time for today and the date otherwise", () => {
    const now = new Date(2026, 10, 27, 10, 0).getTime()
    const today = new Date(2026, 10, 27, 21, 5).getTime()
    const later = new Date(2026, 10, 28, 9, 0).getTime()
    expect(clockLabel(today, now, "en-US")).toBe("9:05 PM")
    expect(clockLabel(later, now, "en-US")).toBe("11/28, 9:00 AM")
  })
})
