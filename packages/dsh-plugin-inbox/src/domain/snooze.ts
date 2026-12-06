const HOUR_MS = 3_600_000
const MORNING_HOUR = 9
const MONDAY = 1
const WEEK_DAYS = 7

export type SnoozePresetId = "hour" | "threeHours" | "tomorrow" | "nextWeek"

export interface SnoozePreset {
  readonly id: SnoozePresetId
  readonly until: number
}

function morningAfter(now: Date, days: number): number {
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + days,
    MORNING_HOUR,
    0,
  ).getTime()
}

function daysUntilNextMonday(now: Date): number {
  const ahead = (MONDAY - now.getDay() + WEEK_DAYS) % WEEK_DAYS
  return ahead === 0 ? WEEK_DAYS : ahead
}

export function snoozePresets(now: Date): readonly SnoozePreset[] {
  const time = now.getTime()
  return [
    { id: "hour", until: time + HOUR_MS },
    { id: "threeHours", until: time + 3 * HOUR_MS },
    { id: "tomorrow", until: morningAfter(now, 1) },
    { id: "nextWeek", until: morningAfter(now, daysUntilNextMonday(now)) },
  ]
}
