import type { BashArgumentsResult, BashOutcome, ShownOutputInput } from "./types"

export const MIN_TIMEOUT_SECONDS = 1
export const MAX_TIMEOUT_SECONDS = 86400

const RECEIVED_MAX_CHARS = 500

export function exceedsLimit(text: string, limit: number): boolean {
  return limit > 0 && Array.from(text).length > limit
}

export function joinLongOutput(
  head: string,
  tail: string,
  omittedBytes: number,
  fullPath: string,
): string {
  return `${head}\n…[${omittedBytes} bytes omitted here; full output: ${fullPath}]…\n${tail}`
}

export function truncateMiddle(text: string, limit: number, fullPath: string | null): string {
  if (!exceedsLimit(text, limit)) return text
  const characters = Array.from(text)
  const head = Math.floor(limit / 2)
  const tail = limit - head
  const removed = characters.length - head - tail
  const where = fullPath === null ? "" : `; full output: ${fullPath}`
  return `${characters.slice(0, head).join("")}\n…[${removed} chars truncated${where}]…\n${characters.slice(-tail).join("")}`
}

export function outcomeMarker(outcome: BashOutcome): string {
  switch (outcome.kind) {
    case "exited":
      return `[exit ${outcome.exitCode}, ${(outcome.durationMs / 1000).toFixed(1)}s]`
    case "timed-out":
      return `[killed after ${outcome.timeoutSeconds}s timeout]`
  }
}

export function shownOutput(input: ShownOutputInput): string {
  const shown = truncateMiddle(input.output, input.maxChars, input.fullOutputPath)
  return shown.trim() === "" ? "" : shown.replace(/\n+$/, "")
}

export function validateBashArguments(
  args: unknown,
  defaultTimeoutSeconds: number,
): BashArgumentsResult {
  if (typeof args !== "object" || args === null || Array.isArray(args)) {
    return { ok: false, error: "bash: arguments must be a JSON object; nothing was run" }
  }
  const record = args as Record<string, unknown>
  if (typeof record.command !== "string") {
    const received = JSON.stringify(record).slice(0, RECEIVED_MAX_CHARS)
    return {
      ok: false,
      error: `bash: missing or invalid argument(s) command; nothing was run. Received: ${received}`,
    }
  }
  const raw = record.timeout_s ?? defaultTimeoutSeconds
  const seconds = timeoutNumber(raw)
  if (seconds === null) {
    return { ok: false, error: "bash: timeout_s must be a number of seconds; nothing was run" }
  }
  if (!Number.isFinite(seconds)) {
    return {
      ok: false,
      error: `bash: timeout_s must be a number of seconds, got ${String(seconds)}; the command was not run`,
    }
  }
  const timeoutSeconds = Math.trunc(seconds) + 0
  if (timeoutSeconds < MIN_TIMEOUT_SECONDS || timeoutSeconds > MAX_TIMEOUT_SECONDS) {
    return {
      ok: false,
      error: `bash: timeout_s must be between ${MIN_TIMEOUT_SECONDS} and ${MAX_TIMEOUT_SECONDS} seconds, got ${timeoutSeconds}; the command was not run`,
    }
  }
  return { ok: true, arguments: { command: record.command, timeoutSeconds } }
}

function timeoutNumber(raw: unknown): number | null {
  if (typeof raw === "number") return raw
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) return Number(raw.trim())
  return null
}
