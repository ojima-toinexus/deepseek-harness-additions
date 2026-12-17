import type { TokenUsage } from "@deepseek-ai/dsh-llm"
import { bandPrice, type PriceRule, priceRule } from "./prices"
import type {
  MeterTotals,
  ModelPrice,
  PriceTable,
  RouteTokens,
  RouteUsage,
  StatusLineInput,
  UsageState,
} from "./types"

const TOKENS_PER_PRICE_UNIT = 1_000_000

export function groupDigits(value: number): string {
  return Math.trunc(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",")
}

export function callCostUsd(usage: TokenUsage, price: ModelPrice): number {
  return (
    (usage.inputTokens * price.input +
      (usage.cacheReadTokens ?? 0) * price.cacheRead +
      (usage.cacheWriteTokens ?? 0) * price.cacheWrite +
      usage.outputTokens * price.output) /
    TOKENS_PER_PRICE_UNIT
  )
}

export function meterTotals(state: UsageState, prices: PriceTable): MeterTotals {
  const routes = Object.values(state.byRoute)
  const bands = routes.flatMap((route) => Object.values(route.bands))
  const sum = (field: keyof RouteTokens) =>
    bands.reduce((total, tokens) => total + tokens[field], 0)
  return {
    modelCalls: state.modelCalls,
    inputTokens: sum("inputTokens"),
    cacheReadTokens: sum("cacheReadTokens"),
    cacheWriteTokens: sum("cacheWriteTokens"),
    outputTokens: sum("outputTokens"),
    lastContextTokens: state.lastContextTokens,
    costUsd: routes.reduce<number | null>((cost, route) => {
      const rule = priceRule(route, prices)
      return cost === null || rule === null ? null : cost + routeCostUsd(route, rule)
    }, 0),
  }
}

function routeCostUsd(route: RouteUsage, rule: PriceRule): number {
  return Object.entries(route.bands).reduce(
    (total, [band, tokens]) => total + callCostUsd(tokens, bandPrice(rule, Number(band))),
    0,
  )
}

export function statusLineInput(
  totals: MeterTotals,
  contextWindow: number | null,
  elapsedMs: number,
): StatusLineInput {
  return {
    turn: totals.modelCalls,
    contextTokens: totals.lastContextTokens,
    contextWindow,
    totalInputTokens: totals.inputTokens + totals.cacheReadTokens + totals.cacheWriteTokens,
    cachedTokens: totals.cacheReadTokens,
    outputTokens: totals.outputTokens,
    costUsd: totals.costUsd,
    elapsedMs,
  }
}

export function formatStatusLine(input: StatusLineInput): string {
  const window = input.contextWindow === null ? "" : ` / ${groupDigits(input.contextWindow)}`
  const cost = input.costUsd === null ? "" : ` | $${input.costUsd.toFixed(2)}`
  const minutes = (input.elapsedMs / 60_000).toFixed(1)
  return (
    `[harness] turn ${input.turn} | context ${groupDigits(input.contextTokens)}${window} tokens` +
    ` | total in ${groupDigits(input.totalInputTokens)} (cached ${groupDigits(input.cachedTokens)})` +
    ` out ${groupDigits(input.outputTokens)}${cost} | ${minutes} min elapsed`
  )
}
