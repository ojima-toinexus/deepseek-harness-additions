import { describe, expect, it } from "vitest"
import { createMuteRegistry, MUTE_SERVICE } from "../src/shared/mute"

function source(ids: readonly string[]) {
  let snapshot: ReadonlySet<string> = new Set(ids)
  return {
    getSnapshot: () => snapshot,
    set(next: readonly string[]) {
      snapshot = new Set(next)
    },
  }
}

describe("mute registry", () => {
  it("names the service notifyMute", () => {
    expect(MUTE_SERVICE).toBe("notifyMute")
  })

  it("lets every notice through without a rule", () => {
    const registry = createMuteRegistry()

    expect(registry.allows("s1", "completion")).toBe(true)
  })

  it("mutes only the listed kinds of the listed sessions", () => {
    const registry = createMuteRegistry()
    registry.service.mute({ sessions: source(["bot"]), kinds: ["question", "completion"] })

    expect(registry.allows("bot", "completion")).toBe(false)
    expect(registry.allows("bot", "question")).toBe(false)
    expect(registry.allows("bot", "approval")).toBe(true)
    expect(registry.allows("other", "completion")).toBe(true)
  })

  it("reads the session source at decision time", () => {
    const registry = createMuteRegistry()
    const sessions = source([])
    registry.service.mute({ sessions, kinds: ["completion"] })

    sessions.set(["bot"])

    expect(registry.allows("bot", "completion")).toBe(false)
  })

  it("lifts a rule when its disposer runs", () => {
    const registry = createMuteRegistry()
    const dispose = registry.service.mute({ sessions: source(["bot"]), kinds: ["completion"] })

    dispose()

    expect(registry.allows("bot", "completion")).toBe(true)
  })

  it("keeps the other rules when one rule is lifted", () => {
    const registry = createMuteRegistry()
    const sessions = source(["bot"])
    registry.service.mute({ sessions, kinds: ["completion"] })
    const dispose = registry.service.mute({ sessions, kinds: ["question"] })

    dispose()

    expect(registry.allows("bot", "completion")).toBe(false)
    expect(registry.allows("bot", "question")).toBe(true)
  })

  it("rejects an unknown kind", () => {
    const registry = createMuteRegistry()

    expect(() =>
      registry.service.mute({ sessions: source(["bot"]), kinds: ["mystery" as "completion"] }),
    ).toThrow('Unknown notice kind "mystery"')
  })

  it("rejects a rule without kinds", () => {
    const registry = createMuteRegistry()

    expect(() => registry.service.mute({ sessions: source(["bot"]), kinds: [] })).toThrow(
      "A mute rule needs at least one notice kind",
    )
  })
})
