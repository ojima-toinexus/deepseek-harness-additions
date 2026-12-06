import type { ObservableSnapshot } from "../types"
import { createStore, type KeyValueStorage } from "./store"

export const SHELF_STORAGE_KEY = "dsh-plugin-inbox:shelves"

export type Shelf = "working" | "snoozed" | "settled"

const FIRST_SETTLED_PAGE = 10
const NEXT_SETTLED_PAGE = 25

export interface ShelfState {
  readonly open: Readonly<Record<Shelf, boolean>>
  readonly settledLimit: number
}

export interface ShelfStore extends ObservableSnapshot<ShelfState> {
  toggle(shelf: Shelf): void
  showMoreSettled(): void
}

const INITIAL_OPEN: Readonly<Record<Shelf, boolean>> = {
  working: true,
  snoozed: false,
  settled: false,
}

function decode(value: string | null): Readonly<Record<Shelf, boolean>> {
  if (value === null) return INITIAL_OPEN
  try {
    const parsed: unknown = JSON.parse(value)
    if (typeof parsed !== "object" || parsed === null) return INITIAL_OPEN
    const record = parsed as Record<string, unknown>
    const read = (shelf: Shelf): boolean =>
      typeof record[shelf] === "boolean" ? (record[shelf] as boolean) : INITIAL_OPEN[shelf]
    return { working: read("working"), snoozed: read("snoozed"), settled: read("settled") }
  } catch {
    return INITIAL_OPEN
  }
}

export function createShelfStore(storage: KeyValueStorage): ShelfStore {
  const store = createStore<ShelfState>({
    open: decode(storage.getItem(SHELF_STORAGE_KEY)),
    settledLimit: FIRST_SETTLED_PAGE,
  })
  return {
    getSnapshot: store.getSnapshot,
    subscribe: store.subscribe,
    toggle(shelf) {
      const current = store.getSnapshot()
      const open = { ...current.open, [shelf]: !current.open[shelf] }
      storage.setItem(SHELF_STORAGE_KEY, JSON.stringify(open))
      store.set({
        open,
        settledLimit: shelf === "settled" ? FIRST_SETTLED_PAGE : current.settledLimit,
      })
    },
    showMoreSettled() {
      const current = store.getSnapshot()
      store.set({ ...current, settledLimit: current.settledLimit + NEXT_SETTLED_PAGE })
    },
  }
}
