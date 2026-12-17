import type { SessionEvent } from "@deepseek-ai/dsh-session"
import { describe, expect, it } from "vitest"
import { replyEventOf } from "../src/agent/replies"
import {
  CUT_OFF_NOTE,
  emptyReplies,
  foldReplies,
  INTERRUPT_NOTE,
  INTERRUPTED_RESULT,
} from "../src/core/replies"
import { event } from "./session-support"

function finish(kind: string) {
  return { type: "chunk", time: 2000, chunk: { type: "finish", reason: { kind } } }
}

function reply(seq: number, kind = "stop"): SessionEvent {
  return event(seq, "assistant/message", {
    turn: 1,
    step: 1,
    message: {
      id: "a",
      role: "assistant",
      content: [{ type: "text", text: "Working on it." }],
      source: { kind: "model", provider: "deepseek", model: "deepseek-chat" },
    },
    stream: [finish(kind)],
  })
}

describe("a reply cut off by the output limit", () => {
  it("keeps Freehand's note words", () => {
    expect(CUT_OFF_NOTE).toBe('[harness] the model response was cut off: {"reason": "max-tokens"}')
  })

  it("marks the turn as cut off only for the output limit", () => {
    expect(foldReplies(emptyReplies(), { kind: "reply", cutOff: true })).toEqual({
      previousTurnEndedByUser: false,
      cutOff: true,
    })
    expect(foldReplies(emptyReplies(), { kind: "reply", cutOff: false })).toEqual({
      previousTurnEndedByUser: false,
      cutOff: false,
    })
  })

  it("starts a turn without a cut-off reply", () => {
    const cut = foldReplies(emptyReplies(), { kind: "reply", cutOff: true })
    expect(foldReplies(cut, { kind: "turn-start" })).toEqual({
      previousTurnEndedByUser: false,
      cutOff: false,
    })
  })

  it("reads the finish reason from the model stream", () => {
    expect(replyEventOf(reply(1, "max-tokens"))).toEqual({ kind: "reply", cutOff: true })
    expect(replyEventOf(reply(2, "stop"))).toEqual({ kind: "reply", cutOff: false })
    expect(replyEventOf(reply(3, "tool-calls"))).toEqual({ kind: "reply", cutOff: false })
  })

  it("starts a turn as a fresh fact", () => {
    expect(replyEventOf(event(4, "turn/start", { turn: 2 }))).toEqual({ kind: "turn-start" })
  })

  it("ignores every other event", () => {
    expect(replyEventOf(event(5, "assistant/attempt", { turn: 1, step: 1, stream: [] }))).toBeNull()
  })
})

describe("a turn the person interrupted", () => {
  it("keeps Freehand's note and result words", () => {
    expect(INTERRUPT_NOTE).toBe("[harness] the user interrupted your previous turn.")
    expect(INTERRUPTED_RESULT).toBe("[interrupted by the user before this finished]")
  })

  it("remembers the person's interruption for the next turn", () => {
    const state = foldReplies(emptyReplies(), { kind: "turn-end", abortedByUser: true })
    expect(state).toEqual({ previousTurnEndedByUser: true, cutOff: false })
    expect(foldReplies(state, { kind: "turn-start" })).toEqual({
      previousTurnEndedByUser: true,
      cutOff: false,
    })
  })

  it("forgets it after a turn that ended in another way", () => {
    const interrupted = foldReplies(emptyReplies(), { kind: "turn-end", abortedByUser: true })
    const started = foldReplies(interrupted, { kind: "turn-start" })
    expect(foldReplies(started, { kind: "turn-end", abortedByUser: false })).toEqual({
      previousTurnEndedByUser: false,
      cutOff: false,
    })
  })

  it("reads the turn end reason of DSH", () => {
    expect(
      replyEventOf(
        event(6, "turn/end", {
          turn: 1,
          reason: { kind: "aborted", reason: { kind: "user" } },
        }),
      ),
    ).toEqual({ kind: "turn-end", abortedByUser: true })
    expect(
      replyEventOf(
        event(7, "turn/end", {
          turn: 1,
          reason: { kind: "aborted", reason: { kind: "disposed" } },
        }),
      ),
    ).toEqual({ kind: "turn-end", abortedByUser: false })
    expect(replyEventOf(event(8, "turn/end", { turn: 1, reason: { kind: "completed" } }))).toEqual({
      kind: "turn-end",
      abortedByUser: false,
    })
  })
})
