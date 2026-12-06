import type { ContentBlock, Message } from "@deepseek-ai/dsh-llm"
import type { SessionSeq } from "@deepseek-ai/dsh-session"

export interface CliffNode {
  seq: SessionSeq
  tokens: number
  message: Message
  previousCliff: boolean
}

export function cliffThreshold(contextWindow?: number): number {
  return Math.min(200_000, Math.floor((contextWindow ?? 400_000) / 2))
}

/** Summarize an old step mechanically. Keep text and reasoning verbatim. */
function excerpt(node: CliffNode): string[] {
  if (node.previousCliff) return []
  const { role, content, source } = node.message
  if (role === "tool") {
    const text = content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n")
    return text.length > 0 && text.length <= 500 ? [`Tool result: ${text}`] : []
  }
  const lines: string[] = []
  for (const block of content) {
    if (block.type === "text" && block.text) {
      const label = role === "user" && source.kind !== "user" ? "Context" : role
      lines.push(`${label}: ${block.text}`)
    } else if (block.type === "reasoning" && block.text) {
      lines.push(`Reasoning: ${block.text}`)
    } else if (block.type === "tool-call") {
      const args = block.arguments
      lines.push(`[${block.name}] ${args.length > 150 ? `${args.slice(0, 150)}…` : args}`)
    }
  }
  return lines
}

/** Keep the initial task and the newest three assistant steps with their observations. */
export function planCliff(
  nodes: readonly CliffNode[],
  price: (summary: ContentBlock[]) => number,
  balancedBefore: (seq: SessionSeq) => boolean,
  balancedAfter: (seq: SessionSeq) => boolean,
) {
  const head = nodes.findIndex((node) => node.message.role === "assistant" || node.previousCliff)
  if (head < 0) return
  let tail = nodes.length
  let recent = 0
  while (tail > head) {
    tail--
    if (nodes[tail].message.role === "assistant" && ++recent === 3) break
  }
  if (tail <= head || recent < 3) return

  // A system update, tool-schema update, or another compactor's checkpoint must
  // retain its role and position. Choose the most useful contiguous span.
  let best:
    | { start: SessionSeq; end: SessionSeq; summary: ContentBlock[]; saving: number }
    | undefined
  let begin = head
  for (let i = head; i <= tail; i++) {
    if (i < tail) {
      const { message, previousCliff } = nodes[i]
      if (
        message.role !== "system" &&
        message.role !== "developer" &&
        (message.source.kind !== "compact-checkpoint" || previousCliff)
      )
        continue
    }
    // A protected message can occur between a tool call and its result.
    // Leave that entire pair outside the selected span.
    let end = i
    while (begin < end && !balancedBefore(nodes[begin].seq)) begin++
    while (begin < end && !balancedAfter(nodes[end - 1].seq)) end--
    const span = nodes.slice(begin, end)
    begin = i + 1
    if (span.length < 2 || !span.some((node) => node.message.role === "assistant")) continue
    const summary: ContentBlock[] = [
      {
        type: "text",
        text: [
          "Cliff Auto Compaction — earlier steps (long tool results omitted).",
          ...span.flatMap(excerpt),
        ].join("\n\n"),
      },
    ]
    const saving = span.reduce((sum, node) => sum + node.tokens, 0) - price(summary)
    if (saving > (best?.saving ?? 0)) {
      best = { start: span[0].seq, end: span[span.length - 1].seq, summary, saving }
    }
  }
  return best
}
