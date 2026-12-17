import { normalizeConfig, samePaths, togglePath } from "./config"
import type { ConfigForm, Observable, WorkspacePickerConfig } from "./types"

export interface FavoritesStore extends Observable<readonly string[]> {
  connect(): () => void
  toggle(path: string): Promise<boolean>
}

export function createFavoritesStore(form: ConfigForm<WorkspacePickerConfig>): FavoritesStore {
  const listeners = new Set<() => void>()
  const read = () => normalizeConfig(form.getSnapshot().value).favorites
  let confirmed: readonly string[] = read()
  let optimistic: readonly string[] | undefined
  let snapshot: readonly string[] = confirmed
  let generation = 0

  const publish = () => {
    const next = optimistic ?? confirmed
    if (next === snapshot) return
    snapshot = next
    for (const listener of [...listeners]) listener()
  }

  const refresh = () => {
    const next = read()
    if (!samePaths(next, confirmed)) confirmed = next
    publish()
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    connect() {
      refresh()
      return form.subscribe(refresh)
    },
    async toggle(path) {
      const state = form.getSnapshot()
      if (state.status !== "ready" || !state.writable) return false
      const next = togglePath(optimistic ?? confirmed, path)
      const ticket = ++generation
      optimistic = next
      publish()
      const accepted = await form.set("favorites", next).catch(() => false)
      if (ticket === generation) {
        optimistic = undefined
        publish()
      }
      return accepted
    },
  }
}
