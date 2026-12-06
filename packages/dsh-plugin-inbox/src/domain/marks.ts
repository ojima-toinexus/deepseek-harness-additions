import { failure, type InboxMark, type InboxOutcome, type MarkAction, ok } from "../shared/model"

export function applyMarkAction(
  mark: InboxMark,
  action: MarkAction,
  now: number,
): InboxOutcome<InboxMark> {
  switch (action.kind) {
    case "settle":
      return ok({ ...mark, settledAt: now, snoozedAt: null, snoozedUntil: null })
    case "unsettle":
      return ok({ ...mark, settledAt: null, returnedAt: now })
    case "snooze":
      if (action.until <= now)
        return failure("invalid-time", "The wake time must be in the future.")
      return ok({ ...mark, settledAt: null, snoozedAt: now, snoozedUntil: action.until })
    case "wake":
      return ok({ ...mark, returnedAt: now, snoozedAt: null, snoozedUntil: null })
    case "restore":
      return ok(action.mark)
  }
}

export function isEmptyMark(mark: InboxMark): boolean {
  return (
    mark.settledAt === null &&
    mark.returnedAt === null &&
    mark.snoozedAt === null &&
    mark.snoozedUntil === null
  )
}
