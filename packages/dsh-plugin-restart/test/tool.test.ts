import type { Agent } from "@deepseek-ai/dsh-agent"
import type { ToolDefinition } from "@deepseek-ai/dsh-tools"
import type { AgentToolRegistry } from "@deepseek-ai/dsh-tools/pipeline"
import { describe, expect, it, vi } from "vitest"
import type { AgentPort } from "../src/contract"
import type { RestartCoordinator } from "../src/host/coordinator"
import { RESTART_TOOL_NAME, registerRestartTool } from "../src/host/tool"

interface FixtureOptions {
  canExit?: boolean
  preset?: string
  delegated?: boolean
  rootId?: string
  rootUnavailable?: boolean
  refuse?: string
}

type Listener = (...args: never[]) => void

function createFixture(options: FixtureOptions = {}) {
  const state = {
    canExit: options.canExit ?? true,
    preset: options.preset ?? "cordis",
    delegated: options.delegated ?? false,
    rootId: options.rootId ?? "a1",
  }
  const requests: { caller: AgentPort; note: string | undefined }[] = []
  const coordinator = {
    request: (caller: AgentPort, note: string | undefined) => {
      if (options.refuse !== undefined) throw new Error(options.refuse)
      requests.push({ caller, note })
    },
  } as unknown as RestartCoordinator
  const caller: AgentPort = {
    id: "a1",
    sessionId: "s1",
    status: () => "running",
    whenIdle: async () => {},
    followup: () => {},
  }
  const agent = { id: "a1", session: { id: "s1" } } as unknown as Agent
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
    agents: {
      list: () => agents,
      get: () => agent,
    },
  }
  registerRestartTool(ctx as never, {
    presets: ["cordis"],
    coordinator,
    canExit: () => state.canExit,
    offerFactsOf: () => ({ delegated: state.delegated, preset: state.preset }),
    callerFactsOf: () => {
      if (options.rootUnavailable === true) throw new Error("agent has no active runtime owner")
      return { agentId: "a1", rootAgentId: state.rootId, preset: state.preset }
    },
    agentOf: () => caller,
  })
  const definition = included?.getAll()[0] as ToolDefinition
  const offered = (target: Agent = agent): boolean =>
    included?.get(RESTART_TOOL_NAME, target) !== undefined
  const dispatch = (event: string, ...args: never[]): void => {
    for (const listener of listeners.get(event) ?? []) listener(...args)
  }
  return {
    included,
    requests,
    caller,
    agent,
    definition,
    offered,
    dispatch,
    listeners,
    state,
  }
}

describe("restart tool", () => {
  it("registers one restart_harness tool and includes it", () => {
    const fixture = createFixture()
    expect(fixture.included?.getAll().map((tool) => tool.name)).toEqual([RESTART_TOOL_NAME])
    expect(fixture.definition.name).toBe(RESTART_TOOL_NAME)
    expect(fixture.definition.description).toContain("restart")
  })

  it("reads no execution host", () => {
    const fixture = createFixture()
    expect(fixture.definition.host).toBe("independent")
  })

  it("offers the tool to a root Creator session", () => {
    const fixture = createFixture()
    expect(fixture.offered()).toBe(true)
  })

  it("withholds the tool when the launcher cannot exit", () => {
    const fixture = createFixture({ canExit: false })
    expect(fixture.offered()).toBe(false)
  })

  it("withholds the tool from a sub-agent", () => {
    const fixture = createFixture({ delegated: true })
    expect(fixture.offered()).toBe(false)
  })

  it("decides the offer without the tree root of an agent that is still starting", () => {
    const fixture = createFixture({ delegated: true, rootUnavailable: true })
    const late = { id: "a2", session: { id: "s2" } } as unknown as Agent

    fixture.dispatch("agent/created", { agent: late } as never)
    fixture.dispatch("tools/change")

    expect(fixture.offered(late)).toBe(false)
  })

  it("withholds the tool from another preset", () => {
    const fixture = createFixture({ preset: "standard" })
    expect(fixture.offered()).toBe(false)
  })

  it("offers the tool after the session picks a Creator preset", () => {
    const fixture = createFixture({ preset: "standard" })

    fixture.state.preset = "cordis"
    fixture.dispatch("tools/change")

    expect(fixture.offered()).toBe(true)
  })

  it("withholds the tool after the session leaves every Creator preset", () => {
    const fixture = createFixture()

    fixture.state.preset = "standard"
    fixture.dispatch("tools/change")

    expect(fixture.offered()).toBe(false)
  })

  it("offers the tool to an agent created after the plugin loads", () => {
    const fixture = createFixture()
    const late = { id: "a2", session: { id: "s2" } } as unknown as Agent

    fixture.dispatch("agent/created", { agent: late } as never)

    expect(fixture.offered(late)).toBe(true)
  })

  it("needs a live agent", async () => {
    const fixture = createFixture()
    await expect(fixture.definition.execute({}, { agent: undefined } as never)).rejects.toThrow(
      /live agent/,
    )
  })

  it("refuses a caller whose tree root is another agent", async () => {
    const fixture = createFixture({ rootId: "root" })
    await expect(
      fixture.definition.execute({}, { agent: fixture.agent, concludeTurn: vi.fn() } as never),
    ).rejects.toThrow(/sub-agent/)
  })

  it("refuses a caller outside a Creator preset", async () => {
    const fixture = createFixture({ preset: "standard" })
    await expect(
      fixture.definition.execute({}, { agent: fixture.agent, concludeTurn: vi.fn() } as never),
    ).rejects.toThrow(/Creator/)
  })

  it("hands the note to the coordinator and ends the turn", async () => {
    const fixture = createFixture()
    const concludeTurn = vi.fn()
    const result = (await fixture.definition.execute({ resume_note: "run the tests" }, {
      agent: fixture.agent,
      concludeTurn,
    } as never)) as { restarting: boolean; message: string }
    expect(fixture.requests).toEqual([{ caller: fixture.caller, note: "run the tests" }])
    expect(concludeTurn).toHaveBeenCalledTimes(1)
    expect(result.restarting).toBe(true)
    expect(result.message).toMatch(/restarts after this turn ends/)
    expect(result.message).toMatch(/resumes automatically/)
  })

  it("passes a refusal from the coordinator through and keeps the turn open", async () => {
    const fixture = createFixture({ refuse: "another session is running" })
    const concludeTurn = vi.fn()
    await expect(
      fixture.definition.execute({}, { agent: fixture.agent, concludeTurn } as never),
    ).rejects.toThrow(/another session is running/)
    expect(concludeTurn).not.toHaveBeenCalled()
  })
})
