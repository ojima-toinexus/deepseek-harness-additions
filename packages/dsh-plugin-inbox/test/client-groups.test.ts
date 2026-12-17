import { describe, expect, it, vi } from "vitest"
import { createGroups } from "../src/client/state/groups"
import { createStore } from "../src/client/state/store"
import type { SessionGroup } from "../src/domain/groups"

const A: SessionGroup = { id: "bot:a", label: "A", sessionIds: ["1"] }
const B: SessionGroup = { id: "bot:b", label: "B", sessionIds: ["2"] }

describe("createGroups", () => {
  it("starts with no groups", () => {
    expect(createGroups().groups.getSnapshot()).toEqual([])
  })

  it("lists the groups of every registered source in order and follows their changes", () => {
    const groups = createGroups()
    const first = createStore<readonly SessionGroup[]>([A])
    const second = createStore<readonly SessionGroup[]>([B])
    const listener = vi.fn()
    groups.groups.subscribe(listener)
    const stopFirst = groups.service.group(first)
    groups.service.group(second)
    expect(groups.groups.getSnapshot()).toEqual([A, B])
    first.set([{ ...A, sessionIds: ["1", "3"] }])
    expect(groups.groups.getSnapshot()).toEqual([{ ...A, sessionIds: ["1", "3"] }, B])
    stopFirst()
    expect(groups.groups.getSnapshot()).toEqual([B])
    expect(listener).toHaveBeenCalledTimes(4)
  })

  it("keeps the same list while the groups do not change", () => {
    const groups = createGroups()
    const source = createStore<readonly SessionGroup[]>([A])
    groups.service.group(source)
    const before = groups.groups.getSnapshot()
    source.set([{ ...A }])
    expect(groups.groups.getSnapshot()).toBe(before)
  })

  it("stops following a source once it is removed", () => {
    const groups = createGroups()
    const source = createStore<readonly SessionGroup[]>([A])
    groups.service.group(source)()
    source.set([B])
    expect(groups.groups.getSnapshot()).toEqual([])
  })
})
