import { Context } from "@deepseek-ai/cordis"
import type { Agent } from "@deepseek-ai/dsh-agent"
import { createScope } from "@deepseek-ai/dsh-scope"
import { SystemPrompt } from "@deepseek-ai/dsh-system-prompt"
import { defineTool, type ToolDefinition, ToolsService } from "@deepseek-ai/dsh-tools"
import { AgentToolRegistry } from "@deepseek-ai/dsh-tools/pipeline"
import { describe, expect, it } from "vitest"
import { type BridgeTools, bridgeTools } from "../src/agent/bridge-dispatch"
import { FreehandToolRegistry } from "../src/agent/registry"

function tool(name: string): ToolDefinition {
  return defineTool({
    name,
    description: name,
    parameters: {},
    output: {
      schema: { type: "object", additionalProperties: false, properties: {} },
      render: () => [],
    },
    execute: async () => ({}),
  })
}

function setup() {
  const ctx = new Context()
  new SystemPrompt(ctx, SystemPrompt.Config({}))
  new ToolsService(ctx)
  const presetKey = {}
  const preset = createScope(ctx, presetKey)
  const registry = new FreehandToolRegistry()
  preset.ctx.tools.setRoot(registry)
  const agentKey = {}
  const agent = createScope(ctx, agentKey, { parent: presetKey })
  const otherKey = {}
  createScope(ctx, otherKey, { parent: presetKey })
  return { ctx, preset, registry, agent, agentKey, otherKey }
}

function namesOf(tools: BridgeTools, scope: object): string[] {
  return tools.all(scope).map((definition) => definition.name)
}

describe("the tools bridge table", () => {
  it("offers the tools the preset mounts, which the model cannot see", () => {
    const { ctx, preset, agentKey, registry } = setup()
    ctx.tools.register(tool("plugin_manager"))
    preset.ctx.tools.register(tool("cordis_inspect_list"))
    expect(namesOf(bridgeTools(registry, []), agentKey)).toEqual([
      "cordis_inspect_list",
      "plugin_manager",
    ])
    expect(registry.getAll(agentKey)).toEqual([])
  })

  it("offers a conditional tool only to the agent a provider gave it", () => {
    const { ctx, registry, agentKey, otherKey } = setup()
    const conditional = new AgentToolRegistry()
    conditional.register(tool("web_search"))
    ctx.tools.include(conditional)
    conditional.set(agentKey as unknown as Agent, ["web_search"])
    const table = bridgeTools(registry, [])
    expect(namesOf(table, agentKey)).toEqual(["web_search"])
    expect(table.resolve("web_search", agentKey)?.name).toBe("web_search")
    expect(namesOf(table, otherKey)).toEqual([])
    expect(table.resolve("web_search", otherKey)).toBeUndefined()
  })

  it("keeps out a conditional tool whose condition is false for the agent", () => {
    const { ctx, registry, agentKey } = setup()
    const conditional = new AgentToolRegistry()
    conditional.register(tool("web_search"))
    ctx.tools.include(conditional)
    conditional.set(agentKey as unknown as Agent, [])
    expect(namesOf(bridgeTools(registry, []), agentKey)).toEqual([])
    expect(bridgeTools(registry, []).resolve("web_search", agentKey)).toBeUndefined()
  })

  it("keeps out a tool the preset does not allow", () => {
    const { ctx, preset, agentKey, registry } = setup()
    ctx.tools.register(tool("plugin_manager"))
    ctx.tools.register(tool("web_search"))
    preset.ctx.tools.restrict({ allow: ["plugin_manager"] })
    expect(namesOf(bridgeTools(registry, []), agentKey)).toEqual(["plugin_manager"])
  })

  it("takes away a denied tool", () => {
    const { ctx, agentKey, registry } = setup()
    ctx.tools.register(tool("web_search"))
    ctx.tools.register(tool("restart_harness"))
    expect(namesOf(bridgeTools(registry, ["web_*"]), agentKey)).toEqual(["restart_harness"])
    expect(bridgeTools(registry, ["web_*"]).resolve("web_search", agentKey)).toBeUndefined()
  })

  it("names the MCP servers of the tools it reaches", () => {
    const { ctx, preset, agentKey, registry } = setup()
    ctx.tools.register(tool("mcp__cosense__list_pages"))
    preset.ctx.tools.register(tool("mcp__other__read"))
    expect(bridgeTools(registry, []).mcpServers(agentKey)).toEqual(["cosense", "other"])
  })
})
