import type { SessionEvent } from "@deepseek-ai/dsh-session"
import type { ProjectionDefinition } from "@deepseek-ai/dsh-session-projection"
import {
  ACTIVITY_KEY,
  type ActivityView,
  EMPTY_ACTIVITY,
  type TurnOutcome,
} from "../shared/activity"
import { activitySchema } from "../shared/schema"

declare module "@deepseek-ai/dsh-session-projection/types" {
  interface SessionProjectionMap {
    inboxActivity: ActivityView
  }
}

type ActivityDefinition = ProjectionDefinition<typeof ACTIVITY_KEY, ActivityView>

type ActivityProjection = Omit<ActivityDefinition, "wire"> & {
  wire: NonNullable<ActivityDefinition["wire"]>
}

function outcomeOf(kind: string): TurnOutcome {
  switch (kind) {
    case "completed":
    case "error":
    case "aborted":
      return kind
    default:
      return "other"
  }
}

function applyActivity(state: ActivityView, event: SessionEvent): ActivityView {
  switch (event.type) {
    case "turn/start":
      return { ...state, turnStartedAt: event.time }
    case "turn/end":
      return {
        turnStartedAt: null,
        lastTurnEndedAt: event.time,
        lastTurnOutcome: outcomeOf(event.data.reason.kind),
      }
    default:
      return state
  }
}

export const activityProjection: ActivityProjection = {
  key: ACTIVITY_KEY,
  stateSchema: activitySchema,
  stateVersion: 1,
  init: () => EMPTY_ACTIVITY,
  apply: applyActivity,
  wire: {
    viewSchema: activitySchema,
    view: (state) => state,
  },
}
