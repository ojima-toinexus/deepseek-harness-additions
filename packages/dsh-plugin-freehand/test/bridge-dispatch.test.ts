import type { Agent } from "@deepseek-ai/dsh-agent"
import type { ContentBlock, UserMessage } from "@deepseek-ai/dsh-llm"
import type { Session } from "@deepseek-ai/dsh-session"
import type {
  ToolDefinition,
  ToolExecutionInput,
  ToolExecutionResult,
  ToolRunContext,
} from "@deepseek-ai/dsh-tools"
import type {
  ScheduledToolDispatch,
  ScheduledToolPreparation,
} from "@deepseek-ai/dsh-tools/pipeline"
import { describe, expect, it } from "vitest"
import {
  type BridgeCallPorts,
  type BridgePipeline,
  type BridgeTools,
  createBridgeCall,
} from "../src/agent/bridge-dispatch"
import type { BridgeRequest } from "../src/core/bridge-protocol"

const TOOLS: ToolDefinition[] = [
  {
    name: "web_search",
    description: "Search the web.\nSecond line.",
    parameters: { type: "object", properties: { query: { type: "string" } } },
    output: {
      schema: { type: "object" },
      render: () => [{ type: "text", text: "" }],
    },
    execute: async () => ({}),
  },
  {
    name: "get_goal",
    description: "Read the current goal.",
    parameters: { type: "object" },
    output: {
      schema: { type: "object" },
      render: () => [{ type: "text", text: "" }],
    },
    execute: async () => ({}),
  },
]

const tools: BridgeTools = {
  all: () => [...TOOLS].sort((left, right) => left.name.localeCompare(right.name)),
  resolve: (name) => TOOLS.find((tool) => tool.name === name),
  mcpServers: () => [],
}

interface Recorded {
  readonly type: string
  readonly data: unknown
}

interface SetupOptions {
  readonly result?: ToolExecutionResult
  readonly prepare?: (input: ToolExecutionInput) => Promise<ScheduledToolPreparation>
  readonly logContent?: (dispatch: {
    name: string
    content: ContentBlock[]
  }) => Promise<ContentBlock[]>
  readonly writeOutput?: (index: number, text: string) => Promise<string>
  readonly maxTextChars?: number
  readonly tools?: BridgeTools
  readonly onPrepare?: (input: ToolExecutionInput) => void
}

function setup(options: SetupOptions = {}) {
  const events: Recorded[] = []
  const deferred: UserMessage[] = []
  const concluded: string[] = []
  const warnings: string[] = []
  const writes: { index: number; text: string }[] = []
  const result: ToolExecutionResult = options.result ?? {
    isError: false,
    value: null,
    content: [{ type: "text", text: "answer" }],
  }
  const pipeline: BridgePipeline = {
    prepare:
      options.prepare ??
      ((input) => {
        options.onPrepare?.(input)
        return Promise.resolve({
          kind: "dispatch",
          exec: execution(input),
        } as ScheduledToolPreparation)
      }),
    dispatch: () => Promise.resolve({ kind: "post-result", result } as ScheduledToolDispatch),
    complete: () => Promise.resolve(result),
  }
  const exec = execution({
    callId: "call_7",
    name: "bash",
    arguments: {},
    signal: new AbortController().signal,
  } as unknown as ToolExecutionInput)
  exec.deferContext = (context) => deferred.push(context)
  exec.concludeTurn = () => concluded.push(String(exec.callId))
  const ports: BridgeCallPorts = {
    pipeline,
    tools: options.tools ?? tools,
    session: {
      append: (type: string, data: unknown) => {
        events.push({ type, data })
        return []
      },
    } as unknown as Session,
    agent: { id: "s1" } as unknown as Agent,
    exec,
    logContent: (dispatch) =>
      options.logContent === undefined
        ? Promise.resolve(dispatch.content)
        : options.logContent(dispatch),
    imagePath: () => undefined,
    writeOutput: (index, text) => {
      writes.push({ index, text })
      return options.writeOutput?.(index, text) ?? Promise.resolve(`/out/${index}.txt`)
    },
    maxTextChars: options.maxTextChars ?? 1000,
    warn: (message) => warnings.push(message),
  }
  return {
    call: createBridgeCall(ports),
    events,
    deferred,
    concluded,
    warnings,
    writes,
    exec,
  }
}

function execution(input: ToolExecutionInput): ToolRunContext {
  return {
    ...input,
    rootCallId: input.rootCallId ?? input.callId,
    token: Symbol("token"),
    deferContext: () => {},
    concludeTurn: () => {},
  } as unknown as ToolRunContext
}

function request(name: string, body = "{}"): BridgeRequest {
  return { ticket: "t", op: "call", name, body }
}

describe("bridged list and schema", () => {
  it("lists the reachable tools with the first line of each description", async () => {
    const setupResult = setup()
    expect(
      await setupResult.call({ ticket: "t", op: "list", name: null, body: "" }, signal()),
    ).toEqual({
      ok: true,
      text: "get_goal  Read the current goal.\nweb_search  Search the web.",
    })
  })

  it("shows a tool with its description and input schema", async () => {
    const setupResult = setup()
    const reply = await setupResult.call(
      { ticket: "t", op: "schema", name: "web_search", body: "" },
      signal(),
    )
    expect(reply).toMatchObject({ ok: true })
    if (!reply.ok) throw new Error("expected a reply")
    expect(reply.text).toContain("web_search\nSearch the web.\nSecond line.")
    expect(reply.text).toContain('"properties": {\n    "query": {\n      "type": "string"')
  })

  it("refuses the schema of a tool it does not know", async () => {
    const setupResult = setup()
    expect(
      await setupResult.call(
        { ticket: "t", op: "schema", name: "remote_exec", body: "" },
        signal(),
      ),
    ).toEqual({ ok: false, code: 2, text: "not reachable through the tools bridge: remote_exec" })
    expect(setupResult.events).toEqual([])
  })
})

describe("bridged lookup", () => {
  it("looks tools up with the calling agent", async () => {
    const seen: unknown[] = []
    const recording: BridgeTools = {
      all: (scope) => {
        seen.push(scope)
        return []
      },
      resolve: () => undefined,
      mcpServers: () => [],
    }
    const setupResult = setup({ tools: recording })
    await setupResult.call({ ticket: "t", op: "list", name: null, body: "" }, signal())
    expect(seen).toEqual([{ id: "s1" }])
  })
})

describe("bridged call", () => {
  it("logs a start and a settle event with the sub-call id", async () => {
    const setupResult = setup()
    const reply = await setupResult.call(request("web_search", '{"query":"x"}'), signal())
    expect(reply).toEqual({ ok: true, text: "answer" })
    expect(setupResult.events).toEqual([
      {
        type: "tool/ptc-dispatch-start",
        data: {
          rootCallId: "call_7",
          parentCallId: "call_7",
          subCallId: "call_7:bridge:1",
          name: "web_search",
          arguments: { query: "x" },
        },
      },
      {
        type: "tool/ptc-dispatch",
        data: {
          rootCallId: "call_7",
          parentCallId: "call_7",
          subCallId: "call_7:bridge:1",
          name: "web_search",
          arguments: { query: "x" },
          isError: false,
          content: [{ type: "text", text: "answer" }],
        },
      },
    ])
  })

  it("passes the enclosing call token and target as the parent", async () => {
    const seen: ToolExecutionInput[] = []
    const setupResult = setup({ onPrepare: (input) => seen.push(input) })
    await setupResult.call(request("web_search"), signal())
    expect(seen[0]?.agent).toEqual({ id: "s1" })
    expect(seen[0]?.parent).toEqual({ token: setupResult.exec.token, host: undefined })
    expect(seen[0]?.toolStep).toBeUndefined()
  })

  it("numbers each call from the same bash call", async () => {
    const setupResult = setup()
    await setupResult.call(request("web_search"), signal())
    await setupResult.call(request("get_goal"), signal())
    const subCalls = setupResult.events
      .filter((event) => event.type === "tool/ptc-dispatch-start")
      .map((event) => (event.data as { subCallId: string }).subCallId)
    expect(subCalls).toEqual(["call_7:bridge:1", "call_7:bridge:2"])
  })

  it("copies the error identity and the presentation data", async () => {
    const setupResult = setup({
      result: {
        isError: true,
        error: { message: "no", info: { name: "GoalError", code: "GOAL_TOOL_BLOCK_THRESHOLD" } },
        content: [{ type: "text", text: "Error: no" }],
        meta: { kind: "x" },
      },
    })
    const reply = await setupResult.call(request("web_search"), signal())
    expect(reply).toEqual({ ok: false, code: 1, text: "Error: no" })
    const settle = setupResult.events[1]?.data as Record<string, unknown>
    expect(settle).toMatchObject({
      isError: true,
      error: { name: "GoalError", code: "GOAL_TOOL_BLOCK_THRESHOLD" },
      meta: { kind: "x" },
    })
  })

  it("uses the log content in the settle event and keeps the result for the model", async () => {
    const setupResult = setup({
      logContent: async () => [{ type: "text", text: "preview" }],
    })
    const reply = await setupResult.call(request("web_search"), signal())
    expect(reply).toEqual({ ok: true, text: "answer" })
    const settle = setupResult.events[1]?.data as { content: ContentBlock[] }
    expect(settle.content).toEqual([{ type: "text", text: "preview" }])
  })

  it("replaces the log content with a note when the log listener fails", async () => {
    const setupResult = setup({
      logContent: () => Promise.reject(new Error("spill unavailable")),
    })
    await setupResult.call(request("web_search"), signal())
    expect(setupResult.warnings).toEqual([
      "tools/ptc-dispatch-log failed for web_search: spill unavailable",
    ])
    const settle = setupResult.events[1]
    if (settle === undefined) throw new Error("expected a settle event")
    expect((settle.data as { content: ContentBlock[] }).content).toEqual([
      {
        type: "text",
        text: "the tool result was not saved to the session log: tools/ptc-dispatch-log failed: spill unavailable",
      },
    ])
  })

  it("forwards additional contexts and the turn conclusion", async () => {
    const context = { id: "m1" } as unknown as UserMessage
    const setupResult = setup({
      result: {
        isError: false,
        value: null,
        content: [{ type: "text", text: "ok" }],
        additionalContexts: [context],
        concludesTurn: true,
      },
    })
    await setupResult.call(request("web_search"), signal())
    expect(setupResult.deferred).toEqual([context])
    expect(setupResult.concluded).toEqual(["call_7"])
  })

  it("refuses a tool it does not know without logging", async () => {
    const setupResult = setup()
    expect(await setupResult.call(request("remote_exec"), signal())).toEqual({
      ok: false,
      code: 2,
      text: "not reachable through the tools bridge: remote_exec",
    })
    expect(setupResult.events).toEqual([])
  })

  it("refuses arguments that are not JSON without logging", async () => {
    const setupResult = setup()
    expect(await setupResult.call(request("web_search", "{oops"), signal())).toEqual({
      ok: false,
      code: 2,
      text: "the arguments of web_search must be one JSON value",
    })
    expect(setupResult.events).toEqual([])
  })

  it("reports a pipeline failure as a failed call and a warning", async () => {
    const setupResult = setup({
      prepare: () => Promise.reject(new Error("bad pipeline")),
    })
    const reply = await setupResult.call(request("web_search"), signal())
    expect(reply).toEqual({ ok: false, code: 1, text: "Error: bad pipeline" })
    expect(setupResult.warnings).toEqual(["the tools pipeline failed for web_search: bad pipeline"])
    expect(setupResult.events).toHaveLength(2)
  })

  it("saves a long result and names the file", async () => {
    const setupResult = setup({ maxTextChars: 4 })
    const reply = await setupResult.call(request("web_search"), signal())
    expect(reply).toEqual({
      ok: true,
      text: "answ\n…[result cut; full result: /out/1.txt]",
    })
    expect(setupResult.writes).toEqual([{ index: 1, text: "answer" }])
  })

  it("fails cleanly when the long result cannot be saved", async () => {
    const setupResult = setup({
      maxTextChars: 4,
      writeOutput: () => Promise.reject(new Error("disk full")),
    })
    expect(await setupResult.call(request("web_search"), signal())).toEqual({
      ok: false,
      code: 1,
      text: "the result is too long and could not be saved: disk full",
    })
    expect(setupResult.warnings).toEqual([
      "the long result of web_search could not be saved: disk full",
    ])
  })

  it("saves a long list and names the file", async () => {
    const setupResult = setup({ maxTextChars: 4 })
    const reply = await setupResult.call(
      { ticket: "t", op: "list", name: null, body: "" },
      signal(),
    )
    expect(reply.ok).toBe(true)
    if (!reply.ok) throw new Error("expected a reply")
    expect(reply.text).toContain("full result: /out/0.txt")
    expect(setupResult.writes[0]?.index).toBe(0)
  })
})

function signal(): AbortSignal {
  return new AbortController().signal
}
