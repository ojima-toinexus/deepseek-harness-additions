import { Context } from "@deepseek-ai/cordis"
import { createScope } from "@deepseek-ai/dsh-scope"
import { SystemPrompt } from "@deepseek-ai/dsh-system-prompt"
import { describe, expect, it } from "vitest"
import { registerPrompt, shadowAgentContexts } from "../src/agent/prompt"
import { renderPrompt } from "../src/core/prompt"

function assemble() {
  const ctx = new Context()
  const systemPrompt = new SystemPrompt(ctx, SystemPrompt.Config({}))
  ctx.systemPrompt.section({ name: "tool:read", order: 50, text: "READ THE FILE." })
  ctx.systemPrompt.section({ name: "tool:web", order: 51, text: "SEARCH THE WEB." })
  ctx.systemPrompt.section({ name: "tool:subagent", order: 60, text: "DELEGATE." })
  ctx.systemPrompt.section({ name: "tool:goal", order: 61, text: "GOALS." })
  ctx.systemPrompt.context({
    name: "working-directory:current",
    order: systemPrompt.getContextOrder("WORKING_DIRECTORY"),
    required: true,
    text: "Current working directory: /elsewhere",
  })
  ctx.systemPrompt.context({
    name: "approval:policy",
    order: systemPrompt.getContextOrder("APPROVAL_POLICY"),
    text: "Approval prompts are enabled.",
  })
  ctx.systemPrompt.context({ name: "subagent-tools", order: 700, text: "SUBAGENT CONTEXT" })
  const key = {}
  const scope = createScope(ctx, key)
  registerPrompt(scope.ctx.systemPrompt, {
    transcriptPath: (agent) => `/home/me/.dsh/freehand/${agent.id}/transcript.json`,
    workingDirectory: (agent) => `/work/${agent.id}`,
    progressUpdates: true,
    creator: false,
  })
  return systemPrompt.assemble({ scope: key, agent: { id: "s1" } as never })
}

function assembleWithDelegation(applyShadow: boolean) {
  const ctx = new Context()
  const systemPrompt = new SystemPrompt(ctx, SystemPrompt.Config({}))
  ctx.systemPrompt.context({
    name: "working-directory:current",
    order: systemPrompt.getContextOrder("WORKING_DIRECTORY"),
    required: true,
    text: "Current working directory: /elsewhere",
  })
  const presetKey = {}
  const preset = createScope(ctx, presetKey)
  registerPrompt(preset.ctx.systemPrompt, {
    transcriptPath: (agent) => `/home/me/.dsh/freehand/${agent.id}/transcript.json`,
    workingDirectory: (agent) => `/work/${agent.id}`,
    progressUpdates: true,
    creator: false,
  })
  preset.ctx.systemPrompt.context({
    name: "subagent:identity",
    order: systemPrompt.getContextOrder("SUBAGENT_DELEGATION"),
    required: true,
    text: 'You are the root agent. Your name is "lead".',
  })
  const agentKey = {}
  const agent = createScope(ctx, agentKey, { parent: presetKey })
  if (applyShadow) shadowAgentContexts(agent.ctx.systemPrompt)
  return { systemPrompt, agentKey }
}

describe("the freehand system prompt", () => {
  it("keeps only the freehand persona, not the sections of the mounted rows", async () => {
    const assembled = await assemble()
    expect(assembled.sections).toHaveLength(1)
    expect(assembled.sections[0]).toMatchObject({
      name: "deployment:persona-prefix",
      text: renderPrompt({
        transcriptPath: "/home/me/.dsh/freehand/s1/transcript.json",
        interactive: true,
        progressUpdates: true,
        workingDirectory: "/work/s1",
        creator: false,
      }),
      interpolate: false,
      complete: true,
    })
    const all = assembled.sections.map((section) => section.text).join("\n")
    expect(all).not.toContain("READ THE FILE.")
    expect(all).not.toContain("SEARCH THE WEB.")
    expect(all).not.toContain("DELEGATE.")
    expect(all).not.toContain("GOALS.")
  })

  it("keeps no runtime context, the required working directory included", async () => {
    const assembled = await assemble()
    expect(assembled.contexts).toEqual([])
  })

  it("keeps no runtime context when the delegation row adds an agent identity", async () => {
    const { systemPrompt, agentKey } = assembleWithDelegation(true)
    const assembled = await systemPrompt.assemble({ scope: agentKey, agent: { id: "s1" } as never })
    expect(assembled.contexts).toEqual([])
    const refreshed = systemPrompt.refreshContext(assembled, {
      scope: agentKey,
      agent: { id: "s1" } as never,
    })
    expect(refreshed.contexts).toEqual([])
  })
})
