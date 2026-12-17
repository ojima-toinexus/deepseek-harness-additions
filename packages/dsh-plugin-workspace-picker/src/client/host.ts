import type { HostFacts, Observable } from "./types"

export interface HostStore extends Observable<HostFacts> {
  refresh(): void
}

export function createHostStore(read: () => HostFacts): HostStore {
  const listeners = new Set<() => void>()
  let snapshot: HostFacts = { home: read().home }
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    refresh() {
      const home = read().home
      if (home === snapshot.home) return
      snapshot = { home }
      for (const listener of [...listeners]) listener()
    },
  }
}
