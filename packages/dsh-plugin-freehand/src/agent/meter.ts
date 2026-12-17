import type { SessionEvent } from "@deepseek-ai/dsh-session"
import type { ProjectionDefinition } from "@deepseek-ai/dsh-session-projection"
import { z } from "zod"
import { formatStatusLine, meterTotals, statusLineInput } from "../core/meter"
import type { PriceTable, UsageEvent, UsageState } from "../core/types"
import { emptyUsage, foldUsage } from "../core/usage"

export const USAGE_KEY = "freehandUsage"

const count = z.number().int().min(0)

const usageStateSchema: z.ZodType<UsageState> = z.object({
  modelCalls: count,
  lastContextTokens: count,
  lastRoute: z.object({ provider: z.string(), model: z.string() }).nullable(),
  startedAt: z.number().nullable(),
  byRoute: z.record(
    z.string(),
    z.object({
      provider: z.string(),
      model: z.string(),
      bands: z.record(
        z.string(),
        z.object({
          inputTokens: count,
          cacheReadTokens: count,
          cacheWriteTokens: count,
          outputTokens: count,
        }),
      ),
    }),
  ),
})

export const usageProjection: ProjectionDefinition<typeof USAGE_KEY, UsageState> = {
  key: USAGE_KEY,
  stateSchema: usageStateSchema,
  stateVersion: 2,
  init: () => emptyUsage(),
  apply: (state, event) => {
    const usage = usageEventOf(event)
    return usage === null ? state : foldUsage(state, usage)
  },
}

export interface MeterReading {
  usage(): UsageState
  readonly prices: PriceTable
  contextWindow(): number | null
  now(): number
}

export function statusLine(reading: MeterReading): string {
  const state = reading.usage()
  const window = state.lastRoute === null ? null : reading.contextWindow()
  const elapsed = state.startedAt === null ? 0 : reading.now() - state.startedAt
  return formatStatusLine(statusLineInput(meterTotals(state, reading.prices), window, elapsed))
}

function usageEventOf(event: SessionEvent): UsageEvent | null {
  switch (event.type) {
    case "turn/start":
      return { kind: "turn-start", time: event.time }
    case "assistant/message": {
      const { provider, model } = event.data.message.source
      return { kind: "model-call", route: { provider, model }, usage: event.data.usage ?? null }
    }
    default:
      return null
  }
}
