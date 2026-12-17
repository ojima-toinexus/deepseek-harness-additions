import { describe, expect, it, vi } from "vitest"
import { SubagentActivity, type SubagentHostContext, watchSubagents } from "../src/host/subagents"

interface FakeSession {
  readonly id: string
  readonly header: { readonly origin?: "subagent" }
}

interface FakeAgent {
  readonly id: string
}

function createHost(options: { roots?: Record<string, string>; sessions?: string[] } = {}) {
  const listeners = new Map<string, ((...args: unknown[]) => unknown)[]>()
  const roots = new Map(Object.entries(options.roots ?? {}))
  const sessions = new Map<string, FakeSession>()
  for (const id of options.sessions ?? []) sessions.set(id, { id, header: {} })
  for (const id of roots.keys()) sessions.set(id, { id, header: { origin: "subagent" } })
  const agents = new Map<string, FakeAgent>()
  for (const id of sessions.keys()) agents.set(id, { id })
  const warnings: string[] = []
  const rootOf = vi.fn((caller: FakeAgent): FakeAgent => {
    const root = roots.get(caller.id)
    if (root === undefined) return caller
    return { id: root }
  })
  const disposed: string[] = []

  const ctx: SubagentHostContext = {
    sessions: { get: (id) => sessions.get(id) },
    agents: { get: (id) => agents.get(id) },
    subagents: { rootOf },
    logger: { warn: (message) => warnings.push(message) },
    on: ((event: string, listener: (...args: unknown[]) => unknown) => {
      const list = listeners.get(event) ?? []
      list.push(listener)
      listeners.set(event, list)
      return () => {
        disposed.push(event)
        listeners.set(
          event,
          (listeners.get(event) ?? []).filter((entry) => entry !== listener),
        )
      }
    }) as SubagentHostContext["on"],
  }

  const emit = (event: string, ...args: unknown[]) => {
    for (const listener of listeners.get(event) ?? []) listener(...args)
  }

  return { ctx, emit, sessions, agents, warnings, rootOf, disposed, listeners }
}

describe("SubagentActivity", () => {
  it("starts with no busy Session", () => {
    const activity = new SubagentActivity()

    expect(activity.getSnapshot().size).toBe(0)
    expect(activity.isBusy("lead")).toBe(false)
  })

  it("keeps a root busy while any of its children runs", () => {
    const activity = new SubagentActivity()

    activity.run("child-1", "lead")
    activity.run("child-2", "lead")
    activity.stop("child-1")

    expect(activity.isBusy("lead")).toBe(true)

    activity.stop("child-2")

    expect(activity.isBusy("lead")).toBe(false)
    expect([...activity.getSnapshot()]).toEqual([])
  })

  it("publishes only when the set of busy roots changes", () => {
    const activity = new SubagentActivity()
    const listener = vi.fn()
    activity.subscribe(listener)

    activity.run("child-1", "lead")
    activity.run("child-2", "lead")
    activity.run("child-1", "lead")
    activity.stop("child-1")
    activity.stop("unknown")

    expect(listener).toHaveBeenCalledTimes(1)

    activity.stop("child-2")

    expect(listener).toHaveBeenCalledTimes(2)
  })

  it("keeps the published snapshot stable between changes", () => {
    const activity = new SubagentActivity()
    activity.run("child-1", "lead")
    const before = activity.getSnapshot()

    activity.run("child-2", "lead")

    expect(activity.getSnapshot()).toBe(before)
  })

  it("tracks the roots of different trees apart", () => {
    const activity = new SubagentActivity()

    activity.run("child-a", "lead-a")
    activity.run("child-b", "lead-b")
    activity.stop("child-a")

    expect([...activity.getSnapshot()]).toEqual(["lead-b"])
  })

  it("stops publishing to a listener after it unsubscribes", () => {
    const activity = new SubagentActivity()
    const listener = vi.fn()
    const unsubscribe = activity.subscribe(listener)

    unsubscribe()
    activity.run("child-1", "lead")

    expect(listener).not.toHaveBeenCalled()
  })

  it("forgets every child on clear", () => {
    const activity = new SubagentActivity()
    const listener = vi.fn()
    activity.run("child-1", "lead")
    activity.subscribe(listener)

    activity.clear()
    activity.clear()

    expect(activity.getSnapshot().size).toBe(0)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe("watchSubagents", () => {
  it("marks the root of a running subagent as busy", () => {
    const host = createHost({ roots: { child: "lead" }, sessions: ["lead"] })
    const activity = new SubagentActivity()
    watchSubagents(host.ctx, activity)

    host.emit("api-session/status", "child", true)

    expect(activity.isBusy("lead")).toBe(true)
    expect(host.rootOf).toHaveBeenCalledWith({ id: "child" })
  })

  it("maps a nested child onto the same root", () => {
    const host = createHost({ roots: { child: "lead", grandchild: "lead" }, sessions: ["lead"] })
    const activity = new SubagentActivity()
    watchSubagents(host.ctx, activity)

    host.emit("api-session/status", "child", true)
    host.emit("api-session/status", "grandchild", true)
    host.emit("api-session/status", "child", false)

    expect([...activity.getSnapshot()]).toEqual(["lead"])

    host.emit("api-session/status", "grandchild", false)

    expect(activity.isBusy("lead")).toBe(false)
  })

  it("ignores the status of a top-level Session", () => {
    const host = createHost({ sessions: ["lead"] })
    const activity = new SubagentActivity()
    watchSubagents(host.ctx, activity)

    host.emit("api-session/status", "lead", true)
    host.emit("api-session/status", "unknown", true)

    expect(activity.getSnapshot().size).toBe(0)
    expect(host.rootOf).not.toHaveBeenCalled()
  })

  it("forgets a child that stops even when its Session is already gone", () => {
    const host = createHost({ roots: { child: "lead" }, sessions: ["lead"] })
    const activity = new SubagentActivity()
    watchSubagents(host.ctx, activity)
    host.emit("api-session/status", "child", true)

    host.sessions.delete("child")
    host.agents.delete("child")
    host.emit("api-session/status", "child", false)

    expect(activity.isBusy("lead")).toBe(false)
  })

  it("forgets a removed child", () => {
    const host = createHost({ roots: { child: "lead" }, sessions: ["lead"] })
    const activity = new SubagentActivity()
    watchSubagents(host.ctx, activity)
    host.emit("api-session/status", "child", true)

    host.sessions.delete("child")
    host.emit("api-session/removed", "child")

    expect(activity.isBusy("lead")).toBe(false)
  })

  it("warns and skips a child whose root cannot be resolved", () => {
    const host = createHost({ roots: { child: "lead" }, sessions: ["lead"] })
    host.rootOf.mockImplementation(() => {
      throw new Error("runtime owner is unavailable")
    })
    const activity = new SubagentActivity()
    watchSubagents(host.ctx, activity)

    host.emit("api-session/status", "child", true)

    expect(activity.getSnapshot().size).toBe(0)
    expect(host.warnings).toHaveLength(1)
    expect(host.warnings[0]).toContain("child")
    expect(host.warnings[0]).toContain("runtime owner is unavailable")
  })

  it("warns and skips a child without a live agent", () => {
    const host = createHost({ roots: { child: "lead" }, sessions: ["lead"] })
    host.agents.delete("child")
    const activity = new SubagentActivity()
    watchSubagents(host.ctx, activity)

    host.emit("api-session/status", "child", true)

    expect(activity.getSnapshot().size).toBe(0)
    expect(host.rootOf).not.toHaveBeenCalled()
    expect(host.warnings).toHaveLength(1)
    expect(host.warnings[0]).toContain("child")
  })

  it("removes its listeners and forgets every child on dispose", () => {
    const host = createHost({ roots: { child: "lead" }, sessions: ["lead"] })
    const activity = new SubagentActivity()
    const dispose = watchSubagents(host.ctx, activity)
    host.emit("api-session/status", "child", true)

    dispose()

    expect(host.disposed.sort()).toEqual(["api-session/removed", "api-session/status"])
    expect(activity.getSnapshot().size).toBe(0)
    host.emit("api-session/status", "child", true)
    expect(activity.getSnapshot().size).toBe(0)
  })
})
