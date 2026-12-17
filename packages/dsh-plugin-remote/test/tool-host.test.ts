import type { Context } from "@deepseek-ai/cordis"
import type { ToolDefinition } from "@deepseek-ai/dsh-tools"
import { describe, expect, it } from "vitest"
import type { HostRuntime } from "../src/host/runtime"
import { registerTools } from "../src/host/tools/index"

const CONFIG = {
  sshPath: "ssh",
  controlPersistSeconds: 600,
  execTimeoutMs: 120_000,
  execMaxTimeoutMs: 600_000,
  maxOutputBytes: 200_000,
  blockedSshOptions: [],
  defaultPromptPattern: "\\$ $",
  sessionIdleMs: 60_000,
  sessionSendTimeoutMs: 30_000,
  maxSecretRetries: 3,
  serialReplayBytes: 65_536,
}

const HOST_MODES: Readonly<Record<string, ToolDefinition["host"]>> = {
  remote_exec: "explicit",
  remote_edit: "explicit",
  remote_read: "explicit",
  remote_serial_agents: "independent",
  remote_session_break: "explicit",
  remote_session_close: "explicit",
  remote_session_open: "explicit",
  remote_session_read: "explicit",
  remote_session_send: "explicit",
  remote_target_add: "explicit",
  remote_target_list: "independent",
  remote_target_remove: "explicit",
  remote_write: "explicit",
}

function registeredTools(): Map<string, ToolDefinition> {
  const tools = new Map<string, ToolDefinition>()
  const ctx = {
    tools: {
      register(definition: ToolDefinition) {
        tools.set(definition.name, definition)
        return () => {}
      },
    },
    logger: { warn: () => {}, error: () => {} },
  } as unknown as Context
  registerTools(ctx, { config: CONFIG } as unknown as HostRuntime)
  return tools
}

describe("remote tools", () => {
  it("registers every remote tool", () => {
    expect([...registeredTools().keys()].sort()).toEqual(Object.keys(HOST_MODES).sort())
  })

  it("names its own targets instead of the execution host", () => {
    const tools = registeredTools()
    for (const [name, mode] of Object.entries(HOST_MODES)) {
      expect([name, tools.get(name)?.host]).toEqual([name, mode])
    }
  })
})
