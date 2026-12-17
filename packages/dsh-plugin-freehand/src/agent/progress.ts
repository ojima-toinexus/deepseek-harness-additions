import type { SessionEvent } from "@deepseek-ai/dsh-session"
import type { ProjectionDefinition } from "@deepseek-ai/dsh-session-projection"
import { z } from "zod"
import {
  emptyProgress,
  foldProgress,
  type ProgressEvent,
  type ProgressState,
} from "../core/progress"
import { replyFacts } from "./replies"
import { PROGRESS_SOURCE } from "./sources"

export const PROGRESS_KEY = "freehandProgress"

const count = z.number().int().min(0)

const progressStateSchema: z.ZodType<ProgressState> = z.object({
  silent: count,
  sent: count,
  since: count,
})

export const progressProjection: ProjectionDefinition<typeof PROGRESS_KEY, ProgressState> = {
  key: PROGRESS_KEY,
  stateSchema: progressStateSchema,
  stateVersion: 1,
  init: () => emptyProgress(),
  apply: (state, event) => {
    const progress = progressEventOf(event)
    return progress === null ? state : foldProgress(state, progress)
  },
}

export function progressEventOf(event: SessionEvent): ProgressEvent | null {
  switch (event.type) {
    case "turn/start":
      return { kind: "turn-start", time: event.time }
    case "assistant/message":
      return {
        kind: "reply",
        time: event.time,
        text: replyFacts(event.data.message, event.data.stream).text,
      }
    case "user/message":
      return event.data.source.kind === PROGRESS_SOURCE
        ? { kind: "reminder", time: event.time }
        : null
    default:
      return null
  }
}
