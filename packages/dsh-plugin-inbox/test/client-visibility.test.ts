import { describe, expect, it, vi } from "vitest"
import { createStore } from "../src/client/state/store"
import { createVisibility } from "../src/client/state/visibility"

describe("createVisibility", () => {
  it("starts with no hidden sessions", () => {
    expect([...createVisibility().hidden.getSnapshot()]).toEqual([])
  })

  it("hides the union of every registered source and follows their changes", () => {
    const visibility = createVisibility()
    const bots = createStore<ReadonlySet<string>>(new Set(["a"]))
    const other = createStore<ReadonlySet<string>>(new Set(["b"]))
    const listener = vi.fn()
    visibility.hidden.subscribe(listener)
    const stopBots = visibility.service.hide(bots)
    visibility.service.hide(other)
    expect([...visibility.hidden.getSnapshot()].sort()).toEqual(["a", "b"])
    bots.set(new Set(["a", "c"]))
    expect([...visibility.hidden.getSnapshot()].sort()).toEqual(["a", "b", "c"])
    stopBots()
    expect([...visibility.hidden.getSnapshot()]).toEqual(["b"])
    expect(listener).toHaveBeenCalledTimes(4)
  })

  it("keeps the same set while the hidden ids do not change", () => {
    const visibility = createVisibility()
    const source = createStore<ReadonlySet<string>>(new Set(["a"]))
    visibility.service.hide(source)
    const first = visibility.hidden.getSnapshot()
    source.set(new Set(["a"]))
    expect(visibility.hidden.getSnapshot()).toBe(first)
  })

  it("stops following a source once it is removed", () => {
    const visibility = createVisibility()
    const source = createStore<ReadonlySet<string>>(new Set(["a"]))
    visibility.service.hide(source)()
    source.set(new Set(["z"]))
    expect([...visibility.hidden.getSnapshot()]).toEqual([])
  })
})
