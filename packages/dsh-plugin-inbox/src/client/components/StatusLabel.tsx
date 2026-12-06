import type { RowStatus } from "../../domain/status"
import { statusLabel } from "../format"
import type { Translate } from "../types"

type Tone = "warn" | "busy" | "error" | "done"

function toneOf(status: RowStatus): Tone | null {
  switch (status.kind) {
    case "approval":
    case "plan-review":
    case "question":
    case "woke":
      return "warn"
    case "working":
    case "subagents":
      return "busy"
    case "failed":
      return "error"
    case "done":
      return "done"
    case "idle":
      return null
  }
}

export function StatusLabel(props: { status: RowStatus; now: number; t: Translate }) {
  const { status, now, t } = props
  const label = statusLabel(status, now, t)
  const tone = toneOf(status)
  if (label === null || tone === null) return null
  return (
    <span className="dsh-inbox-status" data-tone={tone}>
      <span className="dsh-inbox-dot" aria-hidden="true" />
      {label}
    </span>
  )
}
