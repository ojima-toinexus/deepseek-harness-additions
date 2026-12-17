import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CONFIG_NAMESPACE } from "../src/client/config"
import type { DirectoryStore } from "../src/client/directory"
import type { FavoritesStore } from "../src/client/favorites"
import { apply, inject, SEAT, SEAT_PRIORITY } from "../src/client/index"
import { WorkspacePicker } from "../src/client/Picker"
import type {
  ClientContext,
  CreateWorkspace,
  DirectoryListing,
  HostFacts,
  Observable,
} from "../src/client/types"

interface StyleTag {
  dataset: Record<string, string>
  textContent: string
  removed: boolean
  remove(): void
}

let styleTags: StyleTag[] = []

beforeEach(() => {
  styleTags = []
  vi.stubGlobal("document", {
    createElement: () => {
      const tag: StyleTag = {
        dataset: {},
        textContent: "",
        removed: false,
        remove() {
          tag.removed = true
        },
      }
      return tag
    },
    head: {
      append: (tag: StyleTag) => {
        styleTags.push(tag)
      },
    },
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

interface Face {
  favorites: FavoritesStore
  directory: DirectoryStore
  host: Observable<HostFacts>
  createWorkspace: CreateWorkspace
}

function createHarness() {
  const effects: (() => void)[] = []
  const registrations: { options: Record<string, unknown>; component: unknown }[] = []
  const injected: string[] = []
  const locales: string[] = []
  const formListeners = new Set<() => void>()
  const resetListeners = new Set<() => void>()
  const listed: string[] = []
  const created: string[] = []
  const host = { home: "/home/me" as string | undefined }

  const ctx = {
    effect: (effect: () => () => void) => {
      effects.push(effect())
    },
    on: (_event: string, listener: () => void) => {
      resetListeners.add(listener)
      return () => {
        resetListeners.delete(listener)
      }
    },
    slots: {
      inject: (key: string, register: () => () => void) => {
        injected.push(key)
        return register()
      },
      register: (options: Record<string, unknown>, component: unknown) => {
        registrations.push({ options, component })
        return () => {
          registrations.splice(
            registrations.findIndex((entry) => entry.options === options),
            1,
          )
        }
      },
    },
    locale: {
      register: (namespace: string) => {
        locales.push(namespace)
        return () => {
          locales.splice(locales.indexOf(namespace), 1)
        }
      },
    },
    configForms: {
      get: () => ({
        getSnapshot: () => ({
          status: "ready" as const,
          value: { favorites: ["/home/me/ghq"] },
          revision: 1,
          writable: true,
        }),
        subscribe: (listener: () => void) => {
          formListeners.add(listener)
          return () => formListeners.delete(listener)
        },
        set: async () => true,
        unset: async () => true,
      }),
    },
    workspaces: {
      create: async ({ path }: { path: string }) => {
        created.push(path)
        return {
          workspaceId: "new",
          path,
          title: "new",
          sessionIds: [],
          createdAt: "",
          updatedAt: "",
        }
      },
    },
    uiWorkspace: {
      listDirectory: async (path?: string): Promise<DirectoryListing> => {
        listed.push(path ?? "")
        return { path: path ?? "", home: "/home/me", crumbs: [], entries: [], truncated: false }
      },
    },
    remote: {
      get $host() {
        return { home: host.home }
      },
    },
  }

  return {
    ctx: ctx as unknown as ClientContext,
    registrations,
    injected,
    locales,
    formListeners,
    resetListeners,
    listed,
    created,
    host,
    face: () => {
      const entry = registrations[0]
      if (entry === undefined) throw new Error("the seat is not registered")
      return (entry.options.inject as () => Face)()
    },
    dispose() {
      for (const dispose of effects.reverse()) dispose()
    },
  }
}

describe("workspace-picker client half", () => {
  it("waits for the services it reads and writes workspaces with", () => {
    expect(inject).toEqual(
      expect.arrayContaining([
        "slots",
        "locale",
        "configForms",
        "workspaces",
        "uiWorkspace",
        "remote",
      ]),
    )
  })

  it("shadows the blank-session workspace picker above the shipped one", () => {
    const harness = createHarness()
    apply(harness.ctx)

    expect(harness.injected).toEqual([SEAT])
    expect(SEAT).toBe("conversation.hero.workspace")
    expect(harness.registrations).toHaveLength(1)
    const [entry] = harness.registrations
    expect(entry?.options.name).toBe(SEAT)
    expect(entry?.options.priority).toBe(SEAT_PRIORITY)
    expect(SEAT_PRIORITY).toBeLessThan(0)
    expect(entry?.options.locale).toBe(CONFIG_NAMESPACE)
    expect(entry?.component).toBe(WorkspacePicker)
  })

  it("hands the picker its favorites, folder listing, Host facts and workspace creation", async () => {
    const harness = createHarness()
    apply(harness.ctx)
    const face = harness.face()

    expect(face.favorites.getSnapshot()).toEqual(["/home/me/ghq"])
    face.directory.request("/srv")
    await Promise.resolve()
    expect(harness.listed).toEqual(["/srv"])
    await expect(face.createWorkspace({ path: "/srv/app" })).resolves.toMatchObject({
      workspaceId: "new",
    })
    expect(harness.created).toEqual(["/srv/app"])
  })

  it("follows the Host home folder across reconnections", () => {
    const harness = createHarness()
    apply(harness.ctx)
    const { host } = harness.face()
    expect(host.getSnapshot()).toEqual({ home: "/home/me" })

    let notified = 0
    const stop = host.subscribe(() => {
      notified += 1
    })
    harness.host.home = "/home/other"
    for (const listener of harness.resetListeners) listener()
    expect(notified).toBe(1)
    expect(host.getSnapshot()).toEqual({ home: "/home/other" })
    stop()
  })

  it("registers its dictionary and stylesheet and removes everything on teardown", () => {
    const harness = createHarness()
    apply(harness.ctx)

    expect(harness.locales).toEqual([CONFIG_NAMESPACE])
    expect(styleTags).toHaveLength(1)
    expect(styleTags[0]?.dataset.plugin).toBe("@loutres/dsh-plugin-workspace-picker")
    expect(styleTags[0]?.textContent).toContain(".dsh-wp-menu")
    expect(harness.formListeners.size).toBe(1)

    harness.dispose()

    expect(styleTags[0]?.removed).toBe(true)
    expect(harness.locales).toEqual([])
    expect(harness.registrations).toEqual([])
    expect(harness.formListeners.size).toBe(0)
    expect(harness.resetListeners.size).toBe(0)
  })
})
