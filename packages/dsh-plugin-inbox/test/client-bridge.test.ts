import { describe, expect, it, vi } from "vitest"
import { type BridgeContext, createInboxBridge, type InboxRemote } from "../src/client/bridge"
import type { RemoteStreamHandle } from "../src/client/types"
import type { InboxSnapshot } from "../src/shared/model"
import { INBOX_PACKAGE } from "../src/shared/remote"

const SNAPSHOT: InboxSnapshot = {
  marks: {},
  settings: { autoSettleDays: 7 },
  capabilities: { contentSearch: true },
}
const MARK = { settledAt: 1, returnedAt: null, snoozedAt: null, snoozedUntil: null }

interface Controlled {
  readonly handle: RemoteStreamHandle<InboxSnapshot>
  push(value: InboxSnapshot): void
  end(): void
  readonly disposed: () => boolean
}

function controlled(): Controlled {
  const values: InboxSnapshot[] = []
  let wake: (() => void) | undefined
  let ended = false
  let disposed = false
  const handle: RemoteStreamHandle<InboxSnapshot> = {
    dispose: () => {
      disposed = true
      ended = true
      wake?.()
    },
    async *[Symbol.asyncIterator]() {
      for (;;) {
        const next = values.shift()
        if (next !== undefined) {
          yield next
          continue
        }
        if (ended) return
        await new Promise<void>((resolve) => {
          wake = resolve
        })
      }
    },
  }
  return {
    handle,
    push: (value) => {
      values.push(value)
      wake?.()
    },
    end: () => {
      ended = true
      wake?.()
    },
    disposed: () => disposed,
  }
}

function harness() {
  const streams: Controlled[] = []
  const unmount = vi.fn(async () => {})
  const mount = vi.fn(async (_contribution: unknown) => unmount)
  const remote: InboxRemote = {
    watch: () => {
      const stream = controlled()
      streams.push(stream)
      return stream.handle
    },
    settle: vi.fn(async () => ({ ok: true, value: { status: "ok" as const, value: MARK } })),
    unsettle: vi.fn(async () => ({ ok: true, value: { status: "ok" as const, value: MARK } })),
    snooze: vi.fn(async () => ({ ok: true, value: { status: "ok" as const, value: MARK } })),
    wake: vi.fn(async () => ({ ok: false, error: { code: "x", message: "down" } })),
    restore: vi.fn(async () => ({ ok: true, value: { status: "ok" as const, value: MARK } })),
  }
  const ctx: BridgeContext = {
    remote: { $mount: mount },
    get: (name) => (name === "remote.inbox" ? remote : undefined),
  }
  return { ctx, mount, unmount, remote, streams }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe("inbox bridge", () => {
  it("mounts one descriptor per Remote method", async () => {
    const h = harness()
    const bridge = createInboxBridge(h.ctx, { baseDelayMs: 1, maxDelayMs: 2 })
    bridge.start()
    await flush()
    const contribution = h.mount.mock.calls[0]?.[0] as {
      package: string
      descriptors: readonly {
        method: string
        mode?: string
        parameters: readonly { name: string }[]
      }[]
    }
    expect(contribution.package).toBe(INBOX_PACKAGE)
    expect(contribution.descriptors.map((d) => d.method).sort()).toEqual([
      "restore",
      "settle",
      "snapshot",
      "snooze",
      "unsettle",
      "wake",
      "watch",
    ])
    const snooze = contribution.descriptors.find((d) => d.method === "snooze")
    expect(snooze?.parameters.map((p) => p.name)).toEqual(["sessionId", "until"])
    expect(contribution.descriptors.find((d) => d.method === "watch")?.mode).toBe("stream")
    bridge.dispose()
  })

  it("publishes each streamed snapshot", async () => {
    const h = harness()
    const bridge = createInboxBridge(h.ctx, { baseDelayMs: 1, maxDelayMs: 2 })
    expect(bridge.state.getSnapshot()).toEqual({ snapshot: null, error: null })
    bridge.start()
    await flush()
    h.streams[0]?.push(SNAPSHOT)
    await flush()
    expect(bridge.state.getSnapshot()).toEqual({ snapshot: SNAPSHOT, error: null })
    bridge.dispose()
    expect(h.streams[0]?.disposed()).toBe(true)
    await flush()
    expect(h.unmount).toHaveBeenCalled()
  })

  it("watches again after the stream ends", async () => {
    const h = harness()
    const bridge = createInboxBridge(h.ctx, { baseDelayMs: 1, maxDelayMs: 2 })
    bridge.start()
    await flush()
    h.streams[0]?.end()
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(h.streams.length).toBeGreaterThan(1)
    bridge.dispose()
  })

  it("unwraps mark changes and reports transport failures", async () => {
    const h = harness()
    const bridge = createInboxBridge(h.ctx, { baseDelayMs: 1, maxDelayMs: 2 })
    expect(await bridge.settle("a")).toEqual({ status: "ok", value: MARK })
    expect(await bridge.snooze("a", 99)).toEqual({ status: "ok", value: MARK })
    expect(h.remote.snooze).toHaveBeenCalledWith("a", 99)
    expect(await bridge.wake("a")).toEqual({
      status: "error",
      error: { code: "transport", message: "down" },
    })
    bridge.dispose()
  })
})
