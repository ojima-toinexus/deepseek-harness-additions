import type { ActivityView } from "../shared/activity"
import type { InboxMark } from "../shared/model"
import { latest } from "./timeline"

const DAY_MS = 86_400_000

export type Section = "pinned" | "active" | "working" | "snoozed" | "settled"

export const SECTIONS: readonly Section[] = ["pinned", "active", "working", "snoozed", "settled"]

export type PendingKind = "approval" | "plan-review" | "question"

export interface LiveStatus {
  readonly running: boolean
  readonly runningChildren: number
  readonly pending: PendingKind | null
  readonly completionUnread: boolean
}

export interface PlacementInput {
  readonly pinned: boolean
  readonly mark: InboxMark | null
  readonly lastPromptAt: number
  readonly activity: ActivityView | null
  readonly live: LiveStatus
  readonly now: number
  readonly autoSettleDays: number
}

export interface Placement {
  readonly section: Section
  readonly returnedAt: number
  readonly settledAt: number | null
  readonly snoozedUntil: number | null
  readonly woke: boolean
}

type Snooze =
  | { readonly state: "none" }
  | { readonly state: "asleep"; readonly until: number }
  | { readonly state: "woke"; readonly at: number }

function snoozeOf(input: PlacementInput): Snooze {
  const { mark, live, activity, now } = input
  if (mark === null || mark.snoozedAt === null || mark.snoozedUntil === null) {
    return { state: "none" }
  }
  const failedAt =
    activity !== null && activity.lastTurnOutcome === "error" ? activity.lastTurnEndedAt : null
  if (failedAt !== null && failedAt > mark.snoozedAt) return { state: "woke", at: failedAt }
  if (live.pending !== null) return { state: "woke", at: mark.snoozedAt }
  if (now >= mark.snoozedUntil) return { state: "woke", at: mark.snoozedUntil }
  return { state: "asleep", until: mark.snoozedUntil }
}

export function placeSession(input: PlacementInput): Placement {
  const { mark, live, activity, pinned, now, autoSettleDays } = input
  const snooze = snoozeOf(input)
  const contentAt = latest(
    input.lastPromptAt,
    activity === null ? null : activity.turnStartedAt,
    activity === null ? null : activity.lastTurnEndedAt,
  )
  const returnedAt = latest(
    contentAt,
    mark === null ? null : mark.returnedAt,
    snooze.state === "woke" ? snooze.at : null,
  )
  const woke = snooze.state === "woke"
  const place = (section: Section, settledAt: number | null = null): Placement => ({
    section,
    returnedAt,
    settledAt,
    snoozedUntil: snooze.state === "asleep" ? snooze.until : null,
    woke,
  })

  if (snooze.state === "asleep") return place("snoozed")

  const waiting = live.pending !== null
  const busy = live.running || live.runningChildren > 0

  if (!waiting && mark !== null && mark.settledAt !== null && mark.settledAt > contentAt) {
    return place("settled", mark.settledAt)
  }
  if (pinned) return place("pinned")
  if (busy && !waiting) return place("working")

  const autoSettledAt = returnedAt + autoSettleDays * DAY_MS
  if (autoSettleDays > 0 && !waiting && !woke && now >= autoSettledAt) {
    return place("settled", autoSettledAt)
  }
  return place("active")
}
