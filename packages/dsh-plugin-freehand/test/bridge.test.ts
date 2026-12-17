import { mkdtemp, readFile, rm } from "node:fs/promises"
import { connect, type Socket } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Agent } from "@deepseek-ai/dsh-agent"
import type { UserMessage } from "@deepseek-ai/dsh-llm"
import type { Session } from "@deepseek-ai/dsh-session"
import type { ToolDefinition, ToolExecutionResult, ToolRunContext } from "@deepseek-ai/dsh-tools"
import type {
  ScheduledToolDispatch,
  ScheduledToolPreparation,
} from "@deepseek-ai/dsh-tools/pipeline"
import { afterEach, describe, expect, it } from "vitest"
import { type Bridge, createBridge } from "../src/agent/bridge"
import { ownFiles } from "../src/agent/own-files"
import type { BridgeOptions } from "../src/config"

const scope = {}
const presetTool = definition("read", "Read a file.")
const globalTool = definition("mcp__cosense__search_pages", "Search the pages.")
const otherPresetTool = definition("remote_exec", "Run on another machine.")

function definition(name: string, description: string): ToolDefinition {
  return {
    name,
    description,
    parameters: { type: "object" },
    output: { schema: { type: "object" }, render: () => [{ type: "text", text: name }] },
    execute: async () => ({}),
  }
}

const allTools = [presetTool, globalTool, otherPresetTool]

const bindings = {
  bindings: () => allTools,
  binding: (name: string) => allTools.find((tool) => tool.name === name),
}

const pipeline = {
  prepare: (input: { callId: string }) =>
    Promise.resolve({
      kind: "dispatch",
      exec: {
        ...input,
        rootCallId: input.callId,
        token: Symbol("t"),
        deferContext: () => {},
        concludeTurn: () => {},
      },
    } as unknown as ScheduledToolPreparation),
  dispatch: () =>
    Promise.resolve({
      kind: "post-result",
      result: {
        isError: false,
        value: null,
        content: [{ type: "text", text: "from the tool" }],
      } as ToolExecutionResult,
    } as ScheduledToolDispatch),
  complete: (_exec: ToolRunContext, outcome: ScheduledToolDispatch) =>
    Promise.resolve(outcome.result),
}

const config: BridgeOptions = {
  enabled: true,
  deny: ["remote_*"],
  maxRequestBytes: 100000,
  maxTextChars: 10000,
  maxQueuePerCall: 4,
  maxConnections: 16,
  requestTimeoutMs: 30000,
}

function setup() {
  const appended: { type: string; data: unknown }[] = []
  const deferred: UserMessage[] = []
  const agent = {
    id: "s1",
    session: {
      id: "s1",
      append: (type: string, data: unknown) => {
        appended.push({ type, data })
        return []
      },
    } as unknown as Session,
  } as unknown as Agent
  const exec = {
    callId: "call_1",
    rootCallId: "call_1",
    name: "bash",
    arguments: {},
    token: Symbol("bash"),
    host: undefined,
    deferContext: (message: UserMessage) => deferred.push(message),
    concludeTurn: () => {},
    signal: new AbortController().signal,
  } as unknown as ToolRunContext
  return { agent, exec, appended, deferred }
}

async function call(url: string, text: string): Promise<string> {
  const [host, port] = url.split(":") as [string, string]
  return new Promise((resolve, reject) => {
    const socket: Socket = connect(Number(port), host)
    let reply = ""
    socket.setEncoding("utf8")
    socket.on("connect", () => socket.write(text))
    socket.on("data", (chunk: string) => {
      reply += chunk
    })
    socket.on("end", () => resolve(reply))
    socket.on("error", reject)
  })
}

function frame(ticket: string, op: string, name?: string, body = "{}"): string {
  const head = ["freehand-tools 1", `ticket: ${ticket}`, `op: ${op}`]
  if (name !== undefined) head.push(`name: ${name}`)
  if (op === "call") head.push(`length: ${Buffer.byteLength(body)}`)
  return `${head.join("\n")}\n\n${op === "call" ? body : ""}`
}

describe("bridge", () => {
  let directory: string | undefined
  let bridge: Bridge | undefined

  afterEach(async () => {
    if (directory !== undefined) await rm(directory, { recursive: true, force: true })
    directory = undefined
    bridge = undefined
    initiators.length = 0
  })

  const initiators: Agent[] = []

  async function start(overrides: Partial<BridgeOptions> = {}) {
    directory = await mkdtemp(join(tmpdir(), "freehand-bridge-"))
    bridge = await createBridge({
      root: join(directory, "freehand"),
      own: ownFiles(join(directory, "freehand")),
      bindings,
      pipeline,
      config: { ...config, ...overrides },
      now: Date.now,
      imagePath: () => undefined,
      logContent: (_agent, dispatch) => Promise.resolve(dispatch.content),
      withInitiator: (agent, operation) => {
        initiators.push(agent)
        return operation()
      },
      warn: () => {},
    })
    return bridge
  }

  it("writes the client script and tells the model how to reach the tools", async () => {
    const host = await start()
    expect(directory).toBeDefined()
    const script = await readFile(
      join(directory as string, "freehand", ".bridge", "bin", "freehand-tools"),
      "utf8",
    )
    expect(script.startsWith("#!/bin/bash")).toBe(true)
    const note = host.note(scope)
    expect(note).toContain("<tools>")
    expect(note).toContain("freehand-tools call <tool>")
    expect(note).toContain("- MCP server: cosense")
    expect(note).not.toContain("remote_exec")
  })

  it("closes the note when no tool is reachable", async () => {
    const host = await start({ deny: ["*"] })
    expect(host.note(scope)).toBeNull()
  })

  it("gives each call its own port, ticket and PATH", async () => {
    const host = await start()
    const first = await host.open(setup().agent, setup().exec)
    const second = await host.open(setup().agent, setup().exec)
    expect(first.env.FREEHAND_TOOLS_URL).not.toBe(second.env.FREEHAND_TOOLS_URL)
    expect(first.env.FREEHAND_TOOLS_TICKET).toMatch(/^[0-9a-f]{64}$/)
    expect(first.env.FREEHAND_TOOLS_TICKET).not.toBe(second.env.FREEHAND_TOOLS_TICKET)
    expect(first.env.PATH).toContain(".bridge/bin:")
    await first.close(Date.now() + 1000)
    await second.close(Date.now() + 1000)
  })

  it("answers list, schema and call from the open bridge", async () => {
    const host = await start()
    const callState = setup()
    const open = await host.open(callState.agent, callState.exec)
    expect(
      await call(open.env.FREEHAND_TOOLS_URL, frame(open.env.FREEHAND_TOOLS_TICKET, "list")),
    ).toBe("#ok\nmcp__cosense__search_pages  Search the pages.\nread  Read a file.\n")
    expect(
      await call(
        open.env.FREEHAND_TOOLS_URL,
        frame(open.env.FREEHAND_TOOLS_TICKET, "schema", "read"),
      ),
    ).toContain("#ok\nread\nRead a file.")
    expect(
      await call(
        open.env.FREEHAND_TOOLS_URL,
        frame(open.env.FREEHAND_TOOLS_TICKET, "call", "read"),
      ),
    ).toBe("#ok\nfrom the tool\n")
    expect(callState.appended.map((event) => event.type)).toEqual([
      "tool/ptc-dispatch-start",
      "tool/ptc-dispatch",
    ])
    await open.close(Date.now() + 1000)
  })

  it("runs a bridged call inside the initiator boundary of the bash call", async () => {
    const host = await start()
    const callState = setup()
    const open = await host.open(callState.agent, callState.exec)
    await call(open.env.FREEHAND_TOOLS_URL, frame(open.env.FREEHAND_TOOLS_TICKET, "call", "read"))
    expect(initiators).toEqual([callState.agent])
    await open.close(Date.now() + 1000)
  })

  it("refuses the tools of a finished command", async () => {
    const host = await start()
    const open = await host.open(setup().agent, setup().exec)
    const url = open.env.FREEHAND_TOOLS_URL
    await open.close(Date.now() + 1000)
    await expect(call(url, frame(open.env.FREEHAND_TOOLS_TICKET, "list"))).rejects.toThrow()
  })

  it("does not offer a denied tool", async () => {
    const host = await start()
    const open = await host.open(setup().agent, setup().exec)
    const reply = await call(
      open.env.FREEHAND_TOOLS_URL,
      frame(open.env.FREEHAND_TOOLS_TICKET, "call", "remote_exec"),
    )
    expect(reply).toBe("#fail 2\nnot reachable through the tools bridge: remote_exec\n")
    await open.close(Date.now() + 1000)
  })

  it("fails to start when the client script cannot be written", async () => {
    directory = await mkdtemp(join(tmpdir(), "freehand-bridge-"))
    const own = ownFiles(join(directory, "freehand"))
    await expect(
      createBridge({
        root: join(directory, "freehand"),
        own: {
          ...own,
          writeExecutable: () => Promise.reject(new Error("read-only home")),
        },
        bindings,
        pipeline,
        config,
        now: Date.now,
        imagePath: () => undefined,
        logContent: (_agent, dispatch) => Promise.resolve(dispatch.content),
        withInitiator: (_agent, operation) => operation(),
        warn: () => {},
      }),
    ).rejects.toThrow("read-only home")
  })
})
