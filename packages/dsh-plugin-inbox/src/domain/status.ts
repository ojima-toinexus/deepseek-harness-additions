import type { ActivityView } from "../shared/activity"
import type { LiveStatus } from "./placement"

export type RowStatus =
  | { readonly kind: "approval" }
  | { readonly kind: "plan-review" }
  | { readonly kind: "question" }
  | { readonly kind: "woke" }
  | { readonly kind: "working"; readonly since: number | null }
  | { readonly kind: "subagents"; readonly count: number }
  | { readonly kind: "failed" }
  | { readonly kind: "done" }
  | { readonly kind: "idle" }

export function rowStatus(
  live: LiveStatus,
  activity: ActivityView | null,
  woke: boolean,
): RowStatus {
  if (live.pending !== null) return { kind: live.pending }
  if (woke) return { kind: "woke" }
  if (live.running) {
    return { kind: "working", since: activity === null ? null : activity.turnStartedAt }
  }
  if (live.runningChildren > 0) return { kind: "subagents", count: live.runningChildren }
  if (live.completionUnread) {
    return activity !== null && activity.lastTurnOutcome === "error"
      ? { kind: "failed" }
      : { kind: "done" }
  }
  return { kind: "idle" }
}

export function waitsForYou(status: RowStatus): boolean {
  return status.kind === "approval" || status.kind === "plan-review" || status.kind === "question"
}

export function needsAttention(status: RowStatus): boolean {
  switch (status.kind) {
    case "approval":
    case "plan-review":
    case "question":
    case "woke":
    case "failed":
    case "done":
      return true
    case "working":
    case "subagents":
    case "idle":
      return false
  }
}
