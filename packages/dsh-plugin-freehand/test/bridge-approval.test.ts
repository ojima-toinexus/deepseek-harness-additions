import type { Agent } from "@deepseek-ai/dsh-agent"
import type { UserMessage } from "@deepseek-ai/dsh-llm"
import type { Session } from "@deepseek-ai/dsh-session"
import type { ToolDefinition, ToolRunContext } from "@deepseek-ai/dsh-tools"
import { ToolExecutionPipeline } from "@deepseek-ai/dsh-tools/pipeline"
import { describe, expect, it } from "vitest"
import {
  type BridgeCallPorts,
  type BridgeTools,
  createBridgeCall,
} from "../src/agent/bridge-dispatch"

interface ApprovalRequest {
  readonly agent: Agent
  readonly toolName: string
  readonly callId: string
  readonly reason?: string
  readonly signal?: AbortSignal
}

type Outcome = "allowed-once" | "rejected" | "cancelled" | "unavailable"

interface SetupOptions {
  readonly outcome: Outcome
  readonly withApproval?: boolean
}

function setup(options: SetupOptions) {
  const events: { type: string; data: unknown }[] = []
  const approvals: ApprovalRequest[] = []
  const guardChecks: string[] = []
  const bodies: AbortSignal[] = []
  const postExecuted: string[] = []
  const listener = new Map<string, ((...args: never[]) => unknown)[]>()
  const on = (event: string, handler: (...args: never[]) => unknown) => {
    listener.set(event, [...(listener.get(event) ?? []), handler])
  }
  on("tools/pre-execute", (async () => ({ kind: "ask", reason: "needs approval" })) as never)
  on("tools/post-execute", (async (
    exec: { name: string },
    _result: unknown,
    next: () => Promise<unknown>,
  ) => {
    postExecuted.push(exec.name)
    return next()
  }) as never)
  const definition: ToolDefinition = {
    name: "web_search",
    description: "Search the web.",
    parameters: { type: "object" },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: { ok: { type: "boolean" } },
      },
      render: () => [{ type: "text", text: "searched" }],
    },
    execute: async (_args, exec) => {
      bodies.push(exec.signal)
      return { ok: true }
    },
  }
  const tools = Object.assign(Object.create(null), {
    executable: () => definition,
    checkGuards: (exec: { name: string }) => {
      guardChecks.push(exec.name)
      return undefined
    },
  })
  const ctx = {
    tools,
    get: (name: string) => (name === "approval" ? approvalService : undefined),
    waterfall: async (_carrier: unknown, event: string, ...rest: unknown[]): Promise<unknown> => {
      const next = rest.pop() as () => Promise<unknown>
      let run = next
      for (const handler of [...(listener.get(event) ?? [])].reverse()) {
        const inner = run
        run = () => Promise.resolve((handler as (...args: unknown[]) => unknown)(...rest, inner))
      }
      return run()
    },
    logger: { warn: () => {} },
    events: { dispatch: () => [] },
  }
  const approvalService =
    options.withApproval === false
      ? undefined
      : {
          request: async (request: ApprovalRequest): Promise<Outcome> => {
            approvals.push(request)
            if (options.outcome === "cancelled" && request.signal !== undefined) {
              await new Promise<void>((resolve) => {
                request.signal?.addEventListener("abort", () => resolve(), { once: true })
              })
            }
            return options.outcome
          },
        }
  const pipeline = new ToolExecutionPipeline(ctx as never, {
    get: () => definition,
  })
  const bridgeTools: BridgeTools = {
    all: () => [definition],
    resolve: (name) => (name === definition.name ? definition : undefined),
    mcpServers: () => [],
  }
  const exec = {
    callId: "call_7",
    rootCallId: "call_7",
    name: "bash",
    arguments: {},
    token: Symbol("token"),
    host: undefined,
    deferContext: (_context: UserMessage) => {},
    concludeTurn: () => {},
  } as unknown as ToolRunContext
  const ports: BridgeCallPorts = {
    pipeline,
    tools: bridgeTools,
    session: {
      append: (type: string, data: unknown) => {
        events.push({ type, data })
        return []
      },
    } as unknown as Session,
    agent: { id: "s1" } as unknown as Agent,
    exec,
    logContent: (dispatch) => Promise.resolve(dispatch.content),
    imagePath: () => undefined,
    writeOutput: () => Promise.resolve("/out.txt"),
    maxTextChars: 1000,
    warn: () => {},
  }
  return {
    call: createBridgeCall(ports),
    events,
    approvals,
    guardChecks,
    bodies,
    postExecuted,
  }
}

const request = { ticket: "t", op: "call", name: "web_search", body: "{}" } as const

describe("bridged calls go through the real tool pipeline", () => {
  it("asks the approval service with the live agent and the bridged call id", async () => {
    const setupResult = setup({ outcome: "allowed-once" })
    const reply = await setupResult.call({ ...request }, new AbortController().signal)
    expect(reply).toEqual({ ok: true, text: "searched" })
    expect(setupResult.approvals).toHaveLength(1)
    expect(setupResult.approvals[0]).toMatchObject({
      agent: { id: "s1" },
      toolName: "web_search",
      callId: "call_7:bridge:1",
      reason: "needs approval",
    })
    expect(setupResult.approvals[0]?.signal).toBeInstanceOf(AbortSignal)
    expect(setupResult.bodies).toHaveLength(1)
    expect(setupResult.guardChecks).toEqual(["web_search"])
    expect(setupResult.postExecuted).toEqual(["web_search"])
  })

  it("runs the tool body only after the person allows the call", async () => {
    const setupResult = setup({ outcome: "allowed-once" })
    await setupResult.call({ ...request }, new AbortController().signal)
    expect(setupResult.bodies).toHaveLength(1)
  })

  it("refuses the bridged call when the person rejects it", async () => {
    const setupResult = setup({ outcome: "rejected" })
    const reply = await setupResult.call({ ...request }, new AbortController().signal)
    expect(reply).toEqual({
      ok: false,
      code: 1,
      text: 'Error: the user rejected tool "web_search"',
    })
    expect(setupResult.bodies).toEqual([])
    expect(setupResult.guardChecks).toEqual([])
    expect(setupResult.events.map((event) => event.type)).toEqual([
      "tool/ptc-dispatch-start",
      "tool/ptc-dispatch",
    ])
  })

  it("fails closed when no approval channel exists", async () => {
    const setupResult = setup({ outcome: "unavailable", withApproval: false })
    const reply = await setupResult.call({ ...request }, new AbortController().signal)
    expect(reply.ok).toBe(false)
    if (reply.ok) throw new Error("expected a failure")
    expect(reply.text).toBe("Error: needs approval")
    expect(setupResult.bodies).toEqual([])
    const settle = setupResult.events[1]?.data as { error?: { code: string } }
    expect(settle.error?.code).toBe("APPROVAL_UNAVAILABLE")
  })

  it("cancels the pending question and the call when the bash call is aborted", async () => {
    const setupResult = setup({ outcome: "cancelled" })
    const controller = new AbortController()
    const pending = setupResult.call({ ...request }, controller.signal)
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(setupResult.approvals).toHaveLength(1)
    controller.abort(new Error("bash call cancelled"))
    const reply = await pending
    expect(reply).toEqual({
      ok: false,
      code: 1,
      text: "Error: tool call aborted before dispatch",
    })
    expect(setupResult.bodies).toEqual([])
  })
})
