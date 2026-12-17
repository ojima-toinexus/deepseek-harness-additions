import { Context } from "@deepseek-ai/cordis"
import {
  createAssistantMessage,
  createSystemMessage,
  createToolResultMessage,
  createUserMessage,
  type Message,
  ToolCallId,
} from "@deepseek-ai/dsh-llm"
import { SessionId } from "@deepseek-ai/dsh-session"
import SessionData from "@deepseek-ai/dsh-session-data-persisted"
import { Session } from "@deepseek-ai/dsh-session-store"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { cliffThreshold } from "../src/cliff"
import { installCliff } from "../src/cliff-host"

const append = { surfaceOp: "append" } as const
function appendStep(
  session: Session,
  step: number,
  output: string,
  betweenCallAndResult?: () => void,
) {
  const callId = ToolCallId(`call-${step}`)
  const message = createAssistantMessage({
    source: { provider: "test", model: "fixture" },
    content: [
      { type: "reasoning", text: `thought ${step}` },
      { type: "tool-call", name: "read", id: callId, arguments: JSON.stringify({ step }) },
    ],
  })
  session.append("assistant/message", { turn: 1, step, message, stream: [] }, append)
  betweenCallAndResult?.()
  const result = createToolResultMessage({
    callId,
    content: [{ type: "text", text: output }],
    isError: false,
  })
  session.append("tool/result", { turn: 1, step, message: result }, append)
}

const context = new Context()
beforeAll(async () => {
  // Without a persistence backend the session log stays in memory.
  await context.plugin(SessionData)
})
afterAll(async () => {
  await context.fiber.dispose()
})

async function conversation(id: string) {
  const data = await context.sessionData.create(SessionId(id))
  const session = Session.fromData(data, { mode: "create" })
  session.append("turn/start", { turn: 1 })
  session.append(
    "system/message",
    { turn: 1, step: 1, message: createSystemMessage("instructions") },
    append,
  )
  session.append(
    "user/message",
    createUserMessage({
      source: { kind: "user" },
      content: [{ type: "text", text: "the initial task" }],
    }),
    append,
  )
  for (let step = 1; step <= 6; step++)
    appendStep(session, step, step === 1 ? "x".repeat(12000) : `result ${step}`)
  return session
}

function harness() {
  let enabled = false
  let totalTokens = 200_001
  type Payload = {
    agent: { session: Session }
    turn: number
    step: number
    signal: AbortSignal
    failure: { code: string }
  }
  type Hook = (p: Payload, next: () => Promise<unknown>) => Promise<unknown>
  const listeners = new Map<string, Hook>()
  const agents = new WeakMap<Session, Payload["agent"]>()
  const estimate = (message: Message) => Math.ceil(JSON.stringify(message.content).length / 4)
  const warn = vi.fn()
  const ctx = {
    logger: { warn },
    on: (name: string, hook: Hook) => listeners.set(name, hook),
    tokenMeter: {
      estimateMessage: estimate,
      contextPressure: () => ({ contextWindow: 1_000_000 }),
      measure: (s: Session) => ({
        totalTokens,
        nodes: s.surface.nodes.map((seq) => {
          const event = s.eventAt(seq)
          if (!event) throw new Error("Surface event missing")
          const message = s.deriveEventMessage(event)
          const tokens = message ? estimate(message) : 0
          return { seq, tokens, heuristicTokens: tokens }
        }),
      }),
    },
  }
  installCliff(ctx as unknown as Context, () => enabled)
  const run = (session: Session, event = "agent/pre-step") => {
    const listener = listeners.get(event)
    if (!listener) throw new Error("Missing lifecycle hook")
    const agent = agents.get(session) ?? { session }
    agents.set(session, agent)
    return listener(
      {
        agent,
        turn: 1,
        step: 7,
        signal: new AbortController().signal,
        failure: { code: "CONTEXT_WINDOW_EXCEEDED" },
      },
      async () => "next",
    )
  }
  return {
    run,
    warn,
    enable: (v: boolean) => {
      enabled = v
    },
    pressure: (v: number) => {
      totalTokens = v
    },
  }
}

describe("profile-wide Cliff Auto Compaction", () => {
  it("gates existing and new sessions by the live flag and token threshold, and restores the checkpoint on replay", async () => {
    const h = harness()
    const a = await conversation("a")
    const b = await conversation("b")
    const old = [...a.surface.nodes]
    await h.run(a)
    expect(a.surface.nodes).toEqual(old)
    h.enable(true)
    h.pressure(100)
    await h.run(a)
    expect(a.surface.nodes).toEqual(old)
    h.pressure(250_000)
    await h.run(a)
    expect(h.warn.mock.calls).toEqual([])
    expect(a.surface.nodes).toHaveLength(9)
    expect(a.surface.nodes.slice(0, 2)).toEqual(old.slice(0, 2))
    expect(a.surface.nodes.slice(-6)).toEqual(old.slice(-6))
    const checkpoint = a.eventAt(a.surface.nodes[2])
    expect(checkpoint?.type).toBe("user/message")
    const text = JSON.stringify(checkpoint?.data)
    expect(text).toContain("thought 1")
    expect(text).toContain("result 2")
    expect(text).not.toContain("x".repeat(501))
    const data = await context.sessionData.create(a.header, { seed: await a.readEvents() })
    const replay = Session.fromData(data, { mode: "restore" })
    expect(replay.surface.nodes).toEqual(a.surface.nodes)
    await h.run(b)
    expect(b.surface.nodes).toHaveLength(9)
    const c = await conversation("c")
    await h.run(c)
    expect(c.surface.nodes).toHaveLength(9)
    h.enable(false)
    const d = await conversation("d")
    await h.run(d)
    expect(d.surface.nodes).toHaveLength(old.length)
  })
  it("drops the old Cliff excerpt on a later cut and preserves the original log", async () => {
    const h = harness()
    const s = await conversation("again")
    h.enable(true)
    await h.run(s)
    appendStep(s, 7, "y".repeat(12000))
    for (let i = 8; i <= 10; i++) appendStep(s, i, `latest observation ${i}`)
    await h.run(s)
    expect(h.warn.mock.calls).toEqual([])
    expect(s.surface.nodes).toHaveLength(9)
    const newest = JSON.stringify(s.eventAt(s.surface.nodes[2])?.data)
    expect(newest).toContain("thought 7")
    expect(newest).not.toContain("thought 1")
    expect(JSON.stringify(s.snapshotEvents())).toContain("x".repeat(501))
  })
  it("keeps an entire tool call when a system update separates it from its result", async () => {
    const h = harness()
    const s = await conversation("protected-pair")
    appendStep(s, 7, "protected".repeat(2500), () => {
      s.append(
        "system/message",
        { turn: 1, step: 7, message: createSystemMessage("updated instructions") },
        append,
      )
    })
    const pairAndUpdate = s.surface.nodes.slice(-3)
    for (let step = 8; step <= 10; step++) appendStep(s, step, "recent result")
    h.enable(true)
    await h.run(s)
    expect(h.warn.mock.calls).toEqual([])
    expect(s.surface.nodes.slice(3, 6)).toEqual(pairAndUpdate)
    expect(s.surface.nodes).toHaveLength(12)
  })
  it("recovers an actual overflow below the predicted threshold only when enabled", async () => {
    const h = harness()
    h.pressure(100)
    const s = await conversation("overflow")
    expect(await h.run(s, "agent/request-error")).toBe("next")
    h.enable(true)
    expect(await h.run(s, "agent/request-error")).toEqual({ kind: "retry" })
    appendStep(s, 7, "y".repeat(12000))
    for (let step = 8; step <= 10; step++) appendStep(s, step, "latest observation")
    const beforeRetry = [...s.surface.nodes]
    expect(await h.run(s, "agent/request-error")).toBe("next")
    expect(s.surface.nodes).toEqual(beforeRetry)
    expect(h.warn.mock.calls).toEqual([])
    expect(cliffThreshold(200_000)).toBe(100_000)
  })
})
