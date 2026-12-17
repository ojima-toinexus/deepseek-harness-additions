import type { ContentBlock, UserMessage } from "@deepseek-ai/dsh-llm"
import type {
  EditedBlock,
  EditedItem,
  ItemCounts,
  SurfaceNode,
  TranscriptDocument,
  TranscriptItem,
  TranscriptParseResult,
  WrittenBlock,
} from "./types"

const DOCUMENT_SHAPE = 'expected {"items": [ {...}, ... ]}'
const ROLES = ["user", "assistant", "tool", "developer"] as const
const FIELDS: Readonly<Record<(typeof ROLES)[number], readonly string[]>> = {
  user: ["id", "role", "content", "from"],
  assistant: ["id", "role", "content"],
  developer: ["id", "role", "content"],
  tool: ["id", "role", "toolCallId", "content"],
}

class TranscriptFormatError extends Error {}

export function writtenBlock(block: ContentBlock): WrittenBlock {
  switch (block.type) {
    case "text":
      return { type: "text", text: block.text }
    case "reasoning":
      return { type: "reasoning", text: block.text }
    case "image":
      return { type: "image", ref: String(block.attachment.attachmentId) }
    case "file":
      return { type: "file", ref: String(block.attachment.attachmentId) }
    case "tool-call":
      return {
        type: "tool-call",
        id: String(block.id),
        name: block.name,
        arguments: block.arguments,
      }
    case "tool-addition":
      return { type: "tool-addition", toolName: block.toolName }
    case "tool-removal":
      return { type: "tool-removal", toolName: block.toolName }
    default: {
      const unknown: { type: string } = block
      throw new Error(`transcript.json cannot hold a ${unknown.type} block`)
    }
  }
}

export function writtenItem(node: SurfaceNode): TranscriptItem | null {
  const id = node.seq
  switch (node.kind) {
    case "system":
      return null
    case "user":
      return writtenUserItem(id, node.message)
    case "tool":
      return {
        id,
        role: "tool",
        toolCallId: String(node.message.toolCallId),
        content: node.message.content.map(writtenBlock),
      }
    case "assistant":
    case "developer":
      return { id, role: node.kind, content: node.message.content.map(writtenBlock) }
  }
}

function writtenUserItem(id: number, message: UserMessage): TranscriptItem {
  const from = message.source.kind
  return {
    id,
    role: "user",
    ...(from === "user" ? {} : { from }),
    content: message.content.map(writtenBlock),
  }
}

export function transcriptDocument(nodes: readonly SurfaceNode[]): TranscriptDocument {
  return {
    items: nodes.flatMap((node) => {
      const item = writtenItem(node)
      return item === null ? [] : [item]
    }),
  }
}

export function renderTranscript(nodes: readonly SurfaceNode[]): string {
  return `${JSON.stringify(transcriptDocument(nodes), null, 1)}\n`
}

export function parseTranscript(text: string): TranscriptParseResult {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (error) {
    return { ok: false, reason: `not valid JSON: ${(error as Error).message}` }
  }
  const items = documentItems(data)
  if (items === null) return { ok: false, reason: DOCUMENT_SHAPE }
  const problems: string[] = []
  const parsed: EditedItem[] = []
  items.forEach((item, index) => {
    try {
      parsed.push(parseItem(item, index + 1))
    } catch (error) {
      if (!(error instanceof TranscriptFormatError)) throw error
      problems.push(error.message)
    }
  })
  return problems.length > 0
    ? { ok: false, reason: problems.join("; ") }
    : { ok: true, items: parsed }
}

export function editLoadedNote(counts: ItemCounts, tail: number): string {
  const kept = tail === 0 ? "" : `; the ${tail} items of the current turn were appended after them`
  return `[harness] loaded your edited transcript.json (${counts.before} -> ${counts.after} items${kept}).`
}

export function editRejectedNote(reason: string): string {
  return `[harness] transcript.json was edited but could not be loaded (${reason}); the previous transcript is used.`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function documentItems(data: unknown): Record<string, unknown>[] | null {
  const list = isRecord(data) && hasOnlyKeys(data, ["items"]) ? data.items : data
  if (!Array.isArray(list) || !list.every(isRecord)) return null
  return list
}

function hasOnlyKeys(record: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(record).every((key) => keys.includes(key))
}

function hasExactKeys(record: Record<string, unknown>, keys: readonly string[]): boolean {
  return hasOnlyKeys(record, keys) && keys.every((key) => Object.hasOwn(record, key))
}

function stringFields(record: Record<string, unknown>, keys: readonly string[]): boolean {
  return (
    hasExactKeys(record, ["type", ...keys]) && keys.every((key) => typeof record[key] === "string")
  )
}

function parseItem(item: Record<string, unknown>, position: number): EditedItem {
  const where = `item ${position}`
  const id = item.id === undefined ? null : idOf(item.id)
  if (id === undefined) {
    throw new TranscriptFormatError(`${where}: id must be a whole number`)
  }
  const role = ROLES.find((known) => known === item.role)
  if (role === undefined) {
    throw new TranscriptFormatError(`${where}: role must be user, assistant, tool or developer`)
  }
  const unknown = Object.keys(item).find((key) => !FIELDS[role].includes(key))
  if (unknown !== undefined) throw new TranscriptFormatError(`${where}: unknown field "${unknown}"`)
  if (role === "tool" && typeof item.toolCallId !== "string") {
    throw new TranscriptFormatError(`${where}: a tool item needs a toolCallId string`)
  }
  if (role === "user" && item.from !== undefined && typeof item.from !== "string") {
    throw new TranscriptFormatError(`${where}: "from" must be a string`)
  }
  if (!Array.isArray(item.content)) {
    throw new TranscriptFormatError(`${where}: content must be a list of blocks`)
  }
  const content = item.content.map((block, index) =>
    parseBlock(block, `${where}, block ${index + 1}`),
  )
  if (role === "tool") return { id, role, toolCallId: item.toolCallId as string, content }
  if (role === "user") {
    return item.from === undefined
      ? { id, role, content }
      : { id, role, from: item.from as string, content }
  }
  return { id, role, content }
}

function idOf(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return value
  if (typeof value === "string" && /^\d+$/.test(value)) return Number(value)
  return undefined
}

function parseBlock(block: unknown, where: string): EditedBlock {
  if (!isRecord(block) || typeof block.type !== "string") {
    throw new TranscriptFormatError(`${where}: a block must be an object with a type`)
  }
  switch (block.type) {
    case "text":
    case "reasoning":
      if (!stringFields(block, ["text"])) {
        throw new TranscriptFormatError(
          `${where}: a ${block.type} block is {"type": "${block.type}", "text": "..."}`,
        )
      }
      return { type: block.type, text: block.text as string }
    case "image":
      if (stringFields(block, ["ref"])) return { type: "image", ref: block.ref as string }
      if (stringFields(block, ["path"])) return { type: "image", path: block.path as string }
      throw new TranscriptFormatError(
        `${where}: an image block is {"type": "image", "path": "/absolute/file.png"} or keeps its "ref"`,
      )
    case "file":
      if (!stringFields(block, ["ref"])) {
        throw new TranscriptFormatError(`${where}: a file block keeps its "ref"`)
      }
      return { type: "file", ref: block.ref as string }
    case "tool-call":
      if (!stringFields(block, ["id", "name", "arguments"])) {
        throw new TranscriptFormatError(
          `${where}: a tool-call block needs id, name and arguments strings`,
        )
      }
      return {
        type: "tool-call",
        id: block.id as string,
        name: block.name as string,
        arguments: block.arguments as string,
      }
    case "tool-addition":
    case "tool-removal":
      if (!stringFields(block, ["toolName"])) {
        throw new TranscriptFormatError(`${where}: a ${block.type} block needs a toolName string`)
      }
      return { type: block.type, toolName: block.toolName as string }
    default:
      throw new TranscriptFormatError(`${where}: unknown block type "${block.type}"`)
  }
}
