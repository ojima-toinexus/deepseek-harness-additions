import type { Agent } from "@deepseek-ai/dsh-agent"
import { PERSONA_PREFIX_SECTION, type SystemPrompt } from "@deepseek-ai/dsh-system-prompt"
import { renderPrompt } from "../core/prompt"

export const WORKING_DIRECTORY_CONTEXT = "working-directory:current"
export const SUBAGENT_IDENTITY_CONTEXT = "subagent:identity"

export type PromptRegistry = Pick<
  SystemPrompt,
  "section" | "context" | "suppressRuntimeContext" | "getSectionOrder" | "getContextOrder"
>

export interface PromptFacts {
  transcriptPath(agent: Agent): string
  workingDirectory(agent: Agent): string
  readonly progressUpdates: boolean
  readonly creator: boolean
}

export function registerPrompt(systemPrompt: PromptRegistry, facts: PromptFacts): void {
  systemPrompt.section({
    name: PERSONA_PREFIX_SECTION,
    order: systemPrompt.getSectionOrder("DEPLOYMENT_PERSONA_PREFIX"),
    complete: true,
    interpolate: false,
    text: (context) => {
      if (context.agent === undefined) {
        throw new Error("freehand: the system prompt is assembled only for an agent")
      }
      return renderPrompt({
        transcriptPath: facts.transcriptPath(context.agent),
        interactive: true,
        progressUpdates: facts.progressUpdates,
        workingDirectory: facts.workingDirectory(context.agent),
        creator: facts.creator,
      })
    },
  })
  systemPrompt.suppressRuntimeContext()
  systemPrompt.context({
    name: WORKING_DIRECTORY_CONTEXT,
    order: systemPrompt.getContextOrder("WORKING_DIRECTORY"),
    text: "",
  })
}

export function shadowAgentContexts(systemPrompt: PromptRegistry): () => void {
  return systemPrompt.context({
    name: SUBAGENT_IDENTITY_CONTEXT,
    order: systemPrompt.getContextOrder("SUBAGENT_DELEGATION"),
    text: "",
  })
}
