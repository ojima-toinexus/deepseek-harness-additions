import type { ItemCounts } from "./types"

export interface LoadedEdit extends ItemCounts {
  readonly note: string
}

const LOADED_NOTE =
  /^\[harness\] loaded your edited transcript\.json \((\d+) -> (\d+) items(?:; the \d+ items of the current turn were appended after them)?\)\.$/

export function loadedEditOf(text: string): LoadedEdit | null {
  const match = LOADED_NOTE.exec(text)
  if (match === null) return null
  return { before: Number(match[1]), after: Number(match[2]), note: text }
}
