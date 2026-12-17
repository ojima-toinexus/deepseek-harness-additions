import { describe, expect, it } from "vitest"
import { AgentConfig, Config } from "../src/config"

describe("agent config", () => {
  it("adds the creator flag to the freehand settings", () => {
    expect(AgentConfig({})).toEqual({ creator: false, freehand: Config({}) })
  })

  it("takes the creator flag from the preset row", () => {
    expect(AgentConfig({ creator: true }).creator).toBe(true)
  })
})

describe("config", () => {
  it("has Freehand's defaults", () => {
    expect(Config({})).toEqual({
      bashTimeoutSeconds: 120,
      toolOutputMaxChars: 40000,
      outputReadMaxBytes: 4000000,
      instructionMaxChars: 40000,
      progressUpdates: true,
      prices: {},
      droppedReminderSources: [
        "repeat-tool-reminder",
        "skill-catalog",
        "tool-jobs",
        "subagent-settled",
      ],
      bridge: {
        enabled: true,
        deny: ["bash", "pwsh", "run_code"],
        maxRequestBytes: 1000000,
        maxTextChars: 400000,
        maxQueuePerCall: 8,
        maxConnections: 16,
        requestTimeoutMs: 30000,
      },
      cleanup: {
        enabled: true,
        outputMaxAgeDays: 30,
        maxOutputBytes: 2000000000,
        intervalMinutes: 360,
      },
    })
  })

  it("takes bridge settings, including a deny list", () => {
    const config = Config({ bridge: { deny: ["remote_*"], maxTextChars: 2048 } })
    expect(config.bridge).toEqual({
      enabled: true,
      deny: ["remote_*"],
      maxRequestBytes: 1000000,
      maxTextChars: 2048,
      maxQueuePerCall: 8,
      maxConnections: 16,
      requestTimeoutMs: 30000,
    })
    expect(Config({ bridge: { enabled: false } }).bridge.enabled).toBe(false)
  })

  it("takes a price table keyed by provider and model", () => {
    const config = Config({
      prices: {
        "deepseek/deepseek-chat": { input: 0.28, cacheRead: 0.028, cacheWrite: 0.28, output: 0.42 },
      },
    })
    expect(config.prices["deepseek/deepseek-chat"]).toEqual({
      input: 0.28,
      cacheRead: 0.028,
      cacheWrite: 0.28,
      output: 0.42,
    })
  })

  it("refuses a price with a missing field or a negative value", () => {
    expect(() => Config({ prices: { "a/b": { input: 1, cacheRead: 1, output: 1 } } })).toThrow()
    expect(() =>
      Config({ prices: { "a/b": { input: -1, cacheRead: 0, cacheWrite: 0, output: 0 } } }),
    ).toThrow()
  })

  it("takes cleanup limits", () => {
    expect(Config({ cleanup: { outputMaxAgeDays: 7, intervalMinutes: 60 } }).cleanup).toEqual({
      enabled: true,
      outputMaxAgeDays: 7,
      maxOutputBytes: 2000000000,
      intervalMinutes: 60,
    })
    expect(Config({ cleanup: { enabled: false } }).cleanup.enabled).toBe(false)
  })

  it("keeps the default bash timeout inside the accepted range", () => {
    expect(() => Config({ bashTimeoutSeconds: 0 })).toThrow()
    expect(() => Config({ bashTimeoutSeconds: 86401 })).toThrow()
  })
})
