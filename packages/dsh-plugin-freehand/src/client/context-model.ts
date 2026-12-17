import type { ContextItem, ContextView } from "../core/context-view"

export type ItemKind = "system" | "user" | "note" | "assistant" | "commands" | "output"

export type TokenGroup = "system" | "messages" | "tools"

export interface GroupShare {
  readonly group: TokenGroup
  readonly tokens: number
}

const GROUP_ORDER: readonly TokenGroup[] = ["system", "messages", "tools"]

const GROUP_OF: Readonly<Record<ItemKind, TokenGroup>> = {
  system: "system",
  user: "messages",
  note: "messages",
  assistant: "messages",
  commands: "tools",
  output: "tools",
}

export function itemKind(item: ContextItem): ItemKind {
  switch (item.role) {
    case "system":
      return "system"
    case "developer":
      return "note"
    case "user":
      return item.source === "user" ? "user" : "note"
    case "assistant":
      return item.toolCalls > 0 ? "commands" : "assistant"
    case "tool":
      return "output"
  }
}

export function groupOf(kind: ItemKind): TokenGroup {
  return GROUP_OF[kind]
}

export function groupShares(view: Pick<ContextView, "items" | "totalTokens">): GroupShare[] {
  const sums = new Map<TokenGroup, number>()
  for (const item of view.items) {
    const group = groupOf(itemKind(item))
    sums.set(group, (sums.get(group) ?? 0) + item.tokens)
  }
  return GROUP_ORDER.flatMap((group) => {
    const tokens = sums.get(group) ?? 0
    return tokens === 0 ? [] : [{ group, tokens }]
  })
}

export function formatTokens(value: number): string {
  if (value < 1_000) return String(value)
  const thousands = scaled(value / 1_000)
  if (Number(thousands) < 1_000) return `${thousands}K`
  return `${scaled(value / 1_000_000)}M`
}

export function sharePercent(tokens: number, total: number): string {
  if (total === 0 || tokens === 0) return "0%"
  const percent = Math.round((tokens / total) * 100)
  return percent === 0 ? "<1%" : `${percent}%`
}

function scaled(value: number): string {
  return value >= 10 ? String(Math.round(value)) : String(Math.round(value * 10) / 10)
}
