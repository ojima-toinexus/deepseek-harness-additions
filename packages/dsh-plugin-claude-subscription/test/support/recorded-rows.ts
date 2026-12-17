import { readFileSync } from "node:fs"
import type { JsonObject } from "../../src/contract"

/**
 * Rows of the fake CLI's JSONL record. A last line without its newline is still
 * being written, so it is not read yet.
 * @param path - record file the fake CLI appends to.
 * @returns one parsed row per complete line.
 */
export function recordedRows(path: string): JsonObject[] {
  let text: string
  try {
    text = readFileSync(path, "utf8")
  } catch {
    return []
  }
  const end = text.lastIndexOf("\n")
  if (end < 0) return []
  return text
    .slice(0, end)
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as JsonObject)
}
