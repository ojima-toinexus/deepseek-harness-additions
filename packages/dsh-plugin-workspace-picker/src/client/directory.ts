import type { DirectoryListing, ListDirectory, Observable } from "./types"

export type DirectoryState =
  | { status: "idle" }
  | { status: "loading"; path: string }
  | { status: "ready"; path: string; listing: DirectoryListing }
  | { status: "error"; path: string; message: string }

export interface DirectoryStore extends Observable<DirectoryState> {
  request(path: string | undefined): void
  reset(): void
}

const IDLE: DirectoryState = { status: "idle" }

export function createDirectoryStore(list: ListDirectory): DirectoryStore {
  const listeners = new Set<() => void>()
  const cache = new Map<string, DirectoryListing>()
  let snapshot: DirectoryState = IDLE
  let inflight: AbortController | undefined

  const publish = (next: DirectoryState) => {
    snapshot = next
    for (const listener of [...listeners]) listener()
  }

  const cancel = () => {
    inflight?.abort()
    inflight = undefined
  }

  const currentPath = () => (snapshot.status === "idle" ? undefined : snapshot.path)

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    request(path) {
      if (path === undefined) {
        cancel()
        if (snapshot.status !== "idle") publish(IDLE)
        return
      }
      if (path === currentPath() && snapshot.status !== "error") return
      cancel()
      const cached = cache.get(path)
      if (cached !== undefined) {
        publish({ status: "ready", path, listing: cached })
        return
      }
      const controller = new AbortController()
      inflight = controller
      publish({ status: "loading", path })
      list(path, controller.signal).then(
        (listing) => {
          if (controller.signal.aborted) return
          inflight = undefined
          cache.set(path, listing)
          publish({ status: "ready", path, listing })
        },
        (error: unknown) => {
          if (controller.signal.aborted) return
          inflight = undefined
          publish({
            status: "error",
            path,
            message: error instanceof Error ? error.message : String(error),
          })
        },
      )
    },
    reset() {
      cancel()
      cache.clear()
      if (snapshot.status !== "idle") publish(IDLE)
    },
  }
}
