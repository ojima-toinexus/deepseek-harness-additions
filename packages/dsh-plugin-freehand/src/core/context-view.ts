import type { ContentBlock } from "@deepseek-ai/dsh-llm"
import type { NodeKind, SurfaceNode } from "./types"

export const CONTEXT_SERVICE = "freehandContext"

export const CONTEXT_SEQ_KEY = "freehandContextSeq"

export const PREVIEW_MAX_CHARS = 200

export type ContextRole = NodeKind

export interface ContextItem {
  readonly id: number
  readonly role: ContextRole
  readonly source: string
  readonly toolCalls: number
  readonly preview: string
  readonly images: number
  readonly tokens: number
  readonly edited: boolean
}

export interface ContextView {
  readonly items: readonly ContextItem[]
  readonly totalTokens: number
  readonly contextWindow: number | null
  readonly transcriptPath: string
}

export interface PricedNode {
  readonly node: SurfaceNode
  readonly tokens: number
  readonly edited: boolean
}

export interface ContextViewInput {
  readonly nodes: readonly PricedNode[]
  readonly contextWindow: number | null
  readonly transcriptPath: string
}

export function contextView(input: ContextViewInput): ContextView {
  const toolNames = new Map<string, string>()
  const items = input.nodes.map(({ node, tokens, edited }) => {
    for (const block of node.message.content) {
      if (block.type === "tool-call") toolNames.set(String(block.id), block.name)
    }
    return {
      id: node.seq,
      role: node.kind,
      source: sourceOf(node, toolNames),
      toolCalls: node.message.content.filter((block) => block.type === "tool-call").length,
      preview: previewOf(node.message.content),
      images: node.message.content.filter((block) => block.type === "image").length,
      tokens,
      edited,
    }
  })
  return {
    items,
    totalTokens: items.reduce((total, item) => total + item.tokens, 0),
    contextWindow: input.contextWindow,
    transcriptPath: input.transcriptPath,
  }
}

function sourceOf(node: SurfaceNode, toolNames: ReadonlyMap<string, string>): string {
  switch (node.kind) {
    case "assistant":
      return `${node.message.source.provider}/${node.message.source.model}`
    case "tool": {
      const callId = String(node.message.toolCallId)
      const name = toolNames.get(callId)
      if (name === undefined) {
        throw new Error(
          `freehand: tool result ${node.seq} answers call ${callId}, which is not in the context`,
        )
      }
      return name
    }
    default:
      return node.message.source.kind
  }
}

function previewOf(content: readonly ContentBlock[]): string {
  const parts = content.flatMap(partOf)
  const reasoning = content.flatMap((block) => (block.type === "reasoning" ? [block.text] : []))
  const line = (parts.length === 0 ? reasoning : parts).join(" ").replace(/\s+/g, " ").trim()
  return line.length <= PREVIEW_MAX_CHARS ? line : `${line.slice(0, PREVIEW_MAX_CHARS - 1)}…`
}

function partOf(block: ContentBlock): string[] {
  switch (block.type) {
    case "text":
      return [block.text]
    case "tool-call": {
      const command = bashCommandOf(block.name, block.arguments)
      return [command === null ? `${block.name} ${block.arguments}` : `$ ${command}`]
    }
    default:
      return []
  }
}

function bashCommandOf(name: string, raw: string): string | null {
  if (name !== "bash") return null
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof value !== "object" || value === null) return null
  const command = (value as Record<string, unknown>).command
  return typeof command === "string" ? command : null
}
