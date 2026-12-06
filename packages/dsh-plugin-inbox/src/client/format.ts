import type { RowStatus } from "../domain/status"
import { elapsedParts, relativeTime } from "../domain/time"
import type { Translate } from "./types"

export function relativeLabel(at: number, now: number, t: Translate): string {
  const time = relativeTime(at, now)
  return time.unit === "now" ? t("time.now") : t(`time.${time.unit}`, { n: time.n })
}

export function elapsedLabel(since: number, now: number, t: Translate): string {
  const { hours, minutes } = elapsedParts(since, now)
  return hours === 0
    ? t("elapsed.minutes", { m: minutes })
    : t("elapsed.hours", { h: hours, m: minutes })
}

export function statusLabel(status: RowStatus, now: number, t: Translate): string | null {
  switch (status.kind) {
    case "approval":
      return t("status.approval")
    case "plan-review":
      return t("status.planReview")
    case "question":
      return t("status.question")
    case "woke":
      return t("status.woke")
    case "working":
      return status.since === null
        ? t("status.working")
        : `${t("status.working")} ${elapsedLabel(status.since, now, t)}`
    case "subagents":
      return t(status.count === 1 ? "status.subagents.one" : "status.subagents.other", {
        n: status.count,
      })
    case "failed":
      return t("status.failed")
    case "done":
      return t("status.done")
    case "idle":
      return null
  }
}

function sameDay(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  )
}

export function clockLabel(at: number, now: number, locale: string): string {
  const date = new Date(at)
  const options: Intl.DateTimeFormatOptions = sameDay(date, new Date(now))
    ? { hour: "numeric", minute: "2-digit" }
    : { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" }
  return new Intl.DateTimeFormat(locale, options).format(date)
}
