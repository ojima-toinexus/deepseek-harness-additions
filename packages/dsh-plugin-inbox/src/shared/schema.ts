import { z } from "zod"
import type { ActivityView } from "./activity"
import type { InboxMark } from "./model"

const time = z.number().int().nonnegative().nullable()

export const markSchema: z.ZodType<InboxMark> = z
  .object({
    settledAt: time,
    returnedAt: time,
    snoozedAt: time,
    snoozedUntil: time,
  })
  .strict()
  .refine((mark) => (mark.snoozedAt === null) === (mark.snoozedUntil === null), {
    message: "snoozedAt and snoozedUntil are set together",
  })

export const activitySchema: z.ZodType<ActivityView> = z
  .object({
    turnStartedAt: time,
    lastTurnEndedAt: time,
    lastTurnOutcome: z.enum(["completed", "error", "aborted", "other"]).nullable(),
  })
  .strict()
