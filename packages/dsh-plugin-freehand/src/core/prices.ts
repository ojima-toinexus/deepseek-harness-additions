import type { ModelPrice, ModelRoute, PriceTable } from "./types"

export function priceKey(provider: string, model: string): string {
  return `${provider}/${model}`
}

export interface BuiltInPrice {
  readonly normal: ModelPrice
  readonly long?: ModelPrice
  readonly longAbove?: number
}

export interface PriceRule {
  readonly normal: ModelPrice
  readonly long: ModelPrice | null
  readonly longAbove: number
}

export const LONG_CONTEXT_ABOVE = 272_000

function perMillion(
  input: number,
  cacheRead: number,
  cacheWrite: number,
  output: number,
): ModelPrice {
  return { input, cacheRead, cacheWrite, output }
}

export const BUILT_IN_PRICES: Readonly<Record<string, BuiltInPrice>> = {
  "gpt-6.2-astra": { normal: perMillion(8, 0.4, 10, 40), long: perMillion(16, 0.8, 20, 60) },
  "gpt-6.2-sol": { normal: perMillion(2, 0.1, 2.5, 10), long: perMillion(4, 0.2, 5, 15) },
  "gpt-6.1-sol": { normal: perMillion(2, 0.1, 2.5, 10), long: perMillion(4, 0.2, 5, 15) },
  "gpt-6.1-terra": { normal: perMillion(1, 0.05, 1.25, 5), long: perMillion(2, 0.1, 2.5, 7.5) },
  "gpt-6-astra": { normal: perMillion(10, 1, 12.5, 50), long: perMillion(20, 2, 25, 75) },
  "gpt-6-sol": { normal: perMillion(2, 0.2, 2.5, 10), long: perMillion(4, 0.4, 5, 15) },
  "gpt-6-luna": {
    normal: perMillion(0.1, 0.01, 0.125, 0.5),
    long: perMillion(0.2, 0.02, 0.25, 0.75),
  },
  "gpt-5.6-sol": { normal: perMillion(4, 0.4, 5, 20), long: perMillion(8, 0.8, 10, 30) },
  "gpt-5.6-terra": { normal: perMillion(2, 0.2, 2.5, 12), long: perMillion(4, 0.4, 5, 18) },
  "gpt-5.6-luna": {
    normal: perMillion(0.2, 0.02, 0.25, 1.2),
    long: perMillion(0.4, 0.04, 0.5, 1.8),
  },
  "claude-fable-5-2": { normal: perMillion(8, 0.2, 10, 40) },
  "claude-fable-5-1": { normal: perMillion(10, 0.25, 12.5, 50) },
  "claude-fable-5": { normal: perMillion(10, 1, 12.5, 50) },
  "claude-opus-5-5": { normal: perMillion(4, 0.2, 5, 20) },
  "claude-opus-5": { normal: perMillion(5, 0.5, 6.25, 25) },
  "claude-opus-4-8": { normal: perMillion(5, 0.5, 6.25, 25) },
  "claude-opus-4-7": { normal: perMillion(5, 0.5, 6.25, 25) },
  "claude-opus-4-6": { normal: perMillion(5, 0.5, 6.25, 25) },
  "claude-sonnet-4-6": { normal: perMillion(3, 0.3, 3.75, 15) },
  "claude-sonnet-5-5": { normal: perMillion(2, 0.2, 2.5, 10) },
  "claude-sonnet-5": { normal: perMillion(2, 0.2, 2.5, 10) },
  "claude-haiku-5-5": {
    normal: perMillion(0.1, 0.01, 0.125, 0.5),
    long: perMillion(0.5, 0.05, 0.625, 2.5),
    longAbove: 100_000,
  },
  "claude-haiku-4-5": { normal: perMillion(1, 0.1, 1.25, 5) },
  "claude-sonnet-4-5": { normal: perMillion(3, 0.3, 3.75, 15) },
  "claude-opus-4-5": { normal: perMillion(5, 0.5, 6.25, 25) },
  "gemini-4-neon": { normal: perMillion(3.0, 0.15, 3.0, 15.0) },
  "gemini-4-hydrogen": { normal: perMillion(1.5, 0.075, 1.5, 7.5) },
  "gemini-4-carbon": { normal: perMillion(2.0, 0.1, 2.0, 10.0) },
  "gemini-4-argon": { normal: perMillion(2.0, 0.1, 2.0, 10.0) },
  "gemini-2.5-pro": {
    normal: perMillion(1.25, 0.125, 1.25, 10),
    long: perMillion(2.5, 0.25, 2.5, 15),
    longAbove: 200_000,
  },
  "gemini-2.5-flash": { normal: perMillion(0.3, 0.03, 0.3, 2.5) },
  "gemini-2.5-flash-lite": { normal: perMillion(0.1, 0.01, 0.1, 0.4) },
  "deepseek-v4-pro": { normal: perMillion(0.66, 0.022, 0.66, 1.98) },
  "deepseek-v4.1-flash": { normal: perMillion(0.15, 0.003, 0.15, 0.6) },
  "deepseek-v4-flash": { normal: perMillion(0.15, 0.003, 0.15, 0.6) },
  "deepseek-chat": { normal: perMillion(0.28, 0.028, 0.28, 0.42) },
  "deepseek-reasoner": { normal: perMillion(0.28, 0.028, 0.28, 0.42) },
  "kimi-k3.1-pro": { normal: perMillion(2.0, 0.2, 2.0, 10.0) },
  "kimi-k3": { normal: perMillion(2.0, 0.2, 3.0, 10.0) },
  "kimi-k2.7-code": { normal: perMillion(0.6, 0.1, 0.6, 3.5) },
  "kimi-k2.6": { normal: perMillion(0.6, 0.1, 0.6, 3.0) },
  "qwen3.8-max": { normal: perMillion(2.0, 0.25, 2.5, 6.0) },
  "qwen3.8-flash": { normal: perMillion(0.15, 0.016, 0.2, 0.47) },
  "glm-5.3": { normal: perMillion(1.4, 0.26, 1.4, 4.4) },
  "glm-5": { normal: perMillion(1.0, 0.2, 1.0, 3.2) },
  "glm-4.7": { normal: perMillion(0.6, 0.11, 0.6, 2.2) },
  "minimax-m3": {
    normal: perMillion(0.3, 0.06, 0.3, 1.2),
    long: perMillion(0.6, 0.12, 0.6, 2.4),
    longAbove: 512_000,
  },
  "minimax-m3.1-flash": { normal: perMillion(0.15, 0.015, 0.15, 0.6) },
  "mistral-large-4": { normal: perMillion(0.7, 0.07, 0.7, 2.1) },
  "gpt-oss-120b": { normal: perMillion(0.15, 0.075, 0.15, 0.6) },
  "grok-4.7": {
    normal: perMillion(2.0, 0.5, 2.0, 6.0),
    long: perMillion(4.0, 1.0, 4.0, 12.0),
    longAbove: 200_000,
  },
  "grok-4": { normal: perMillion(3.0, 0.75, 3.0, 15.0) },
}

const MODEL_FAMILIES = [
  "claude-",
  "gemini-",
  "deepseek-",
  "kimi-",
  "qwen",
  "glm-",
  "minimax-",
  "grok-",
]

export const CONTEXT_BANDS: readonly number[] = [
  ...new Set([
    0,
    LONG_CONTEXT_ABOVE,
    ...Object.values(BUILT_IN_PRICES).flatMap((price) =>
      price.longAbove === undefined ? [] : [price.longAbove],
    ),
  ]),
].sort((left, right) => left - right)

export function contextBand(contextTokens: number): number {
  return CONTEXT_BANDS.filter((band) => contextTokens > band).at(-1) ?? 0
}

export function baseModel(model: string): string {
  const name = model.split("@")[0] as string
  const slug = name.slice(name.lastIndexOf("/") + 1).split(":")[0] as string
  const low = slug.toLowerCase()
  if (Object.hasOwn(BUILT_IN_PRICES, low)) return low
  for (const family of MODEL_FAMILIES) {
    const index = low.indexOf(family)
    if (index >= 0) return low.slice(index)
  }
  let best: string | null = null
  for (const key of Object.keys(BUILT_IN_PRICES)) {
    if (low.endsWith(`-${key}`) && (best === null || key.length > best.length)) best = key
  }
  return best ?? slug
}

export function priceRule(route: ModelRoute, prices: PriceTable): PriceRule | null {
  const configured = prices[priceKey(route.provider, route.model)]
  if (configured !== undefined) {
    return { normal: configured, long: null, longAbove: LONG_CONTEXT_ABOVE }
  }
  const model = baseModel(route.model)
  const builtIn = Object.hasOwn(BUILT_IN_PRICES, model) ? BUILT_IN_PRICES[model] : undefined
  if (builtIn === undefined) return null
  return {
    normal: builtIn.normal,
    long: builtIn.long ?? null,
    longAbove: builtIn.longAbove ?? LONG_CONTEXT_ABOVE,
  }
}

export function bandPrice(rule: PriceRule, band: number): ModelPrice {
  return rule.long !== null && band >= rule.longAbove ? rule.long : rule.normal
}
