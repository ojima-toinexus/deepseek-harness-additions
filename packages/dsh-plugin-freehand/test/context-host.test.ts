import type { Session, SessionEvent } from "@deepseek-ai/dsh-session"
import { describe, expect, it } from "vitest"
import { CONTEXT_SEQ_KEY } from "../src/core/context-view"
import { type ContextHostServices, wireContextView } from "../src/host/context-host"
import { contextSeqProjection } from "../src/host/context-seq"
import { type ContextReaderPorts, readContextView } from "../src/host/context-view"
import { assistant, call, system, text, tool, user } from "./nodes"
import { event, eventOf, fakeSession } from "./session-support"

const header = {} as never

describe("context sequence projection", () => {
  const { apply, init } = contextSeqProjection

  it("starts before the first event", () => {
    expect(contextSeqProjection.key).toBe(CONTEXT_SEQ_KEY)
    expect(init(header, 0 as never)).toBe(-1)
  })

  it("moves to every event that changes what the model receives", () => {
    const replaced = {
      ...event(9, "user/message", {}),
      surfaceOp: { op: "replace", startSeq: 2, endSeq: 4 },
    } as unknown as SessionEvent
    expect(apply(-1, event(3, "user/message", {}))).toBe(3)
    expect(apply(3, replaced)).toBe(9)
    expect(apply(9, event(10, "request/header", {}))).toBe(10)
    expect(apply(10, event(11, "image/offload", {}))).toBe(11)
  })

  it("keeps its value for other events", () => {
    const logOnly = {
      ...event(5, "turn/start", {}),
      surfaceOp: undefined,
    } as unknown as SessionEvent
    expect(apply(4, logOnly)).toBe(4)
  })

  it("sends its value to the client but not in session summaries", () => {
    expect(contextSeqProjection.wire.view(7)).toBe(7)
    expect(contextSeqProjection.wire.viewSchema.parse(7)).toBe(7)
    expect(contextSeqProjection.wire.summary).toBe(false)
  })
})

interface StoredOptions {
  readonly events: readonly SessionEvent[]
  readonly contextWindow: number | null
}

function ports(
  session: ReturnType<typeof fakeSession> | undefined,
  prices: [number, number][],
  stored: StoredOptions = { events: [], contextWindow: null },
): ContextReaderPorts {
  return {
    sessions: {
      get: (sessionId) =>
        session === undefined || sessionId !== "s1" ? undefined : (session as unknown as Session),
    },
    surfaceEvents: async () => stored.events,
    storedContextWindow: async () => stored.contextWindow,
    prices: () => prices.map(([seq, tokens]) => ({ seq, tokens })),
    estimate: () => 5,
    contextWindow: () => 128000,
    transcriptPath: (sessionId) => `/home/u/.dsh/freehand/${sessionId}/transcript.json`,
  }
}

describe("context view of a live session", () => {
  const nodes = [
    system(0, "prompt"),
    user(7, text("summary of the work so far")),
    assistant(8, call("c1", "ls")),
    tool(9, "c1", "a"),
  ]
  const replaced = {
    ...event(7, "user/message", nodes[1]?.message),
    surfaceOp: { op: "replace", startSeq: 1, endSeq: 6 },
  } as unknown as SessionEvent
  const session = fakeSession(nodes, [replaced])

  it("reads the surface with the token meter's node prices and marks replaced items", async () => {
    const view = await readContextView(
      ports(session, [
        [0, 40],
        [7, 30],
        [8, 20],
        [9, 10],
      ]),
      "s1",
    )
    expect(view.items.map((item) => [item.id, item.role, item.tokens, item.edited])).toEqual([
      [0, "system", 40, false],
      [7, "user", 30, true],
      [8, "assistant", 20, false],
      [9, "tool", 10, false],
    ])
    expect(view.totalTokens).toBe(100)
    expect(view.contextWindow).toBe(128000)
    expect(view.transcriptPath).toBe("/home/u/.dsh/freehand/s1/transcript.json")
  })

  it("fails when the token meter has no price for a node", async () => {
    await expect(readContextView(ports(session, [[0, 40]]), "s1")).rejects.toThrow(
      "the token meter has no price for surface node 7",
    )
  })
})

describe("context view of a stored session", () => {
  const stored = [
    eventOf(system(0, "prompt")),
    {
      ...event(7, "user/message", user(7, text("summary of the work so far")).message),
      surfaceOp: { op: "replace", startSeq: 1, endSeq: 6 },
    } as unknown as SessionEvent,
    eventOf(assistant(8, call("c1", "ls"))),
    eventOf(tool(9, "c1", "a")),
  ]

  it("reads the surface events and estimates the price of each node", async () => {
    const view = await readContextView(
      ports(undefined, [], { events: stored, contextWindow: 64000 }),
      "s1",
    )
    expect(view.items.map((item) => [item.id, item.role, item.tokens, item.edited])).toEqual([
      [0, "system", 5, false],
      [7, "user", 5, true],
      [8, "assistant", 5, false],
      [9, "tool", 5, false],
    ])
    expect(view.totalTokens).toBe(20)
    expect(view.contextWindow).toBe(64000)
    expect(view.transcriptPath).toBe("/home/u/.dsh/freehand/s1/transcript.json")
  })
})

describe("context view wiring", () => {
  it("registers the projection and serves a live session through the token meter", async () => {
    const registered: unknown[] = []
    const session = fakeSession([user(1, text("hi"))])
    const services: ContextHostServices = {
      sessionProjections: {
        register: async (definition) => {
          registered.push(definition)
        },
      },
      sessions: {
        get: (sessionId) => (sessionId === "s1" ? (session as unknown as Session) : undefined),
      },
      sessionQuery: {
        readSurface: async () => ({ events: [] }),
        observeSession: async () => {
          throw new Error("a live session needs no observation")
        },
      },
      tokenMeter: {
        measure: () => ({ nodes: [{ seq: 1, tokens: 12 }] }),
        estimateMessage: () => 0,
        contextPressure: () => ({ contextWindow: 64000 }),
      },
    }
    let served: ((sessionId: string) => Promise<unknown>) | undefined
    await wireContextView(services, "/home/u/.dsh/freehand", (api) => {
      served = api.view
    })
    expect(registered).toEqual([contextSeqProjection])
    expect(await served?.("s1")).toEqual({
      items: [
        {
          id: 1,
          role: "user",
          source: "user",
          toolCalls: 0,
          preview: "hi",
          images: 0,
          tokens: 12,
          edited: false,
        },
      ],
      totalTokens: 12,
      contextWindow: 64000,
      transcriptPath: "/home/u/.dsh/freehand/s1/transcript.json",
    })
  })

  it("serves a stored session through its surface events and observation", async () => {
    const services: ContextHostServices = {
      sessionProjections: { register: async () => {} },
      sessions: { get: () => undefined },
      sessionQuery: {
        readSurface: async () => ({ events: [eventOf(user(1, text("hi")))] }),
        observeSession: async () => ({
          projections: { values: { contextPressure: { contextWindow: 32000 } } },
          [Symbol.dispose]: () => {},
        }),
      },
      tokenMeter: {
        measure: () => ({ nodes: [] }),
        estimateMessage: () => 7,
        contextPressure: () => ({}),
      },
    }
    let served: ((sessionId: string) => Promise<unknown>) | undefined
    await wireContextView(services, "/home/u/.dsh/freehand", (api) => {
      served = api.view
    })
    expect(await served?.("s1")).toEqual({
      items: [
        {
          id: 1,
          role: "user",
          source: "user",
          toolCalls: 0,
          preview: "hi",
          images: 0,
          tokens: 7,
          edited: false,
        },
      ],
      totalTokens: 7,
      contextWindow: 32000,
      transcriptPath: "/home/u/.dsh/freehand/s1/transcript.json",
    })
  })

  it("leaves the window out when the token meter does not know it", async () => {
    const session = fakeSession([user(1, text("hi"))])
    let served: ((sessionId: string) => Promise<{ contextWindow: number | null }>) | undefined
    await wireContextView(
      {
        sessionProjections: { register: async () => {} },
        sessions: {
          get: (sessionId) => (sessionId === "s1" ? (session as unknown as Session) : undefined),
        },
        sessionQuery: {
          readSurface: async () => ({ events: [] }),
          observeSession: async () => {
            throw new Error("a live session needs no observation")
          },
        },
        tokenMeter: {
          measure: () => ({ nodes: [{ seq: 1, tokens: 1 }] }),
          estimateMessage: () => 0,
          contextPressure: () => ({}),
        },
      },
      "/r",
      (api) => {
        served = api.view
      },
    )
    expect((await served?.("s1"))?.contextWindow).toBeNull()
  })
})
