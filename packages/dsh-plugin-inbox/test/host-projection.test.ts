import type { SessionEvent } from "@deepseek-ai/dsh-session"
import { describe, expect, it } from "vitest"
import { activityProjection } from "../src/host/projection"
import { ACTIVITY_KEY, type ActivityView, EMPTY_ACTIVITY } from "../src/shared/activity"

function event(type: string, time: number, data: unknown): SessionEvent {
  return { type, seq: time, time, data } as unknown as SessionEvent
}

const start = (time: number) => event("turn/start", time, { turn: 1 })
const end = (time: number, kind: string) => event("turn/end", time, { turn: 1, reason: { kind } })

function fold(events: readonly SessionEvent[]): ActivityView {
  return events.reduce((state, next) => activityProjection.apply(state, next), EMPTY_ACTIVITY)
}

describe("activityProjection", () => {
  it("is a client-visible unit under the activity key", () => {
    expect(activityProjection.key).toBe(ACTIVITY_KEY)
    expect(activityProjection.wire.view(EMPTY_ACTIVITY)).toBe(EMPTY_ACTIVITY)
  })

  it("records the start of an open turn", () => {
    expect(fold([start(10)])).toEqual({
      turnStartedAt: 10,
      lastTurnEndedAt: null,
      lastTurnOutcome: null,
    })
  })

  it("records when and how the last turn ended", () => {
    expect(fold([start(10), end(20, "completed")])).toEqual({
      turnStartedAt: null,
      lastTurnEndedAt: 20,
      lastTurnOutcome: "completed",
    })
    expect(fold([start(10), end(20, "error")]).lastTurnOutcome).toBe("error")
    expect(fold([start(10), end(20, "aborted")]).lastTurnOutcome).toBe("aborted")
    expect(fold([start(10), end(20, "max-tokens")]).lastTurnOutcome).toBe("other")
  })

  it("keeps the same state for other events", () => {
    const state = fold([start(10)])
    expect(activityProjection.apply(state, event("user/message", 15, {}))).toBe(state)
  })

  it("validates its state and view", () => {
    const state = fold([start(10), end(20, "completed")])
    expect(activityProjection.stateSchema.parse(state)).toEqual(state)
    expect(activityProjection.wire.viewSchema.parse(state)).toEqual(state)
    expect(() => activityProjection.stateSchema.parse({ turnStartedAt: "x" })).toThrow()
  })
})
