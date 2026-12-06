import type { Context } from "@deepseek-ai/cordis"
import type { Agent } from "@deepseek-ai/dsh-agent"
import {
  CompactionId,
  compactCheckpointSource,
  toolPairingBalancedAfter,
  toolPairingBalancedBefore,
} from "@deepseek-ai/dsh-compaction"
import { CONTEXT_WINDOW_EXCEEDED_CODE, createUserMessage } from "@deepseek-ai/dsh-llm"
import { SessionSeq } from "@deepseek-ai/dsh-session"
import type {} from "@deepseek-ai/dsh-token-meter"
import { cliffThreshold, planCliff } from "./cliff"
import { compactSurfaceRegion, frameSummary } from "./harness-compaction.mjs"

export function installCliff(ctx: Context, enabled: () => boolean): void {
  const lastRetry = new WeakMap<Agent, { turn: number; step: number }>()

  async function compact(agent: Agent, signal: AbortSignal, overflow: boolean): Promise<boolean> {
    if (!enabled() || signal.aborted) return false
    const session = agent.session
    const meter = ctx.tokenMeter
    const { contextWindow } = meter.contextPressure(session)
    const measurement = meter.measure(session)
    if (!overflow && measurement.totalTokens < cliffThreshold(contextWindow)) return false

    const nodes = measurement.nodes.map(({ seq, tokens }) => {
      const event = session.eventAt(seq)
      const message =
        event &&
        (session.deriveEventMessage(event) ??
          (event.type === "system/message" ||
          event.type === "developer/message" ||
          event.type === "assistant/message"
            ? event.data.message
            : undefined))
      if (!message) throw new Error(`Missing surface message at ${seq}`)
      const previous =
        message.source.kind === "compact-checkpoint" && seq > 0
          ? session.eventAt(SessionSeq(seq - 1))
          : undefined
      const previousCliff =
        previous?.type === "compaction/summary" && previous.data.provider === "cliff"
      return { seq, tokens, message, previousCliff }
    })
    const source = compactCheckpointSource(CompactionId("cliff-size-estimate"))
    const plan = planCliff(
      nodes,
      (summary) =>
        meter.estimateMessage(createUserMessage({ content: frameSummary(summary), source })),
      (seq) => toolPairingBalancedBefore(session, seq),
      (seq) => toolPairingBalancedAfter(session, seq),
    )
    if (!plan) return false
    await compactSurfaceRegion(
      {
        meter,
        summarize: async () => ({
          summary: plan.summary,
          provider: "cliff",
          model: "deterministic",
        }),
        recover: () => false,
      },
      session,
      plan.start,
      plan.end,
      agent,
      { owner: "current-turn", stability: "whole-surface" },
      signal,
    )
    return true
  }

  async function attempt(agent: Agent, signal: AbortSignal, overflow: boolean) {
    try {
      return await compact(agent, signal, overflow)
    } catch (error) {
      if (!signal.aborted)
        ctx.logger.warn(
          `Cliff Auto Compaction: ${error instanceof Error ? error.message : String(error)}`,
        )
      return false
    }
  }

  ctx.on(
    "agent/pre-step",
    async ({ agent, signal }, next) => {
      await attempt(agent, signal, false)
      return next()
    },
    { prepend: true },
  )
  ctx.on(
    "agent/request-error",
    async ({ agent, failure, turn, step, signal }, next) => {
      const prior = lastRetry.get(agent)
      if (
        failure.code === CONTEXT_WINDOW_EXCEEDED_CODE &&
        !(prior?.turn === turn && prior.step === step) &&
        (await attempt(agent, signal, true))
      ) {
        lastRetry.set(agent, { turn, step })
        return { kind: "retry" }
      }
      return next()
    },
    { prepend: true },
  )
}
