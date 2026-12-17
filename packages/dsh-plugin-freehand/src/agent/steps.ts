import type { Agent, PreStepDecision } from "@deepseek-ai/dsh-agent"
import type { UserMessage } from "@deepseek-ai/dsh-llm"

export interface StepFilterDeps {
  readonly droppedSources: ReadonlySet<string>
  contextMessage(agent: Agent, signal: AbortSignal): Promise<UserMessage>
  syncTranscript(agent: Agent, signal: AbortSignal): Promise<UserMessage[]>
  interruptMessage(agent: Agent, step: number): Promise<UserMessage | null>
  progressMessage(agent: Agent): Promise<UserMessage | null>
}

export interface StepPayload {
  readonly agent: Agent
  readonly signal: AbortSignal
  readonly step: number
}

export type StepFilter = (
  payload: StepPayload,
  next: () => Promise<PreStepDecision>,
) => Promise<PreStepDecision>

export function createStepFilter(deps: StepFilterDeps): StepFilter {
  return async (payload, next) => {
    const decision = await next()
    if (decision.kind !== "enter") return decision
    const messages = decision.messages.filter(
      (message) => !deps.droppedSources.has(message.source.kind),
    )
    const empty = payload.agent.session.surface.nodes.length === 0
    const synced = await deps.syncTranscript(payload.agent, payload.signal)
    const context = empty ? [await deps.contextMessage(payload.agent, payload.signal)] : []
    const interrupted = await deps.interruptMessage(payload.agent, payload.step)
    const progress = await deps.progressMessage(payload.agent)
    return {
      ...decision,
      messages: [...context, ...synced, ...present(interrupted), ...messages, ...present(progress)],
    }
  }
}

function present(message: UserMessage | null): UserMessage[] {
  return message === null ? [] : [message]
}
