import type { TokenUsage } from "@deepseek-ai/dsh-llm"
import { contextBand, priceKey } from "./prices"
import type { RouteTokens, RouteUsage, UsageEvent, UsageState } from "./types"

export function emptyUsage(): UsageState {
  return { modelCalls: 0, lastContextTokens: 0, lastRoute: null, startedAt: null, byRoute: {} }
}

export function foldUsage(state: UsageState, event: UsageEvent): UsageState {
  switch (event.kind) {
    case "turn-start":
      return state.startedAt === null ? { ...state, startedAt: event.time } : state
    case "model-call": {
      const route = { provider: event.route.provider, model: event.route.model }
      if (event.usage === null) {
        return { ...state, modelCalls: state.modelCalls + 1, lastRoute: route }
      }
      const key = priceKey(route.provider, route.model)
      const context = contextTokens(event.usage)
      return {
        ...state,
        modelCalls: state.modelCalls + 1,
        lastContextTokens: context,
        lastRoute: route,
        byRoute: {
          ...state.byRoute,
          [key]: addCall(state.byRoute[key], route, String(contextBand(context)), event.usage),
        },
      }
    }
  }
}

function contextTokens(usage: TokenUsage): number {
  return usage.inputTokens + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0)
}

function addCall(
  current: RouteUsage | undefined,
  route: { provider: string; model: string },
  band: string,
  usage: TokenUsage,
): RouteUsage {
  const bands = current?.bands ?? {}
  return { ...route, bands: { ...bands, [band]: addTokens(bands[band], usage) } }
}

function addTokens(tokens: RouteTokens | undefined, usage: TokenUsage): RouteTokens {
  return {
    inputTokens: (tokens?.inputTokens ?? 0) + usage.inputTokens,
    cacheReadTokens: (tokens?.cacheReadTokens ?? 0) + (usage.cacheReadTokens ?? 0),
    cacheWriteTokens: (tokens?.cacheWriteTokens ?? 0) + (usage.cacheWriteTokens ?? 0),
    outputTokens: (tokens?.outputTokens ?? 0) + usage.outputTokens,
  }
}
