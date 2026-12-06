export const ACTIVITY_KEY = "inboxActivity"

export type TurnOutcome = "completed" | "error" | "aborted" | "other"

export interface ActivityView {
  readonly turnStartedAt: number | null
  readonly lastTurnEndedAt: number | null
  readonly lastTurnOutcome: TurnOutcome | null
}

export const EMPTY_ACTIVITY: ActivityView = {
  turnStartedAt: null,
  lastTurnEndedAt: null,
  lastTurnOutcome: null,
}
