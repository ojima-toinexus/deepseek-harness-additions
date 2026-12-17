import type { ComponentType } from "react"
import type { SlotEntry, ToolViewProps } from "./types"

export const BASH_KEY = "bash"

export function standardBashView(
  entries: readonly SlotEntry[],
  own: unknown,
): ComponentType<ToolViewProps> | undefined {
  const entry = entries.find(
    (candidate) => candidate.options.key === BASH_KEY && candidate.component !== own,
  )
  return entry?.component as ComponentType<ToolViewProps> | undefined
}
