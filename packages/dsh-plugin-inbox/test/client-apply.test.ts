import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { apply, inject } from "../src/client/index"
import { MODE_STORAGE_KEY } from "../src/client/state/mode"

interface Registered {
  readonly options: Record<string, unknown>
  active: boolean
}

interface Contribution {
  readonly id: string
  resolve(
    target: { readonly sessionId: string },
    signal: AbortSignal,
  ): readonly {
    readonly label: string
  }[]
}

function harness() {
  const registered: Registered[] = []
  const menus: string[] = []
  const contributions: Contribution[] = []
  const provided = new Map<string, unknown>()
  const ctx = {
    provide: (name: string, value: unknown) => {
      provided.set(name, value)
    },
    effect: (setup: () => () => void) => {
      setup()
    },
    get: () => undefined,
    remote: { $mount: vi.fn(async () => async () => {}) },
    slots: {
      inject: (_name: string, install: () => (() => void) | Iterable<() => void>) => {
        const result = install()
        const disposers = typeof result === "function" ? [result] : [...result]
        return () => {
          for (const dispose of disposers) dispose()
        }
      },
      register: (options: Record<string, unknown>) => {
        const entry: Registered = { options, active: true }
        registered.push(entry)
        return () => {
          entry.active = false
        }
      },
    },
    locale: {
      register: () => () => {},
      bind: () => (key: string) => key,
      getLocale: () => ({ active: "en", locales: [], revision: 1 }),
    },
    uiWorkspace: { openSession: vi.fn(), startSession: vi.fn() },
    sessions: { search: vi.fn() },
    contextMenus: {
      register: (contribution: Contribution) => {
        menus.push(contribution.id)
        contributions.push(contribution)
        return () => {}
      },
      open: vi.fn(),
      notify: vi.fn(),
      active: { getSnapshot: () => null, subscribe: () => () => {} },
    },
  }
  return { ctx, registered, menus, contributions, provided }
}

const storage = new Map<string, string>()

beforeEach(() => {
  storage.clear()
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    },
  })
  vi.stubGlobal("document", {
    createElement: () => ({ dataset: {}, remove: () => {} }),
    head: { append: () => {} },
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function active(h: ReturnType<typeof harness>, name: string): Registered[] {
  return h.registered.filter((entry) => entry.options.name === name && entry.active)
}

type ToggleInject = () => { toggle: () => void }

describe("client apply", () => {
  it("shadows the Workspaces browser below the shipped priority without declaring its seats", () => {
    const h = harness()
    apply(h.ctx as never)
    const [browser] = active(h, "sidebar.workspaces")
    expect(browser?.options.priority).toBeLessThan(0)
    expect(browser?.options.children).toBeUndefined()
  })

  it("registers the view toggle apart from the browser", () => {
    const h = harness()
    apply(h.ctx as never)
    expect(active(h, "sidebar.session.action").map((entry) => entry.options.id)).toEqual([
      "inbox.toggle",
    ])
    expect(h.menus).toEqual(["inbox.session", "inbox.snooze"])
  })

  it("removes the browser when switching to Workspaces and brings it back", () => {
    const h = harness()
    apply(h.ctx as never)
    const [toggle] = active(h, "sidebar.session.action")
    const inject = toggle?.options.inject as ToggleInject | undefined
    if (inject === undefined) throw new Error("the toggle has no inject")
    const { toggle: flip } = inject()
    flip()
    expect(active(h, "sidebar.workspaces")).toHaveLength(0)
    expect(storage.get(MODE_STORAGE_KEY)).toBe("workspaces")
    expect(active(h, "sidebar.session.action")).toHaveLength(1)
    flip()
    expect(active(h, "sidebar.workspaces")).toHaveLength(1)
  })

  it("provides the visibility service other plugins use to hide sessions", () => {
    const h = harness()
    apply(h.ctx as never)
    const service = h.provided.get("inboxVisibility") as { hide: unknown } | undefined
    expect(typeof service?.hide).toBe("function")
  })

  it("provides the groups service other plugins use to gather sessions into a shelf", () => {
    const h = harness()
    apply(h.ctx as never)
    const service = h.provided.get("inboxGroups") as { group: unknown } | undefined
    expect(typeof service?.group).toBe("function")
  })

  it("injects the Session status table the shipped hook needs", () => {
    expect(inject).toContain("uiSession.sessionStatus")
  })

  it("builds snooze times with the active locale id", () => {
    const h = harness()
    apply(h.ctx as never)
    const snooze = h.contributions.find((entry) => entry.id === "inbox.snooze")
    if (snooze === undefined) throw new Error("expected the snooze menu")
    const actions = snooze.resolve({ sessionId: "s1" }, new AbortController().signal)
    expect(actions.length).toBeGreaterThan(0)
    expect(actions[0]?.label).toContain("snooze.at")
  })

  it("starts in Workspaces when the browser remembers it", () => {
    storage.set(MODE_STORAGE_KEY, "workspaces")
    const h = harness()
    apply(h.ctx as never)
    expect(active(h, "sidebar.workspaces")).toHaveLength(0)
  })
})
