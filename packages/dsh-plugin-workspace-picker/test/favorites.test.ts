import { describe, expect, it } from "vitest"
import { normalizeConfig, togglePath } from "../src/client/config"
import { createFavoritesStore } from "../src/client/favorites"
import type { ConfigForm, ConfigFormSnapshot, WorkspacePickerConfig } from "../src/client/types"

function createForm(initial: string[], options: { writable?: boolean; accept?: boolean } = {}) {
  let snapshot: ConfigFormSnapshot<WorkspacePickerConfig> = {
    status: "ready",
    value: { favorites: initial },
    revision: 1,
    writable: options.writable ?? true,
  }
  const listeners = new Set<() => void>()
  const writes: unknown[] = []
  let release: (() => void) | undefined
  const form: ConfigForm<WorkspacePickerConfig> = {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    set: (field, value) => {
      writes.push([field, value])
      return new Promise((resolve) => {
        release = () => {
          if (options.accept !== false) {
            snapshot = { ...snapshot, value: { favorites: value as string[] } }
            for (const listener of listeners) listener()
          }
          resolve(options.accept !== false)
        }
      })
    },
    unset: async () => true,
  }
  return {
    form,
    writes,
    listeners,
    settle: () => release?.(),
    replace(favorites: string[]) {
      snapshot = { ...snapshot, value: { favorites } }
      for (const listener of listeners) listener()
    },
  }
}

describe("config", () => {
  it("keeps the absolute paths of an untrusted list once each", () => {
    expect(normalizeConfig({ favorites: ["/a", "", 3, "relative", "/a", "/b"] as never })).toEqual({
      favorites: ["/a", "/b"],
    })
    expect(normalizeConfig(undefined)).toEqual({ favorites: [] })
  })

  it("adds a path to the end or removes it", () => {
    expect(togglePath(["/a"], "/b")).toEqual(["/a", "/b"])
    expect(togglePath(["/a", "/b"], "/a")).toEqual(["/b"])
  })
})

describe("favorites store", () => {
  it("follows the settings entry", () => {
    const harness = createForm(["/a"])
    const store = createFavoritesStore(harness.form)
    const dispose = store.connect()
    expect(store.getSnapshot()).toEqual(["/a"])

    harness.replace(["/a", "/b"])
    expect(store.getSnapshot()).toEqual(["/a", "/b"])

    dispose()
    expect(harness.listeners.size).toBe(0)
  })

  it("shows a toggle at once and keeps it when the Host accepts it", async () => {
    const harness = createForm(["/a"])
    const store = createFavoritesStore(harness.form)
    store.connect()

    const accepted = store.toggle("/b")
    expect(store.getSnapshot()).toEqual(["/a", "/b"])
    expect(harness.writes).toEqual([["favorites", ["/a", "/b"]]])
    harness.settle()
    await expect(accepted).resolves.toBe(true)
    expect(store.getSnapshot()).toEqual(["/a", "/b"])
  })

  it("goes back to the saved list when the Host refuses the toggle", async () => {
    const harness = createForm(["/a"], { accept: false })
    const store = createFavoritesStore(harness.form)
    store.connect()

    const accepted = store.toggle("/a")
    expect(store.getSnapshot()).toEqual([])
    harness.settle()
    await expect(accepted).resolves.toBe(false)
    expect(store.getSnapshot()).toEqual(["/a"])
  })

  it("refuses a toggle while the settings entry is read-only", async () => {
    const harness = createForm(["/a"], { writable: false })
    const store = createFavoritesStore(harness.form)
    store.connect()

    await expect(store.toggle("/b")).resolves.toBe(false)
    expect(harness.writes).toEqual([])
  })
})
