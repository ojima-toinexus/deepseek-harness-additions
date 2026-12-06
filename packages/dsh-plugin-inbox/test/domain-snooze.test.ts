import { describe, expect, it } from "vitest"
import { snoozePresets } from "../src/domain/snooze"

describe("snoozePresets", () => {
  it("offers one hour, three hours, tomorrow morning, and next Monday morning", () => {
    const now = new Date(2026, 10, 27, 21, 15)
    expect(snoozePresets(now)).toEqual([
      { id: "hour", until: new Date(2026, 10, 27, 22, 15).getTime() },
      { id: "threeHours", until: new Date(2026, 10, 28, 0, 15).getTime() },
      { id: "tomorrow", until: new Date(2026, 10, 28, 9, 0).getTime() },
      { id: "nextWeek", until: new Date(2026, 10, 30, 9, 0).getTime() },
    ])
  })

  it("moves next week a full week ahead on a Monday", () => {
    const monday = new Date(2026, 10, 30, 8, 0)
    const nextWeek = snoozePresets(monday).find((preset) => preset.id === "nextWeek")
    expect(nextWeek?.until).toBe(new Date(2026, 11, 7, 9, 0).getTime())
  })

  it("keeps the presets after now", () => {
    const now = new Date(2026, 10, 27, 23, 59)
    for (const preset of snoozePresets(now)) expect(preset.until).toBeGreaterThan(now.getTime())
  })
})
