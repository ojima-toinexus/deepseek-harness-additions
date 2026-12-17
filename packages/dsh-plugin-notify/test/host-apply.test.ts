import { beforeEach, describe, expect, it, vi } from "vitest"
import type { SubagentActivity } from "../src/host/subagents"
import type { BusySessionsSource } from "../src/shared/activity"
import type { MuteRegistry, NotifyMute } from "../src/shared/mute"

const installPush = vi.hoisted(() =>
  vi.fn(
    async (_ctx: unknown, _config: unknown, _mute: MuteRegistry, _activity: SubagentActivity) => {},
  ),
)

const NotifyActivityService = vi.hoisted(() =>
  vi.fn(function activityService(_ctx: unknown, _source: BusySessionsSource) {}),
)

vi.mock("../src/host/push/install", () => ({ installPush }))
vi.mock("../src/host/remote", () => ({ NotifyActivityService }))

const { apply } = await import("../src/index")

const ALL_SERVICES = [
  "settings",
  "sessions",
  "sessionTitle",
  "storageDomain",
  "agents",
  "subagents",
] as const

function hostContext(available: readonly string[] = ALL_SERVICES) {
  const provided = new Map<string, unknown>()
  const listeners = new Map<string, ((...args: unknown[]) => unknown)[]>()
  const injected: string[][] = []
  const sessions = new Map<string, { id: string; header: { origin?: "subagent" } }>([
    ["lead", { id: "lead", header: {} }],
    ["child", { id: "child", header: { origin: "subagent" } }],
  ])
  const ctx = {
    fiber: {},
    logger: { warn: vi.fn() },
    provide: (name: string, value: unknown) => {
      provided.set(name, value)
      return () => {
        provided.delete(name)
      }
    },
    inject: (names: string[], callback: (child: unknown) => void) => {
      injected.push(names)
      if (names.every((name) => available.includes(name))) callback(ctx)
    },
    effect: (effect: () => unknown) => effect(),
    on: (event: string, listener: (...args: unknown[]) => unknown) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener])
      return () => {}
    },
    settings: { configure: () => () => {} },
    sessions: { get: (id: string) => sessions.get(id) },
    agents: { get: (id: string) => (sessions.has(id) ? { id } : undefined) },
    subagents: { rootOf: () => ({ id: "lead" }) },
  }
  const emit = (event: string, ...args: unknown[]) => {
    for (const listener of listeners.get(event) ?? []) listener(...args)
  }
  return { ctx, provided, injected, emit }
}

function installedActivity(): SubagentActivity {
  const activity = installPush.mock.calls[0]?.[3]
  if (activity === undefined) throw new Error("push was not installed")
  return activity
}

beforeEach(() => {
  installPush.mockClear()
  NotifyActivityService.mockClear()
})

describe("notify Host half", () => {
  it("provides the notifyMute service and hands its rules to push", () => {
    const { ctx, provided } = hostContext()

    apply(ctx as never, {} as never)

    const service = provided.get("notifyMute") as NotifyMute
    expect(typeof service.mute).toBe("function")
    const mute = installPush.mock.calls[0]?.[2]
    if (mute === undefined) throw new Error("push was not installed")
    service.mute({ sessions: { getSnapshot: () => new Set(["bot"]) }, kinds: ["completion"] })
    expect(mute.allows("bot", "completion")).toBe(false)
    expect(mute.allows("bot", "approval")).toBe(true)
  })

  it("hands push the subagent activity fed by the session status events", () => {
    const host = hostContext()

    apply(host.ctx as never, {} as never)
    host.emit("api-session/status", "child", true)

    expect(installedActivity().isBusy("lead")).toBe(true)

    host.emit("api-session/status", "child", false)

    expect(installedActivity().isBusy("lead")).toBe(false)
  })

  it("watches subagents only through the sessions, agents, and subagents services", () => {
    const host = hostContext()

    apply(host.ctx as never, {} as never)

    expect(host.injected).toContainEqual(["sessions", "agents", "subagents"])
  })

  it("serves the activity stream from the root context without push storage", () => {
    const host = hostContext(["settings", "sessions", "agents", "subagents"])

    apply(host.ctx as never, {} as never)

    expect(installPush).not.toHaveBeenCalled()
    expect(NotifyActivityService).toHaveBeenCalledTimes(1)
    const [owner, source] = NotifyActivityService.mock.calls[0] ?? []
    expect(owner).toBe(host.ctx)
    host.emit("api-session/status", "child", true)
    expect(source?.getSnapshot()).toEqual(new Set(["lead"]))
  })
})
