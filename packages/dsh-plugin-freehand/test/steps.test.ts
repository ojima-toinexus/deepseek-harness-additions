import type { PreStepDecision } from "@deepseek-ai/dsh-agent"
import type { UserMessage } from "@deepseek-ai/dsh-llm"
import { describe, expect, it } from "vitest"
import { createStepFilter } from "../src/agent/steps"
import { Config } from "../src/config"

function message(kind: string, value = kind): UserMessage {
  return {
    id: value,
    role: "user",
    content: [{ type: "text", text: value }],
    source: { kind },
  } as unknown as UserMessage
}

const CONTEXT = message("freehand-context", "context block")

function setup(
  surface: number[],
  synced: UserMessage[] = [],
  progress: UserMessage | null = null,
  interrupted: UserMessage | null = null,
) {
  const asked: unknown[] = []
  const syncs: unknown[] = []
  const filter = createStepFilter({
    syncTranscript: async (agent, signal) => {
      syncs.push([agent, signal])
      return synced
    },
    droppedSources: new Set(["repeat-tool-reminder"]),
    contextMessage: async (agent, signal) => {
      asked.push([agent, signal])
      return CONTEXT
    },
    interruptMessage: async () => interrupted,
    progressMessage: async () => progress,
  })
  const agent = { session: { surface: { nodes: surface } } }
  const signal = new AbortController().signal
  const payload = { agent, signal, step: 1, turn: 1 } as never
  return { filter, asked, syncs, payload, agent, signal }
}

describe("step filter", () => {
  it("drops the configured reminders from the decision of the inner listeners", async () => {
    const { filter, payload } = setup([0, 1])
    const decision = await filter(
      payload,
      async (): Promise<PreStepDecision> => ({
        kind: "enter",
        messages: [message("user"), message("repeat-tool-reminder"), message("goal")],
      }),
    )
    expect(decision).toEqual({ kind: "enter", messages: [message("user"), message("goal")] })
  })

  it("drops every default host notice of the preset", async () => {
    const filter = createStepFilter({
      syncTranscript: async () => [],
      droppedSources: new Set(Config({}).droppedReminderSources),
      contextMessage: async () => CONTEXT,
      interruptMessage: async () => null,
      progressMessage: async () => null,
    })
    const signal = new AbortController().signal
    const decision = await filter(
      { agent: { session: { surface: { nodes: [0] } } }, signal } as never,
      async () => ({
        kind: "enter",
        messages: [
          message("user"),
          message("repeat-tool-reminder"),
          message("skill-catalog"),
          message("tool-jobs"),
          message("subagent-settled"),
          message("skill-invocation"),
          message("agent-message"),
          message("goal"),
          message("tool-goal"),
          message("ptc-mode"),
        ],
      }),
    )
    expect(decision).toEqual({
      kind: "enter",
      messages: [
        message("user"),
        message("skill-invocation"),
        message("agent-message"),
        message("goal"),
        message("tool-goal"),
        message("ptc-mode"),
      ],
    })
  })

  it("keeps the other fields of the decision", async () => {
    const { filter, payload } = setup([0])
    const decision = await filter(
      payload,
      async (): Promise<PreStepDecision> => ({
        kind: "enter",
        messages: [],
        startsRequestSeries: true,
      }),
    )
    expect(decision).toEqual({ kind: "enter", messages: [], startsRequestSeries: true })
  })

  it("passes a rejection through and syncs nothing", async () => {
    const { filter, payload, asked, syncs } = setup([])
    expect(await filter(payload, async () => ({ kind: "reject" }))).toEqual({ kind: "reject" })
    expect(asked).toEqual([])
    expect(syncs).toEqual([])
  })

  it("syncs transcript.json and puts its messages before the step's messages", async () => {
    const note = message(
      "freehand-edit",
      "[harness] loaded your edited transcript.json (3 -> 1 items).",
    )
    const { filter, payload, syncs, agent, signal } = setup([0, 1], [note])
    const decision = await filter(
      payload,
      async (): Promise<PreStepDecision> => ({
        kind: "enter",
        messages: [message("user", "next")],
      }),
    )
    expect(decision).toEqual({ kind: "enter", messages: [note, message("user", "next")] })
    expect(syncs).toEqual([[agent, signal]])
  })

  it("puts the interrupt note before the step's messages", async () => {
    const note = message("freehand-note", "[harness] the user interrupted your previous turn.")
    const { filter, payload } = setup([0, 1], [], null, note)
    const decision = await filter(
      payload,
      async (): Promise<PreStepDecision> => ({
        kind: "enter",
        messages: [message("user", "next")],
      }),
    )
    expect(decision).toEqual({ kind: "enter", messages: [note, message("user", "next")] })
  })

  it("puts the progress reminder after the step's messages", async () => {
    const reminder = message("freehand-progress")
    const { filter, payload } = setup([0, 1], [], reminder)
    const decision = await filter(
      payload,
      async (): Promise<PreStepDecision> => ({
        kind: "enter",
        messages: [message("user", "next")],
      }),
    )
    expect(decision).toEqual({ kind: "enter", messages: [message("user", "next"), reminder] })
  })

  it("puts the context block before the first step's messages of an empty session", async () => {
    const { filter, payload, asked, agent, signal } = setup([])
    const decision = await filter(
      payload,
      async (): Promise<PreStepDecision> => ({
        kind: "enter",
        messages: [message("user", "task")],
      }),
    )
    expect(decision).toEqual({ kind: "enter", messages: [CONTEXT, message("user", "task")] })
    expect(asked).toEqual([[agent, signal]])
  })
})
