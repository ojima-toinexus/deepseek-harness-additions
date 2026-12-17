import { brandString } from "@deepseek-ai/dsh-brand"
import type { Message } from "@deepseek-ai/dsh-llm"
import type { Session, SessionEvent, SessionId } from "@deepseek-ai/dsh-session"
import type { ContextView } from "../core/context-view"
import { sessionPaths } from "../core/files"
import { contextSeqProjection } from "./context-seq"
import { type NodePrice, readContextView } from "./context-view"

export interface ContextViewApi {
  view(sessionId: string): Promise<ContextView>
}

export interface StoredObservation {
  readonly projections?: {
    readonly values: {
      readonly contextPressure?: { readonly contextWindow?: number }
    }
  }
  [Symbol.dispose](): void
}

export interface ContextHostServices {
  readonly sessionProjections: {
    register(definition: typeof contextSeqProjection): Promise<unknown>
  }
  readonly sessions: {
    get(sessionId: SessionId): Session | undefined
  }
  readonly sessionQuery: {
    readSurface(sessionId: SessionId): Promise<{ readonly events: readonly SessionEvent[] }>
    observeSession(sessionId: SessionId): Promise<StoredObservation>
  }
  readonly tokenMeter: {
    measure(session: Session): { readonly nodes: readonly NodePrice[] }
    estimateMessage(message: Message): number
    contextPressure(session: Session): { readonly contextWindow?: number }
  }
}

export async function wireContextView(
  services: ContextHostServices,
  root: string,
  serve: (api: ContextViewApi) => void,
): Promise<void> {
  await services.sessionProjections.register(contextSeqProjection)
  serve({
    view: (sessionId) =>
      readContextView(
        {
          sessions: { get: (id) => services.sessions.get(sessionIdOf(id)) },
          surfaceEvents: async (id) =>
            (await services.sessionQuery.readSurface(sessionIdOf(id))).events,
          storedContextWindow: async (id) => {
            using observation = await services.sessionQuery.observeSession(sessionIdOf(id))
            return observation.projections?.values.contextPressure?.contextWindow ?? null
          },
          prices: (session) => services.tokenMeter.measure(session).nodes,
          estimate: (message) => services.tokenMeter.estimateMessage(message),
          contextWindow: (session) =>
            services.tokenMeter.contextPressure(session).contextWindow ?? null,
          transcriptPath: (id) => sessionPaths(root, id).transcript,
        },
        sessionId,
      ),
  })
}

function sessionIdOf(sessionId: string): SessionId {
  return brandString<SessionId>(sessionId)
}
