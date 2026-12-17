import type { PresetDefinition } from "@deepseek-ai/dsh-agent-preset-registry"
import { describe, expect, it, vi } from "vitest"
import { Config } from "../src/config"
import { apply, inject, name } from "../src/index"
import {
  AGENT_ENTRY,
  CREATOR_PRESET_ID,
  creatorPresetDefinition,
  PRESET_ID,
  presetDefinition,
} from "../src/preset"

vi.mock("../src/host/context-remote", () => ({ FreehandContextRemote: class {} }))

function contextOf() {
  const registered: PresetDefinition[] = []
  const cleanups: (() => Promise<void>)[] = []
  const injected: string[][] = []
  let unregistered = 0
  const ctx = {
    agentPresets: {
      register: async (definition: PresetDefinition) => {
        registered.push(definition)
        return async () => {
          unregistered += 1
        }
      },
    },
    effect: (execute: () => Promise<() => Promise<void>>) => {
      const disposer = execute()
      cleanups.push(async () => (await disposer)())
      return async () => {}
    },
    get: () => undefined,
    inject: (deps: string[], callback: (scoped: object) => void) => {
      injected.push(deps)
      callback({
        sessionPersistence: { list: async () => [] },
        sessions: { list: () => [] },
        logger: { info: () => {}, error: () => {} },
        effect: (execute: () => () => void) => {
          execute()
          return () => {}
        },
        sessionProjections: { register: async () => ({}) },
        sessionQuery: { inspectSession: async () => undefined },
        tokenMeter: {
          measure: () => ({ nodes: [] }),
          contextPressure: () => ({}),
        },
      })
    },
  }
  return {
    ctx,
    registered,
    cleanups,
    injected,
    unregistered: () => unregistered,
  }
}

describe("freehand plugin entry", () => {
  it("declares its name and the registry it needs", () => {
    expect(name).toBe("freehand")
    expect(inject).toEqual(["agentPresets"])
  })

  it("registers the freehand and creator presets for as long as the plugin runs", async () => {
    const { ctx, registered, cleanups, injected, unregistered } = contextOf()
    const config = Config({ bashTimeoutSeconds: 30 })
    apply(ctx as never, config)
    await Promise.resolve()

    expect(registered).toEqual([presetDefinition(config), creatorPresetDefinition(config)])
    expect(registered.map((definition) => definition.id)).toEqual([PRESET_ID, CREATOR_PRESET_ID])
    expect(injected).toEqual([
      ["sessions", "sessionPersistence"],
      ["sessionProjections", "sessionQuery", "tokenMeter"],
    ])
    for (const cleanup of cleanups) await cleanup()
    expect(unregistered()).toBe(2)
  })

  it("serves the model's context view only where the session services exist", () => {
    const { ctx, injected } = contextOf()
    apply(ctx as never, Config({}))
    expect(injected).toContainEqual(["sessionProjections", "sessionQuery", "tokenMeter"])
  })
})

describe("freehand preset", () => {
  it("mounts the agent entry with the plugin config", () => {
    const config = Config({ toolOutputMaxChars: 1000 })
    const definition = presetDefinition(config)
    expect(definition.id).toBe(PRESET_ID)
    expect(definition.name).toBe("Freehand")
    expect(definition.plugins[0]).toEqual({
      id: "agent",
      name: AGENT_ENTRY,
      config: { creator: false, freehand: config },
    })
    expect(AGENT_ENTRY).toBe("@loutres/dsh-plugin-freehand/agent")
  })

  it("mounts the same agent entry for the creator preset, marked as a creator", () => {
    const definition = creatorPresetDefinition(Config({}))
    expect(definition.plugins[0]).toEqual({
      id: "agent",
      name: AGENT_ENTRY,
      config: { creator: true, freehand: Config({}) },
    })
  })

  it("finds skills in the same places as the standard preset", () => {
    expect(presetDefinition(Config({})).plugins).toContainEqual({
      id: "skill-filesystem",
      name: "@deepseek-ai/dsh-skill-filesystem",
      config: {
        customSkillDirs: [
          {
            __jsExpr:
              "process.getBuiltinModule('node:path').join(process.getBuiltinModule('node:path').dirname(process.getBuiltinModule('node:module').createRequire(baseUrl).resolve('@deepseek-ai/dsh-agent-preset/package.json')), 'skills')",
          },
        ],
      },
    })
  })

  it("offers a manual /compact with automatic compaction turned off", () => {
    const definition = presetDefinition(Config({}))
    expect(definition.plugins).toContainEqual({
      id: "compaction",
      name: "cordis:group",
      group: true,
      isolate: { compaction: true },
      config: [
        {
          id: "compaction-basic",
          name: "@deepseek-ai/dsh-compaction-basic",
          config: { auto: false },
        },
        { id: "command-compact", name: "@deepseek-ai/dsh-command-compact" },
      ],
    })
  })
})
