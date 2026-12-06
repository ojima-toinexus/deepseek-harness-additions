import type { ObservableSnapshot } from "../types"
import { createStore, type KeyValueStorage } from "./store"

export const MODE_STORAGE_KEY = "dsh-plugin-inbox:view"

export type ViewMode = "inbox" | "workspaces"

export interface ModeStore extends ObservableSnapshot<ViewMode> {
  toggle(): void
}

function decode(value: string | null): ViewMode {
  return value === "workspaces" ? "workspaces" : "inbox"
}

export function createModeStore(storage: KeyValueStorage): ModeStore {
  const store = createStore(decode(storage.getItem(MODE_STORAGE_KEY)))
  return {
    getSnapshot: store.getSnapshot,
    subscribe: store.subscribe,
    toggle() {
      const next: ViewMode = store.getSnapshot() === "inbox" ? "workspaces" : "inbox"
      storage.setItem(MODE_STORAGE_KEY, next)
      store.set(next)
    },
  }
}
