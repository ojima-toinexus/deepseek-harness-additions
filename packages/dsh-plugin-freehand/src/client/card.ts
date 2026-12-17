import { commandOutputOf, readBashMeta } from "../core/bash-meta"
import type { BashStatus } from "../core/types"
import type { FreehandBashCard, ToolResultBlock, Translate } from "./types"

const ESC = String.fromCharCode(27)
const BEL = String.fromCharCode(7)
const OSC_SEQUENCE = new RegExp(`${ESC}\\][^${BEL}${ESC}]*(?:${BEL}|${ESC}\\\\)`, "g")
const CSI_SEQUENCE = new RegExp(`${ESC}\\[[0-?]*[ -/]*[@-~]`, "g")
const OTHER_ESCAPE = new RegExp(`${ESC}[@-_]`, "g")
const TAB = 9
const SPACE = 32
const DELETE = 127

export function freehandCardOf(block: ToolResultBlock): FreehandBashCard | null {
  if (block.isError || block.call === null || block.call.name !== "bash") return null
  const meta = readBashMeta(block.meta)
  const text = singleText(block)
  if (meta === null || text === null) return null
  const args = parseArguments(block.call.argsRaw)
  if (args === null || typeof args.command !== "string") return null
  const description = typeof args.description === "string" ? args.description.trim() : ""
  const output = commandOutputOf(text, meta)
  return {
    command: args.command,
    description: description === "" ? null : description,
    status: meta.status,
    ...(output === null ? { output: text, notes: [] } : { output, notes: meta.notes }),
  }
}

export function failureLabel(status: BashStatus, t: Translate): string | null {
  switch (status.kind) {
    case "exited":
      return status.exitCode === 0 ? null : t("status.exitCode", { code: status.exitCode })
    case "timed-out":
      return t("status.timedOut", { seconds: status.timeoutSeconds })
    case "not-run":
      return t("status.notRun")
  }
}

export function outputLines(output: string): string[] {
  const lines = output
    .replace(OSC_SEQUENCE, "")
    .replace(CSI_SEQUENCE, "")
    .replace(OTHER_ESCAPE, "")
    .split("\n")
    .map(visibleText)
  return lines.length > 1 && lines[lines.length - 1] === "" ? lines.slice(0, -1) : lines
}

export function numbered(texts: readonly string[]): { id: number; text: string }[] {
  return texts.map((text, id) => ({ id, text }))
}

export function promptLabel(cwd: string): string {
  const segment = cwd
    .replace(/[/\\]+$/, "")
    .split(/[/\\]/)
    .pop()
  return segment === undefined || segment === "" ? cwd : segment
}

function visibleText(line: string): string {
  const drawn = line.replace(/\r+$/, "").split("\r").pop() ?? ""
  return Array.from(drawn)
    .filter((character) => {
      const code = character.charCodeAt(0)
      return code === TAB || (code >= SPACE && code !== DELETE)
    })
    .join("")
}

function singleText(block: ToolResultBlock): string | null {
  const [only] = block.content
  if (block.content.length !== 1 || only?.type !== "text" || typeof only.text !== "string") {
    return null
  }
  return only.text
}

function parseArguments(raw: string): Record<string, unknown> | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}
