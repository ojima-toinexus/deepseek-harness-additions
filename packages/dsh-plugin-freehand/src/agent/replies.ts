import type { AssistantMessage, AssistantStreamRecord } from "@deepseek-ai/dsh-llm"
import { lastAssistantStreamChunk } from "@deepseek-ai/dsh-llm"
import type { SessionEvent } from "@deepseek-ai/dsh-session"
import type { ProjectionDefinition } from "@deepseek-ai/dsh-session-projection"
import { z } from "zod"
import { emptyReplies, foldReplies, type ReplyEvent, type ReplyState } from "../core/replies"

export const REPLIES_KEY = "freehandReplies"

const replyStateSchema: z.ZodType<ReplyState> = z.object({
  previousTurnEndedByUser: z.boolean(),
  cutOff: z.boolean(),
})

export const repliesProjection: ProjectionDefinition<typeof REPLIES_KEY, ReplyState> = {
  key: REPLIES_KEY,
  stateSchema: replyStateSchema,
  stateVersion: 1,
  init: () => emptyReplies(),
  apply: (state, event) => {
    const reply = replyEventOf(event)
    return reply === null ? state : foldReplies(state, reply)
  },
}

export function replyEventOf(event: SessionEvent): ReplyEvent | null {
  switch (event.type) {
    case "turn/start":
      return { kind: "turn-start" }
    case "assistant/message":
      return {
        kind: "reply",
        cutOff: replyFacts(event.data.message, event.data.stream).cutOff,
      }
    case "turn/end": {
      const { reason } = event.data
      return {
        kind: "turn-end",
        abortedByUser: reason.kind === "aborted" && reason.reason.kind === "user",
      }
    }
    default:
      return null
  }
}

export interface ReplyFacts {
  readonly text: boolean
  readonly cutOff: boolean
}

export function replyFacts(
  message: AssistantMessage,
  stream: readonly AssistantStreamRecord[],
): ReplyFacts {
  return {
    text: message.content.some((block) => block.type === "text" && block.text.trim() !== ""),
    cutOff: lastAssistantStreamChunk(stream, "finish")?.reason.kind === "max-tokens",
  }
}
