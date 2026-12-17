import { describe, expect, it } from "vitest"
import {
  BUILT_IN_PRICES,
  bandPrice,
  baseModel,
  CONTEXT_BANDS,
  contextBand,
  LONG_CONTEXT_ABOVE,
  priceRule,
} from "../src/core/prices"

describe("built-in prices", () => {
  it("holds Freehand's table", () => {
    expect(Object.keys(BUILT_IN_PRICES)).toHaveLength(52)
    expect(BUILT_IN_PRICES["deepseek-chat"]).toEqual({
      normal: { input: 0.28, cacheRead: 0.028, cacheWrite: 0.28, output: 0.42 },
    })
    expect(BUILT_IN_PRICES["claude-opus-5-5"]).toEqual({
      normal: { input: 4, cacheRead: 0.2, cacheWrite: 5, output: 20 },
    })
    expect(BUILT_IN_PRICES["claude-haiku-5-5"]).toEqual({
      normal: { input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5 },
      long: { input: 0.5, cacheRead: 0.05, cacheWrite: 0.625, output: 2.5 },
      longAbove: 100_000,
    })
    expect(LONG_CONTEXT_ABOVE).toBe(272_000)
  })
})

describe("base model", () => {
  it.each([
    ["deepseek-chat", "deepseek-chat"],
    ["deepseek/deepseek-reasoner", "deepseek-reasoner"],
    ["gw-gpt-6-astra", "gpt-6-astra"],
    ["my-gateway-claude-opus-5-5", "claude-opus-5-5"],
    ["gw/gpt-6-astra@team-a", "gpt-6-astra"],
    ["DeepSeek-V4-Pro:latest", "deepseek-v4-pro"],
    ["claude-opus-5-5[1m]", "claude-opus-5-5[1m]"],
    ["Some-Model", "Some-Model"],
  ])("finds %s as %s", (model, base) => {
    expect(baseModel(model)).toBe(base)
  })
})

describe("price rule", () => {
  it("lets a configured provider/model price win over the table", () => {
    const configured = { input: 1, cacheRead: 1, cacheWrite: 1, output: 1 }
    expect(
      priceRule(
        { provider: "deepseek", model: "deepseek-chat" },
        { "deepseek/deepseek-chat": configured },
      ),
    ).toEqual({ normal: configured, long: null, longAbove: LONG_CONTEXT_ABOVE })
  })

  it("finds a built-in price through a gateway name", () => {
    expect(priceRule({ provider: "orca", model: "deepseek/deepseek-v4.1-flash" }, {})).toEqual({
      normal: { input: 0.15, cacheRead: 0.003, cacheWrite: 0.15, output: 0.6 },
      long: null,
      longAbove: LONG_CONTEXT_ABOVE,
    })
  })

  it("has no price for an unknown model", () => {
    expect(priceRule({ provider: "x", model: "mystery" }, {})).toBeNull()
  })

  it("uses the long price only for calls above the model's limit", () => {
    const rule = priceRule({ provider: "a", model: "gemini-2.5-pro" }, {})
    if (rule === null) throw new Error("expected a price")
    expect(bandPrice(rule, contextBand(200_000))).toEqual(rule.normal)
    expect(bandPrice(rule, contextBand(200_001))).toEqual(rule.long)
  })
})

describe("context bands", () => {
  it("has one band for each limit in the table", () => {
    expect(CONTEXT_BANDS).toEqual([0, 100_000, 200_000, 272_000, 512_000])
  })

  it("puts a call in the highest band its context is above", () => {
    expect(contextBand(0)).toBe(0)
    expect(contextBand(100_000)).toBe(0)
    expect(contextBand(100_001)).toBe(100_000)
    expect(contextBand(600_000)).toBe(512_000)
  })
})
