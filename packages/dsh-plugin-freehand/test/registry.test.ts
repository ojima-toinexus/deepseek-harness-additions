import { Context } from "@deepseek-ai/cordis"
import type { Agent } from "@deepseek-ai/dsh-agent"
import type { ToolCallBlock } from "@deepseek-ai/dsh-llm"
import { createScope } from "@deepseek-ai/dsh-scope"
import { SystemPrompt } from "@deepseek-ai/dsh-system-prompt"
import {
  defineTool,
  type ToolDefinition,
  type ToolExecutionResult,
  ToolsService,
} from "@deepseek-ai/dsh-tools"
import { describe, expect, it } from "vitest"
import { createBashTool } from "../src/agent/bash-tool"
import { FailureNotices } from "../src/agent/notices"
import { FreehandToolRegistry } from "../src/agent/registry"
import { BASH_TOOL_NAME } from "../src/core/types"

function tool(name: string, text = name): ToolDefinition {
  return defineTool({
    name,
    description: name,
    parameters: {},
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: { ok: { type: "boolean" } },
      },
      render: () => [{ type: "text", text }],
    },
    execute: async () => ({ ok: true }),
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
  return { ctx, preset, agent, agentKey, registry }
}

function call(name: string): ToolCallBlock {
  return { type: "tool-call", id: "call_1", name, arguments: "{}" } as unknown as ToolCallBlock
}

async function run(ctx: Context, name: string, agentKey: object): Promise<ToolExecutionResult> {
  const result = await ctx.tools.execute({
    calls: [call(name)],
    signal: new AbortController().signal,
    agent: agentKey as unknown as Agent,
  })
  const first = result.results[0]
  if (first === undefined) throw new Error("expected a result")
  return first.result
}

function textOf(result: ToolExecutionResult): string {
  return result.content.map((block) => (block.type === "text" ? block.text : "")).join("")
}

describe("the freehand tool registry", () => {
  it("shows only bash in the request, though the root holds every tool", async () => {
    const { ctx, preset, agent, agentKey, registry } = setup()
    agent.ctx.tools.register(tool(BASH_TOOL_NAME))
    preset.ctx.tools.register(tool("cordis_inspect_list"))
    ctx.tools.register(tool("web_search"))
    expect(ctx.tools.getAll(agentKey).map((definition) => definition.name)).toEqual([
      BASH_TOOL_NAME,
    ])
    const assembly = await ctx.systemPrompt.assemble({ scope: agentKey })
    expect(assembly.tools.map((schema) => schema.name)).toEqual([BASH_TOOL_NAME])
    expect(
      registry
        .bindings(agentKey)
        .map((definition) => definition.name)
        .sort(),
    ).toEqual([BASH_TOOL_NAME, "cordis_inspect_list", "web_search"])
  })

  it("accepts the real bash tool definition", () => {
    const { preset } = setup()
    const tool = createBashTool({
      defaultTimeoutSeconds: 120,
      maxChars: 1000,
      failures: new FailureNotices(),
      portsFor: () => {
        throw new Error("the bash tool is not run here")
      },
    })
    expect(() => preset.ctx.tools.register(tool)).not.toThrow()
  })

  it("resolves the bash tool the preset registers for every agent", () => {
    const { ctx, preset, agentKey, registry } = setup()
    preset.ctx.tools.register(tool(BASH_TOOL_NAME))
    expect(ctx.tools.getAll(agentKey).map((definition) => definition.name)).toEqual([
      BASH_TOOL_NAME,
    ])
    expect(registry.bindings(agentKey).map((definition) => definition.name)).toEqual([
      BASH_TOOL_NAME,
    ])
  })

  it("runs a bash call through the shared tool pipeline", async () => {
    const { ctx, agent, agentKey } = setup()
    agent.ctx.tools.register(tool(BASH_TOOL_NAME, "ran"))
    const result = await run(ctx, BASH_TOOL_NAME, agentKey)
    expect(result.isError).toBe(false)
    expect(result.content).toEqual([{ type: "text", text: "ran" }])
  })

  it("refuses a direct call to a tool that is only reachable from bash", async () => {
    const { ctx, agent, agentKey } = setup()
    agent.ctx.tools.register(tool(BASH_TOOL_NAME))
    ctx.tools.register(tool("web_search"))
    const result = await run(ctx, "web_search", agentKey)
    expect(result.isError).toBe(true)
    expect(result.error?.info?.code).toBe("UNKNOWN_TOOL")
    expect(textOf(result)).toContain("unknown tool")
    expect(textOf(result)).toContain("bash")
  })

  it("runs the guards of a bash call", async () => {
    const { ctx, agent, agentKey } = setup()
    agent.ctx.tools.register(tool(BASH_TOOL_NAME))
    const guarded: string[] = []
    ctx.tools.guard((exec) => {
      guarded.push(exec.name)
      return exec.name === BASH_TOOL_NAME ? { reason: "bash is off" } : undefined
    })
    const result = await run(ctx, BASH_TOOL_NAME, agentKey)
    expect(guarded).toEqual([BASH_TOOL_NAME])
    expect(textOf(result)).toBe("Error: bash is off")
  })
})
