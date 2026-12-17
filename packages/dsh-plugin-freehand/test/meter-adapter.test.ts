import type { SessionEvent } from "@deepseek-ai/dsh-session"
import { describe, expect, it } from "vitest"
import { statusLine, USAGE_KEY, usageProjection } from "../src/agent/meter"
import { emptyUsage } from "../src/core/usage"
import { event } from "./session-support"

function assistantEvent(seq: number, usage?: object): SessionEvent {
  return event(seq, "assistant/message", {
    turn: 1,
    step: 1,
    message: {
      id: `m${seq}`,
      role: "assistant",
      content: [],
      source: { kind: "model", provider: "deepseek", model: "deepseek-chat" },
    },
    stream: [],
    ...(usage === undefined ? {} : { usage }),
  })
}

function fold(events: SessionEvent[]) {
  return events.reduce(
    (state, item) => usageProjection.apply(state, item),
    usageProjection.init({} as never, 0 as never),
  )
}

describe("usage projection", () => {
  it("is a host-only unit with its own key", () => {
    expect(usageProjection.key).toBe(USAGE_KEY)
    expect("wire" in usageProjection).toBe(false)
    expect(usageProjection.init({} as never, 0 as never)).toEqual(emptyUsage())
  })

  it("folds the first turn start and every model call", () => {
    const state = fold([
      event(0, "turn/start", { turn: 1 }),
      assistantEvent(1, { inputTokens: 10, outputTokens: 2, cacheReadTokens: 5 }),
      event(2, "turn/start", { turn: 2 }),
      assistantEvent(3),
    ])
    expect(state).toEqual({
      modelCalls: 2,
      lastContextTokens: 15,
      lastRoute: { provider: "deepseek", model: "deepseek-chat" },
      startedAt: 1000,
      byRoute: {
        "deepseek/deepseek-chat": {
          provider: "deepseek",
          model: "deepseek-chat",
          bands: {
            "0": { inputTokens: 10, cacheReadTokens: 5, cacheWriteTokens: 0, outputTokens: 2 },
          },
        },
      },
    })
  })

  it("returns the same state for other events", () => {
    const state = emptyUsage()
    expect(usageProjection.apply(state, event(5, "step/start", { turn: 1, step: 1 }))).toBe(state)
  })

  it("accepts its own state through the state schema", () => {
    const state = fold([
      event(0, "turn/start", { turn: 1 }),
      assistantEvent(1, { inputTokens: 1, outputTokens: 1 }),
    ])
    expect(usageProjection.stateSchema.parse(state)).toEqual(state)
    expect(() => usageProjection.stateSchema.parse({ modelCalls: "x" })).toThrow()
  })
})

describe("status line", () => {
  it("reads the state, the window of the last model and the elapsed time", async () => {
    const state = fold([
      event(0, "turn/start", { turn: 1 }),
      assistantEvent(1, { inputTokens: 1000, outputTokens: 20, cacheReadTokens: 3000 }),
    ])
    const line = statusLine({
      usage: () => state,
      prices: {
        "deepseek/deepseek-chat": { input: 1, cacheRead: 0.1, cacheWrite: 1, output: 2 },
      },
      contextWindow: () => 128000,
      now: () => 1000 + 90_000,
    })
    expect(line).toBe(
      "[harness] turn 1 | context 4,000 / 128,000 tokens | total in 4,000 (cached 3,000) out 20 | $0.00 | 1.5 min elapsed",
    )
  })

  it("leaves out the window before any model call", async () => {
    const line = statusLine({
      usage: () => emptyUsage(),
      prices: {},
      contextWindow: () => {
        throw new Error("no call")
      },
      now: () => 5,
    })
    expect(line).toBe(
      "[harness] turn 0 | context 0 tokens | total in 0 (cached 0) out 0 | $0.00 | 0.0 min elapsed",
    )
  })
})
