import type { SessionEvent } from "@deepseek-ai/dsh-session"
import { describe, expect, it } from "vitest"
import { progressEventOf } from "../src/agent/progress"
import {
  emptyProgress,
  foldProgress,
  MAX_REMINDERS,
  PROGRESS_PROMPT,
  PROGRESS_REMINDER,
  type ProgressState,
  reminderDue,
  SILENT_RESPONSES,
  SILENT_SECONDS,
} from "../src/core/progress"
import { event } from "./session-support"

function reply(seq: number, content: unknown[] = []): SessionEvent {
  return event(seq, "assistant/message", {
    turn: 1,
    step: 1,
    message: {
      id: "a",
      role: "assistant",
      content,
      source: { kind: "model", provider: "p", model: "m" },
    },
    stream: [],
  })
}

function text(value: string) {
  return { type: "text", text: value }
}

function call() {
  return { type: "tool-call", id: "c1", name: "bash", arguments: "{}" }
}

function reasoning(value: string) {
  return { type: "reasoning", text: value }
}

function reminder(seq: number): SessionEvent {
  return event(seq, "user/message", {
    id: "u",
    role: "user",
    content: [text("reminder")],
    source: { kind: "freehand-progress", form: "notice", summary: "Progress updates" },
  })
}

const started = (time: number): ProgressState =>
  foldProgress(emptyProgress(), { kind: "turn-start", time })

describe("the progress prompt section", () => {
  it("is Freehand's progress.py text word for word", () => {
    expect(PROGRESS_PROMPT).toBe(
      [
        "",
        "## Progress updates",
        "Before your first tool call, state in one sentence what you are about to do. While working, give short updates at",
        "key moments: when you find something, change direction, or hit a blocker. Brief is good; silent is not. One sentence",
        "per update is almost always enough. Use the person's language.",
        "Share useful findings, decisions and next steps, not your internal deliberation. Group related operations into one",
        "update rather than narrating each tool call. Do not invent progress or repeat an update when nothing has changed.",
        "Before a lengthy operation, briefly say what you are doing and why. If work remains, include your update with the",
        "next tool call in the same response: a reply without a tool call ends your turn. Finish with the result, not a promise",
        "to keep working.",
        "",
      ].join("\n"),
    )
  })

  it("uses Freehand's silence budget and reminder words", () => {
    expect(SILENT_RESPONSES).toBe(5)
    expect(SILENT_SECONDS).toBe(60)
    expect(MAX_REMINDERS).toBe(3)
    expect(PROGRESS_REMINDER).toBe(
      "[harness] The user hasn't heard from you in a while. As you continue, keep them updated when there's " +
        "something to tell: a finding, a change of plan, or a blocker. One short sentence is enough; don't " +
        "narrate internal deliberation or invent progress. If work remains, include the update with your next " +
        "tool call in the same response.",
    )
  })
})

describe("the silence budget of one turn", () => {
  it("starts silent for nobody and resets when the turn starts", () => {
    expect(emptyProgress()).toEqual({ silent: 0, sent: 0, since: 0 })
    expect(started(1000)).toEqual({ silent: 0, sent: 0, since: 1000 })
  })

  it("counts a reply without text as silence", () => {
    const state = foldProgress(started(1000), { kind: "reply", time: 2000, text: false })
    expect(state).toEqual({ silent: 1, sent: 0, since: 1000 })
  })

  it("resets the whole budget on a reply with text", () => {
    let state = started(1000)
    state = foldProgress(state, { kind: "reply", time: 2000, text: false })
    state = foldProgress(state, { kind: "reminder", time: 2500 })
    state = foldProgress(state, { kind: "reply", time: 3000, text: true })
    expect(state).toEqual({ silent: 0, sent: 0, since: 3000 })
  })

  it("re-arms from a reminder and counts it", () => {
    let state = started(1000)
    for (const time of [1100, 1200, 1300, 1400, 1500]) {
      state = foldProgress(state, { kind: "reply", time, text: false })
    }
    expect(reminderDue(state, 1500)).toBe(true)
    state = foldProgress(state, { kind: "reminder", time: 1600 })
    expect(state).toEqual({ silent: 0, sent: 1, since: 1600 })
  })

  it("is not due while the model talks or before five silent replies", () => {
    expect(reminderDue(started(1000), 9999)).toBe(false)
    let state = started(1000)
    for (let index = 0; index < SILENT_RESPONSES - 1; index += 1) {
      state = foldProgress(state, { kind: "reply", time: 1100 + index, text: false })
    }
    expect(reminderDue(state, 1104)).toBe(false)
  })

  it("is due after five silent replies", () => {
    let state = started(1000)
    for (let index = 0; index < SILENT_RESPONSES; index += 1) {
      state = foldProgress(state, { kind: "reply", time: 1100 + index, text: false })
    }
    expect(reminderDue(state, 1104)).toBe(true)
  })

  it("is due after a minute of silence with no reply", () => {
    const state = foldProgress(started(1000), { kind: "reply", time: 2000, text: false })
    expect(reminderDue(state, 1000 + SILENT_SECONDS * 1000 - 1)).toBe(false)
    expect(reminderDue(state, 1000 + SILENT_SECONDS * 1000)).toBe(true)
  })

  it("sends at most three reminders in one turn", () => {
    let state = started(1000)
    for (let sent = 0; sent < MAX_REMINDERS; sent += 1) {
      for (let index = 0; index < SILENT_RESPONSES; index += 1) {
        state = foldProgress(state, { kind: "reply", time: 1100, text: false })
      }
      expect(reminderDue(state, 1100)).toBe(true)
      state = foldProgress(state, { kind: "reminder", time: 1200 })
    }
    for (let index = 0; index < SILENT_RESPONSES; index += 1) {
      state = foldProgress(state, { kind: "reply", time: 1300, text: false })
    }
    expect(reminderDue(state, 1300)).toBe(false)
  })
})

describe("the progress projection", () => {
  it("starts a turn with a fresh budget", () => {
    expect(progressEventOf(event(0, "turn/start", { turn: 1 }))).toEqual({
      kind: "turn-start",
      time: 1000,
    })
  })

  it("reads a reply with text as a progress update", () => {
    expect(progressEventOf(reply(1, [text("I will look at the tests.")]))).toMatchObject({
      kind: "reply",
      text: true,
    })
    expect(progressEventOf(reply(1, [reasoning("Thinking.")]))).toMatchObject({ text: false })
    expect(progressEventOf(reply(1, [text("  \n ")]))).toMatchObject({ text: false })
    expect(progressEventOf(reply(1, [call()]))).toMatchObject({ text: false })
    expect(progressEventOf(reply(1, [text("Found it."), call()]))).toMatchObject({ text: true })
  })

  it("reads its own reminder as a sent reminder", () => {
    expect(progressEventOf(reminder(2))).toMatchObject({ kind: "reminder", time: 1002 })
  })

  it("ignores every other event", () => {
    expect(
      progressEventOf(event(3, "turn/end", { turn: 1, reason: { kind: "completed" } })),
    ).toBeNull()
    expect(
      progressEventOf(
        event(4, "user/message", {
          id: "u",
          role: "user",
          content: [text("hi")],
          source: { kind: "user" },
        }),
      ),
    ).toBeNull()
  })
})
