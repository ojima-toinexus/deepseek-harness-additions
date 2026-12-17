import type { Agent } from "@deepseek-ai/dsh-agent"
import type { GenerateOptions } from "@deepseek-ai/dsh-llm"
import type { AgentToolRegistry } from "@deepseek-ai/dsh-tools/pipeline"
import { describe, expect, it } from "vitest"
import type { AdvisorConfig, FileAttachmentRef } from "../src/contract"
import { apply, Config, inject, name } from "../src/index"

function liveConfig() {
  const value = { provider: "", model: "" }
  const parsed = Config({})
  const config: AdvisorConfig = {
    ...parsed,
    provider: { get: () => value.provider },
    model: { get: () => value.model },
  }
  return { config, value }
}

type Listener = (...args: never[]) => void

function contextOf() {
  const streamed: GenerateOptions[] = []
  const fileRefs: FileAttachmentRef[] = []
  const agent = { id: "a1" } as unknown as Agent
  const agents = [agent]
  const listeners = new Map<string, Listener[]>()
  let included: AgentToolRegistry | undefined
  const ctx = {
    tools: {
      include: (registry: AgentToolRegistry) => {
        included = registry
        return () => {}
      },
    },
    effect: (run: () => (() => void) | undefined) => {
      run()
    },
    on: (event: string, listener: Listener) => {
      const listenersOfEvent = listeners.get(event) ?? []
      listenersOfEvent.push(listener)
      listeners.set(event, listenersOfEvent)
      return () => {}
    },
    agents: { list: () => agents },
    llm: {
      stream: (options: GenerateOptions) => {
        streamed.push(options)
        return (async function* () {})()
      },
      fileRequestText: (ref: FileAttachmentRef) => {
        fileRefs.push(ref)
        return "file"
      },
    },
  }
  const dispatch = (event: string, ...args: never[]): void => {
    for (const listener of listeners.get(event) ?? []) listener(...args)
  }
  return { ctx, included: () => included, agents, agent, dispatch, streamed, fileRefs }
}

describe("advisor plugin entry", () => {
  it("declares its name and the services it needs", () => {
    expect(name).toBe("advisor")
    expect(inject).toEqual(["tools", "agents", "llm"])
  })

  it("registers the advisor tool and offers it only while a route is set", () => {
    const fixture = contextOf()
    const { config, value } = liveConfig()
    apply(fixture.ctx as never, config)

    expect(
      fixture
        .included()
        ?.getAll()
        .map((tool) => tool.name),
    ).toEqual(["advisor"])
    expect(fixture.included()?.get("advisor", fixture.agent)).toBeUndefined()

    value.provider = "claude"
    value.model = "opus"
    fixture.dispatch("loader/volatile-update", [["provider"]] as never)

    expect(fixture.included()?.get("advisor", fixture.agent)).toBeDefined()
  })

  it("withdraws the tool when the route is cleared", () => {
    const fixture = contextOf()
    const { config, value } = liveConfig()
    value.provider = "claude"
    value.model = "opus"
    apply(fixture.ctx as never, config)

    value.provider = ""
    value.model = ""
    fixture.dispatch("loader/volatile-update", [["provider"]] as never)

    expect(fixture.included()?.get("advisor", fixture.agent)).toBeUndefined()
  })

  it("offers the tool to an agent created after the plugin loads", () => {
    const fixture = contextOf()
    const { config, value } = liveConfig()
    value.provider = "claude"
    value.model = "opus"
    apply(fixture.ctx as never, config)
    const late = { id: "a2" } as unknown as Agent

    fixture.dispatch("agent/created", { agent: late } as never)

    expect(fixture.included()?.get("advisor", late)).toBeDefined()
  })
})
