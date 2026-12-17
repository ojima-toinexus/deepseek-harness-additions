import type { Agent } from "@deepseek-ai/dsh-agent"
import type { SessionId } from "../shared/model"
import type { SessionDirectoryPort } from "./contract"

export interface SessionObservationPort {
  readonly projections?: {
    readonly values: {
      readonly workingDirectory?: string | null
    }
  }
  [Symbol.dispose](): void
}

export interface SessionDirectoryPorts {
  readonly sessionQuery: {
    observeSession(
      sessionId: SessionId,
      options?: { readonly signal?: AbortSignal },
    ): Promise<SessionObservationPort>
  }
  readonly workingDirectory: { readonly defaultDirectory: string }
  readonly agents: { get(sessionId: SessionId): Agent | undefined }
  readonly subagents: { rootOf(agent: Agent): Agent }
}

export function createSessionDirectory(ports: SessionDirectoryPorts): SessionDirectoryPort {
  return {
    directoryOf: async (sessionId) => {
      using observation = await ports.sessionQuery.observeSession(sessionId)
      return (
        observation.projections?.values.workingDirectory ?? ports.workingDirectory.defaultDirectory
      )
    },
    rootSessionOf: (sessionId) => {
      const agent = ports.agents.get(sessionId)
      if (agent === undefined) return sessionId
      return ports.subagents.rootOf(agent).id
    },
  }
}
