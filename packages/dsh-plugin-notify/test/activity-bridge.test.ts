import { describe, expect, it, vi } from "vitest"
import {
  type ActivityRemote,
  createActivityBridge,
  holdsForSubagents,
  type RemoteStreamHandle,
  type SubagentActivityState,
} from "../src/client/activity"
import type { ActivityFrame } from "../src/shared/activity"

interface Controlled {
  readonly handle: RemoteStreamHandle<ActivityFrame>
  push(frame: ActivityFrame): void
  end(): void
  fail(error: Error): void
  readonly disposed: () => boolean
}

function controlled(): Controlled {
  const frames: ActivityFrame[] = []
  let wake: (() => void) | undefined
  let ended = false
  let failure: Error | undefined
  let disposed = false
  const settle = () => {
    const resolve = wake
    wake = undefined
    resolve?.()
  }
  const handle: RemoteStreamHandle<ActivityFrame> = {
    dispose: () => {
      disposed = true
      ended = true
      settle()
    },
    async *[Symbol.asyncIterator]() {
      for (;;) {
        const frame = frames.shift()
        if (frame !== undefined) {
          yield frame
          continue
        }
        if (failure !== undefined) throw failure
        if (ended) return
        await new Promise<void>((resolve) => {
          wake = resolve
        })
      }
    },
  }
  return {
    handle,
    push: (frame) => {
      frames.push(frame)
      settle()
    },
    end: () => {
      ended = true
      settle()
    },
    fail: (error) => {
      failure = error
      settle()
    },
    disposed: () => disposed,
  }
}

function harness() {
  const streams: Controlled[] = []
  const remote: ActivityRemote = {
    watch: () => {
      const stream = controlled()
      streams.push(stream)
      return stream.handle
    },
  }
  const errors: unknown[] = []
  const bridge = createActivityBridge({
    remote,
    retry: { baseDelayMs: 1, maxDelayMs: 2 },
    onError: (error) => errors.push(error),
  })
  return { bridge, streams, errors }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

function busyOf(state: SubagentActivityState): string[] | "waiting" {
  return state.status === "ready" ? [...state.busy] : "waiting"
}

describe("activity bridge", () => {
  it("waits until the first snapshot arrives", async () => {
    const h = harness()

    expect(h.bridge.state.getSnapshot()).toEqual({ status: "waiting" })

    const stop = h.bridge.start()
    await flush()
    expect(h.bridge.state.getSnapshot()).toEqual({ status: "waiting" })

    h.streams[0]?.push({ busy: ["lead"] })
    await flush()
    expect(busyOf(h.bridge.state.getSnapshot())).toEqual(["lead"])
    stop()
  })

  it("publishes each later snapshot to its listeners", async () => {
    const h = harness()
    const listener = vi.fn()
    h.bridge.state.subscribe(listener)
    const stop = h.bridge.start()
    await flush()

    h.streams[0]?.push({ busy: ["lead"] })
    h.streams[0]?.push({ busy: [] })
    await flush()

    expect(busyOf(h.bridge.state.getSnapshot())).toEqual([])
    expect(listener).toHaveBeenCalledTimes(2)
    stop()
  })

  it("goes back to waiting after a stream error and recovers on the next snapshot", async () => {
    const h = harness()
    const stop = h.bridge.start()
    await flush()
    h.streams[0]?.push({ busy: ["lead"] })
    await flush()

    const failure = new Error("carrier lost")
    h.streams[0]?.fail(failure)
    await flush()

    expect(h.bridge.state.getSnapshot()).toEqual({ status: "waiting" })
    expect(h.errors).toEqual([failure])

    await vi.waitFor(() => expect(h.streams).toHaveLength(2))
    h.streams[1]?.push({ busy: [] })
    await flush()
    expect(busyOf(h.bridge.state.getSnapshot())).toEqual([])
    stop()
  })

  it("goes back to waiting when the stream ends and watches again", async () => {
    const h = harness()
    const stop = h.bridge.start()
    await flush()
    h.streams[0]?.push({ busy: ["lead"] })
    await flush()

    h.streams[0]?.end()
    await flush()

    expect(h.bridge.state.getSnapshot()).toEqual({ status: "waiting" })
    await vi.waitFor(() => expect(h.streams.length).toBeGreaterThan(1))
    expect(h.errors).toEqual([])
    stop()
  })

  it("closes the stream and stops watching on dispose", async () => {
    const h = harness()
    const stop = h.bridge.start()
    await flush()

    stop()
    await new Promise((resolve) => setTimeout(resolve, 10))

    expect(h.streams).toHaveLength(1)
    expect(h.streams[0]?.disposed()).toBe(true)
  })
})

describe("holdsForSubagents", () => {
  const config = { skipCompletionWhileSubagentsRun: true }

  it("never holds a notice while it waits for the first snapshot", () => {
    expect(holdsForSubagents(config, { status: "waiting" }, "lead", "completion")).toBe(false)
  })

  it("holds a finished turn of a busy Session once a snapshot arrived", () => {
    const state: SubagentActivityState = { status: "ready", busy: new Set(["lead"]) }

    expect(holdsForSubagents(config, state, "lead", "completion")).toBe(true)
    expect(holdsForSubagents(config, state, "other", "completion")).toBe(false)
    expect(holdsForSubagents(config, state, "lead", "approval")).toBe(false)
  })

  it("holds nothing when the setting is off", () => {
    const state: SubagentActivityState = { status: "ready", busy: new Set(["lead"]) }

    expect(
      holdsForSubagents({ skipCompletionWhileSubagentsRun: false }, state, "lead", "completion"),
    ).toBe(false)
  })
})
