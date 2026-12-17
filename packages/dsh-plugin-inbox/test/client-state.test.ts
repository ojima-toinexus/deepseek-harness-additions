import { describe, expect, it, vi } from "vitest"
import { createClock } from "../src/client/state/clock"
import { createModeStore, MODE_STORAGE_KEY } from "../src/client/state/mode"
import {
  createShelfStore,
  GROUP_SHELF_STORAGE_KEY,
  SHELF_STORAGE_KEY,
} from "../src/client/state/shelves"
import { createStore, type KeyValueStorage } from "../src/client/state/store"

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & {
  readonly data: Map<string, string>
} {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
  }
}

describe("createStore", () => {
  it("publishes a new value to subscribers", () => {
    const store = createStore(1)
    const listener = vi.fn()
    const stop = store.subscribe(listener)
    store.set(2)
    stop()
    store.set(3)
    expect(store.getSnapshot()).toBe(3)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it("skips a value equal to the current one", () => {
    const store = createStore("a")
    const listener = vi.fn()
    store.subscribe(listener)
    store.set("a")
    expect(listener).not.toHaveBeenCalled()
  })
})

describe("createModeStore", () => {
  it("starts with the inbox and remembers a switch", () => {
    const storage = memoryStorage()
    const mode = createModeStore(storage)
    expect(mode.getSnapshot()).toBe("inbox")
    mode.toggle()
    expect(mode.getSnapshot()).toBe("workspaces")
    expect(storage.data.get(MODE_STORAGE_KEY)).toBe("workspaces")
    expect(createModeStore(storage).getSnapshot()).toBe("workspaces")
  })

  it("reads an unknown stored value as the inbox", () => {
    const mode = createModeStore(memoryStorage({ [MODE_STORAGE_KEY]: "tree" }))
    expect(mode.getSnapshot()).toBe("inbox")
  })
})

describe("createShelfStore", () => {
  it("opens Working and closes Snoozed and Settled at first", () => {
    const shelves = createShelfStore(memoryStorage())
    expect(shelves.getSnapshot()).toEqual({
      open: { working: true, snoozed: false, settled: false },
      groups: {},
      settledLimit: 10,
    })
  })

  it("keeps a group shelf closed until it is opened and remembers it", () => {
    const storage = memoryStorage()
    const shelves = createShelfStore(storage)
    shelves.toggleGroup("bot:a")
    expect(shelves.getSnapshot().groups).toEqual({ "bot:a": true })
    shelves.toggleGroup("bot:a")
    shelves.toggleGroup("bot:b")
    expect(JSON.parse(storage.data.get(GROUP_SHELF_STORAGE_KEY) ?? "")).toEqual({
      "bot:a": false,
      "bot:b": true,
    })
    expect(createShelfStore(storage).getSnapshot().groups).toEqual({
      "bot:a": false,
      "bot:b": true,
    })
  })

  it("ignores stored group shelves that are not a record of booleans", () => {
    const broken = createShelfStore(memoryStorage({ [GROUP_SHELF_STORAGE_KEY]: "[" }))
    expect(broken.getSnapshot().groups).toEqual({})
    const mixed = createShelfStore(
      memoryStorage({ [GROUP_SHELF_STORAGE_KEY]: JSON.stringify({ a: true, b: "yes" }) }),
    )
    expect(mixed.getSnapshot().groups).toEqual({ a: true })
  })

  it("remembers which shelves are open", () => {
    const storage = memoryStorage()
    const shelves = createShelfStore(storage)
    shelves.toggle("settled")
    shelves.toggle("working")
    expect(JSON.parse(storage.data.get(SHELF_STORAGE_KEY) ?? "")).toEqual({
      working: false,
      snoozed: false,
      settled: true,
    })
    expect(createShelfStore(storage).getSnapshot().open).toEqual({
      working: false,
      snoozed: false,
      settled: true,
    })
  })

  it("shows more settled rows in pages and starts over when Settled closes", () => {
    const shelves = createShelfStore(memoryStorage())
    shelves.toggle("settled")
    shelves.showMoreSettled()
    expect(shelves.getSnapshot().settledLimit).toBe(35)
    shelves.toggle("settled")
    expect(shelves.getSnapshot().settledLimit).toBe(10)
  })

  it("ignores stored shelves that do not parse", () => {
    const shelves = createShelfStore(memoryStorage({ [SHELF_STORAGE_KEY]: "{" }))
    expect(shelves.getSnapshot().open.working).toBe(true)
  })
})

describe("createClock", () => {
  it("ticks while someone listens", () => {
    vi.useFakeTimers()
    let now = 1000
    const clock = createClock(60_000, () => now)
    expect(clock.getSnapshot()).toBe(1000)
    const listener = vi.fn()
    const stop = clock.subscribe(listener)
    now = 61_000
    vi.advanceTimersByTime(60_000)
    expect(clock.getSnapshot()).toBe(61_000)
    expect(listener).toHaveBeenCalledTimes(1)
    stop()
    now = 200_000
    vi.advanceTimersByTime(60_000)
    expect(listener).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})
