const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS
const MONTH_MS = 30 * DAY_MS
const YEAR_MS = 365 * DAY_MS

export type RelativeTime =
  | { readonly unit: "now" }
  | { readonly unit: "minutes" | "hours" | "days" | "months" | "years"; readonly n: number }

const UNITS = [
  { unit: "years", size: YEAR_MS },
  { unit: "months", size: MONTH_MS },
  { unit: "days", size: DAY_MS },
  { unit: "hours", size: HOUR_MS },
  { unit: "minutes", size: MINUTE_MS },
] as const

export function relativeTime(at: number, now: number): RelativeTime {
  const age = now - at
  for (const { unit, size } of UNITS) {
    if (age >= size) return { unit, n: Math.floor(age / size) }
  }
  return { unit: "now" }
}

export interface ElapsedParts {
  readonly hours: number
  readonly minutes: number
}

export function elapsedParts(since: number, now: number): ElapsedParts {
  const total = Math.max(0, Math.floor((now - since) / MINUTE_MS))
  return { hours: Math.floor(total / 60), minutes: total % 60 }
}
