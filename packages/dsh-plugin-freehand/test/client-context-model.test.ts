import { describe, expect, it } from "vitest"
import {
  formatTokens,
  groupOf,
  groupShares,
  itemKind,
  sharePercent,
} from "../src/client/context-model"
import type { ContextItem } from "../src/core/context-view"

function item(overrides: Partial<ContextItem>): ContextItem {
  return {
    id: 1,
    role: "user",
    source: "user",
    toolCalls: 0,
    preview: "",
    images: 0,
    tokens: 0,
    edited: false,
    ...overrides,
  }
}

describe("item kind", () => {
  it.each([
    [item({ role: "system", source: "system-prompt" }), "system"],
    [item({ role: "user", source: "user" }), "user"],
    [item({ role: "user", source: "freehand-context" }), "note"],
    [item({ role: "user", source: "freehand-progress" }), "note"],
    [item({ role: "user", source: "freehand-note" }), "note"],
    [item({ role: "user", source: "freehand-revert" }), "note"],
    [item({ role: "developer", source: "user" }), "note"],
    [item({ role: "assistant", source: "a/b" }), "assistant"],
    [item({ role: "assistant", source: "a/b", toolCalls: 2 }), "commands"],
    [item({ role: "tool", source: "bash" }), "output"],
  ])("names %j as %s", (value, kind) => {
    expect(itemKind(value)).toBe(kind)
  })

  it("puts each kind in one of the context meter's groups", () => {
    expect(
      (["system", "user", "note", "assistant", "commands", "output"] as const).map(groupOf),
    ).toEqual(["system", "messages", "messages", "messages", "tools", "tools"])
  })
})

describe("group shares", () => {
  it("sums the tokens of each group in the meter's order", () => {
    const items = [
      item({ role: "tool", source: "bash", tokens: 50 }),
      item({ role: "system", source: "system-prompt", tokens: 30 }),
      item({ role: "user", tokens: 20 }),
    ]
    expect(groupShares({ items, totalTokens: 100 })).toEqual([
      { group: "system", tokens: 30 },
      { group: "messages", tokens: 20 },
      { group: "tools", tokens: 50 },
    ])
  })

  it("leaves out empty groups", () => {
    expect(groupShares({ items: [item({ tokens: 5 })], totalTokens: 5 })).toEqual([
      { group: "messages", tokens: 5 },
    ])
  })
})

describe("numbers", () => {
  it.each([
    [0, "0"],
    [980, "980"],
    [1234, "1.2K"],
    [12_345, "12K"],
    [999_999, "1M"],
    [1_500_000, "1.5M"],
  ])("writes %i tokens as %s", (value, text) => {
    expect(formatTokens(value)).toBe(text)
  })

  it.each([
    [0, 0, "0%"],
    [1, 1000, "<1%"],
    [5, 1000, "1%"],
    [333, 1000, "33%"],
    [1000, 1000, "100%"],
  ])("writes %i of %i as %s", (tokens, total, text) => {
    expect(sharePercent(tokens, total)).toBe(text)
  })
})
