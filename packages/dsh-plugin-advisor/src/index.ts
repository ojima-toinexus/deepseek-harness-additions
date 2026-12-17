import type { Context } from "@deepseek-ai/cordis"
import type {} from "@deepseek-ai/cordis-plugin-loader"
import type { Agent } from "@deepseek-ai/dsh-agent"
import type {} from "@deepseek-ai/dsh-llm"
import type {} from "@deepseek-ai/dsh-tools"
import { AgentToolRegistry } from "@deepseek-ai/dsh-tools/pipeline"
import { Config, isAdvisorConfigured, readAdvisorSettings } from "./config"
import type { AdvisorConfig } from "./contract"
import { createAdvisorTool } from "./host/tool"

export const name = "advisor"

export const inject = ["tools", "agents", "llm"]

export { Config }

export function apply(ctx: Context, config: AdvisorConfig): void {
  const tool = createAdvisorTool({
    settings: () => readAdvisorSettings(config),
    ports: {
      stream: (options) => ctx.llm.stream(options),
      fileText: (ref) => ctx.llm.fileRequestText(ref),
    },
  })
  const registry = new AgentToolRegistry()
  ctx.effect(() => registry.register(tool), "advisor: tool")
  ctx.tools.include(registry)

  const offer = (agent: Agent): void => {
    registry.set(agent, isAdvisorConfigured(config) ? [tool.name] : [])
  }
  const offerAll = (): void => {
    for (const agent of ctx.agents.list()) offer(agent)
  }

  ctx.on("agent/created", ({ agent }) => {
    offer(agent)
  })
  ctx.on("loader/volatile-update", offerAll)
  offerAll()
}
