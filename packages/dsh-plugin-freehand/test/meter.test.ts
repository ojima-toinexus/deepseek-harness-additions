import type { TokenUsage } from "@deepseek-ai/dsh-llm"
import { describe, expect, it } from "vitest"
import {
  callCostUsd,
  formatStatusLine,
  groupDigits,
  meterTotals,
  statusLineInput,
} from "../src/core/meter"
import { priceKey } from "../src/core/prices"
import type { PriceTable, UsageEvent } from "../src/core/types"
import { emptyUsage, foldUsage } from "../src/core/usage"

const prices: PriceTable = {
  "deepseek/deepseek-chat": { input: 0.28, cacheRead: 0.028, cacheWrite: 0.28, output: 0.42 },
}

function call(usage: TokenUsage, model = "deepseek-chat"): UsageEvent {
  return { kind: "model-call", route: { provider: "deepseek", model }, usage }
}

describe("digit groups", () => {
  it("groups digits by three like Python's comma format", () => {
    expect(groupDigits(0)).toBe("0")
    expect(groupDigits(999)).toBe("999")
    expect(groupDigits(1000)).toBe("1,000")
    expect(groupDigits(1234567)).toBe("1,234,567")
  })
})

describe("cost", () => {
  it("keys a price by provider and model", () => {
    expect(priceKey("deepseek", "deepseek-chat")).toBe("deepseek/deepseek-chat")
  })

  it("prices each kind of token per million", () => {
    const cost = callCostUsd(
      {
        inputTokens: 1_000_000,
        cacheReadTokens: 2_000_000,
        cacheWriteTokens: 0,
        outputTokens: 500_000,
      },
      { input: 1, cacheRead: 0.1, cacheWrite: 1.25, output: 4 },
    )
    expect(cost).toBeCloseTo(1 + 0.2 + 2, 10)
  })

  it("counts missing cache fields as zero", () => {
    expect(
      callCostUsd(
        { inputTokens: 10, outputTokens: 0 },
        { input: 1e6, cacheRead: 0, cacheWrite: 0, output: 0 },
      ),
    ).toBe(10)
  })
})

describe("usage state", () => {
  it("starts with no calls and no start time", () => {
    expect(emptyUsage()).toEqual({
      modelCalls: 0,
      lastContextTokens: 0,
      lastRoute: null,
      startedAt: null,
      byRoute: {},
    })
  })

  it("keeps the time of the first turn only", () => {
    let state = foldUsage(emptyUsage(), { kind: "turn-start", time: 1000 })
    state = foldUsage(state, { kind: "turn-start", time: 5000 })
    expect(state.startedAt).toBe(1000)
  })

  it("adds up the calls per route and keeps the input size of the latest one", () => {
    let state = emptyUsage()
    state = foldUsage(state, call({ inputTokens: 100, outputTokens: 10, cacheReadTokens: 50 }))
    state = foldUsage(
      state,
      call({ inputTokens: 20, outputTokens: 5, cacheReadTokens: 150, cacheWriteTokens: 30 }),
    )
    expect(state).toEqual({
      modelCalls: 2,
      lastContextTokens: 200,
      lastRoute: { provider: "deepseek", model: "deepseek-chat" },
      startedAt: null,
      byRoute: {
        "deepseek/deepseek-chat": {
          provider: "deepseek",
          model: "deepseek-chat",
          bands: {
            "0": { inputTokens: 120, cacheReadTokens: 200, cacheWriteTokens: 30, outputTokens: 15 },
          },
        },
      },
    })
  })

  it("counts a call without usage and keeps the last context size", () => {
    let state = foldUsage(emptyUsage(), call({ inputTokens: 70, outputTokens: 1 }))
    state = foldUsage(state, {
      kind: "model-call",
      route: { provider: "other", model: "m" },
      usage: null,
    })
    expect(state.modelCalls).toBe(2)
    expect(state.lastContextTokens).toBe(70)
    expect(state.lastRoute).toEqual({ provider: "other", model: "m" })
    expect(Object.keys(state.byRoute)).toEqual(["deepseek/deepseek-chat"])
  })
})

describe("usage totals", () => {
  it("sums every route and prices it", () => {
    let state = foldUsage(
      emptyUsage(),
      call({ inputTokens: 100, outputTokens: 10, cacheReadTokens: 50 }),
    )
    state = foldUsage(
      state,
      call({ inputTokens: 20, outputTokens: 5, cacheReadTokens: 150, cacheWriteTokens: 30 }),
    )
    const totals = meterTotals(state, prices)
    expect(totals).toMatchObject({
      modelCalls: 2,
      inputTokens: 120,
      cacheReadTokens: 200,
      cacheWriteTokens: 30,
      outputTokens: 15,
      lastContextTokens: 200,
    })
    expect(totals.costUsd).toBeCloseTo((120 * 0.28 + 200 * 0.028 + 30 * 0.28 + 15 * 0.42) / 1e6, 12)
  })

  it("has a known cost of zero before any call", () => {
    expect(meterTotals(emptyUsage(), prices).costUsd).toBe(0)
  })

  it("has no cost once a route has no price", () => {
    let state = foldUsage(emptyUsage(), call({ inputTokens: 1, outputTokens: 1 }, "mystery"))
    state = foldUsage(state, call({ inputTokens: 1, outputTokens: 1 }))
    const totals = meterTotals(state, prices)
    expect(totals.costUsd).toBeNull()
    expect(totals.modelCalls).toBe(2)
  })
})

describe("built-in prices in the totals", () => {
  it("prices a model from the built-in table when the config has no price", () => {
    const state = foldUsage(
      emptyUsage(),
      call({ inputTokens: 1_000_000, outputTokens: 0 }, "deepseek-v4-pro"),
    )
    expect(meterTotals(state, {}).costUsd).toBeCloseTo(0.66, 10)
  })

  it("prices a call above the long context limit at the long price", () => {
    let state = foldUsage(
      emptyUsage(),
      call({ inputTokens: 200_000, outputTokens: 0 }, "gemini-2.5-pro"),
    )
    state = foldUsage(state, call({ inputTokens: 300_000, outputTokens: 0 }, "gemini-2.5-pro"))
    expect(meterTotals(state, {}).costUsd).toBeCloseTo(0.2 * 1.25 + 0.3 * 2.5, 10)
  })
})

describe("status line", () => {
  it("matches Freehand's status line", () => {
    expect(
      formatStatusLine({
        turn: 3,
        contextTokens: 12345,
        contextWindow: 1_000_000,
        totalInputTokens: 30000,
        cachedTokens: 20000,
        outputTokens: 1234,
        costUsd: 0.054,
        elapsedMs: 150_000,
      }),
    ).toBe(
      "[harness] turn 3 | context 12,345 / 1,000,000 tokens | total in 30,000 (cached 20,000) out 1,234 | $0.05 | 2.5 min elapsed",
    )
  })

  it("leaves out an unknown window and an unknown cost", () => {
    expect(
      formatStatusLine({
        turn: 1,
        contextTokens: 900,
        contextWindow: null,
        totalInputTokens: 900,
        cachedTokens: 0,
        outputTokens: 12,
        costUsd: null,
        elapsedMs: 3_000,
      }),
    ).toBe(
      "[harness] turn 1 | context 900 tokens | total in 900 (cached 0) out 12 | 0.1 min elapsed",
    )
  })

  it("reads the line from the totals, counting all input as Freehand does", () => {
    const totals = meterTotals(
      foldUsage(
        emptyUsage(),
        call({ inputTokens: 20, outputTokens: 5, cacheReadTokens: 150, cacheWriteTokens: 30 }),
      ),
      prices,
    )
    expect(statusLineInput(totals, 128000, 60_000)).toEqual({
      turn: 1,
      contextTokens: 200,
      contextWindow: 128000,
      totalInputTokens: 200,
      cachedTokens: 150,
      outputTokens: 5,
      costUsd: totals.costUsd,
      elapsedMs: 60_000,
    })
  })
})
