import { describe, expect, it } from "vitest"
import { createDirectoryStore } from "../src/client/directory"
import type { DirectoryListing } from "../src/client/types"

function listing(path: string, names: string[]): DirectoryListing {
  return {
    path,
    home: "/home/me",
    crumbs: [],
    entries: names.map((name) => ({ name, path: `${path}/${name}`, hidden: false })),
    truncated: false,
  }
}

function createLister() {
  const calls: {
    path: string
    signal: AbortSignal
    resolve: (value: DirectoryListing) => void
    reject: (error: unknown) => void
  }[] = []
  const list = (path: string, signal: AbortSignal) =>
    new Promise<DirectoryListing>((resolve, reject) => {
      calls.push({ path, signal, resolve, reject })
    })
  return { calls, list }
}

async function flush(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
}

describe("directory store", () => {
  it("starts idle", () => {
    const store = createDirectoryStore(createLister().list)
    expect(store.getSnapshot()).toEqual({ status: "idle" })
  })

  it("lists a folder and publishes its folders", async () => {
    const lister = createLister()
    const store = createDirectoryStore(lister.list)
    let notified = 0
    store.subscribe(() => {
      notified += 1
    })

    store.request("/home/me")
    expect(store.getSnapshot()).toEqual({ status: "loading", path: "/home/me" })
    lister.calls[0]?.resolve(listing("/home/me", ["ghq"]))
    await flush()

    expect(store.getSnapshot()).toEqual({
      status: "ready",
      path: "/home/me",
      listing: listing("/home/me", ["ghq"]),
    })
    expect(notified).toBe(2)
  })

  it("asks the Host once per folder until it is reset", async () => {
    const lister = createLister()
    const store = createDirectoryStore(lister.list)

    store.request("/home/me")
    lister.calls[0]?.resolve(listing("/home/me", ["ghq"]))
    await flush()
    store.request("/srv")
    store.request("/home/me")
    expect(store.getSnapshot().status).toBe("ready")
    expect(lister.calls.map((call) => call.path)).toEqual(["/home/me", "/srv"])

    store.reset()
    expect(store.getSnapshot()).toEqual({ status: "idle" })
    store.request("/home/me")
    expect(lister.calls.map((call) => call.path)).toEqual(["/home/me", "/srv", "/home/me"])
  })

  it("cancels the listing it no longer needs and ignores its answer", async () => {
    const lister = createLister()
    const store = createDirectoryStore(lister.list)

    store.request("/a")
    store.request("/b")
    expect(lister.calls[0]?.signal.aborted).toBe(true)
    lister.calls[0]?.resolve(listing("/a", ["x"]))
    await flush()
    expect(store.getSnapshot()).toEqual({ status: "loading", path: "/b" })
  })

  it("reports a folder the Host cannot list", async () => {
    const lister = createLister()
    const store = createDirectoryStore(lister.list)

    store.request("/missing")
    lister.calls[0]?.reject(new Error("directory browse failed: ENOENT: no such folder"))
    await flush()

    expect(store.getSnapshot()).toEqual({
      status: "error",
      path: "/missing",
      message: "directory browse failed: ENOENT: no such folder",
    })
  })

  it("goes idle when no folder is needed", () => {
    const lister = createLister()
    const store = createDirectoryStore(lister.list)
    store.request("/a")
    store.request(undefined)
    expect(lister.calls[0]?.signal.aborted).toBe(true)
    expect(store.getSnapshot()).toEqual({ status: "idle" })
  })
})
