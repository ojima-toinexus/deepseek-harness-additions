import { outcomeMarker } from "./bash-output"
import { BASH_META_KIND, BASH_META_VERSION, type BashMeta, type BashStatus } from "./types"

export function bashMetaOf(status: BashStatus, notes: string[]): BashMeta {
  return { kind: BASH_META_KIND, version: BASH_META_VERSION, status, notes }
}

export function bashText(output: string, status: BashStatus, notes: readonly string[]): string {
  return [...(output === "" ? [] : [output]), ...tailOf(status, notes)].join("\n")
}

export function commandOutputOf(text: string, meta: BashMeta): string | null {
  const tail = tailOf(meta.status, meta.notes).join("\n")
  if (text === tail) return ""
  const separated = `\n${tail}`
  return text.endsWith(separated) ? text.slice(0, text.length - separated.length) : null
}

export function readBashMeta(value: unknown): BashMeta | null {
  if (!isRecord(value)) return null
  if (value.kind !== BASH_META_KIND || value.version !== BASH_META_VERSION) return null
  const status = readStatus(value.status)
  const notes = value.notes
  if (status === null || !Array.isArray(notes)) return null
  if (!notes.every((note): note is string => typeof note === "string")) return null
  return bashMetaOf(status, [...notes])
}

function tailOf(status: BashStatus, notes: readonly string[]): string[] {
  return status.kind === "not-run" ? [...notes] : [outcomeMarker(status), ...notes]
}

function readStatus(value: unknown): BashStatus | null {
  if (!isRecord(value)) return null
  switch (value.kind) {
    case "exited": {
      const { exitCode, durationMs, cwd } = value
      if (!Number.isInteger(exitCode) || typeof cwd !== "string") return null
      if (typeof durationMs !== "number" || !Number.isFinite(durationMs) || durationMs < 0) {
        return null
      }
      return { kind: "exited", exitCode: exitCode as number, durationMs, cwd }
    }
    case "timed-out": {
      const { timeoutSeconds, cwd } = value
      if (!Number.isInteger(timeoutSeconds) || (timeoutSeconds as number) < 1) return null
      if (typeof cwd !== "string") return null
      return { kind: "timed-out", timeoutSeconds: timeoutSeconds as number, cwd }
    }
    case "not-run":
      return { kind: "not-run" }
    default:
      return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
