import type { Agent } from "@deepseek-ai/dsh-agent"
import type { ToolRunContext } from "@deepseek-ai/dsh-tools"
import { describe, expect, it } from "vitest"
import type { Bridge, BridgeCallHandle } from "../src/agent/bridge"
import { BridgeProvider } from "../src/agent/bridge-provider"
import { FailureNotices } from "../src/agent/notices"

function bridge(): Bridge {
  return {
    note: () => "<tools>",
    open: async (): Promise<BridgeCallHandle> => ({
      env: {},
      close: async () => ({ unfinished: [] }),
    }),
  }
}

function provider(start: () => Promise<Bridge>, reports: string[]) {
  return new BridgeProvider(
    start,
    (level, message) => reports.push(`${level}: ${message}`),
    new FailureNotices(),
  )
}

const agent = { id: "s1" } as unknown as Agent
const exec = { callId: "c1" } as unknown as ToolRunContext

describe("bridge provider", () => {
  it("opens once and keeps the bridge", async () => {
    let starts = 0
    const reports: string[] = []
    const gate = provider(async () => {
      starts += 1
      return bridge()
    }, reports)
    expect(gate.current()).toBeNull()
    const first = await gate.get()
    expect(first.kind).toBe("open")
    await gate.get()
    expect(starts).toBe(1)
    expect(gate.failureNote()).toBeNull()
    expect(reports).toEqual([])
  })

  it("reports a start failure once and tries again on the next call", async () => {
    const reports: string[] = []
    let fail = true
    const gate = provider(async () => {
      if (fail) throw new Error("read-only home")
      return bridge()
    }, reports)
    expect(await gate.get()).toEqual({ kind: "failed", reason: "read-only home" })
    expect(await gate.get()).toEqual({ kind: "failed", reason: "read-only home" })
    expect(reports).toEqual(["error: the tools bridge did not start: read-only home"])
    expect(gate.failureNote()).toBe("[harness] tools bridge: read-only home")
    fail = false
    expect((await gate.get()).kind).toBe("open")
    expect(gate.current()).not.toBeNull()
    expect(gate.failureNote()).toBeNull()
    expect(reports).toEqual([
      "error: the tools bridge did not start: read-only home",
      "info: the tools bridge works now",
    ])
    fail = true
    expect((await gate.get()).kind).toBe("open")
  })

  it("shares one start between two calls", async () => {
    let starts = 0
    let release: (value: Bridge) => void = () => {}
    const gate = provider(
      () =>
        new Promise<Bridge>((resolve) => {
          starts += 1
          release = resolve
        }),
      [],
    )
    const first = gate.get()
    const second = gate.get()
    release(bridge())
    expect((await first).kind).toBe("open")
    expect((await second).kind).toBe("open")
    expect(starts).toBe(1)
  })

  it("opens a call through the bridge it started", async () => {
    const gate = provider(async () => bridge(), [])
    const access = await gate.get()
    if (access.kind !== "open") throw new Error("expected an open bridge")
    expect(await access.bridge.open(agent, exec)).toMatchObject({ env: {} })
  })
})
