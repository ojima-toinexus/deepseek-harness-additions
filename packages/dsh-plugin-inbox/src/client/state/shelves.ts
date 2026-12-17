import type { ObservableSnapshot } from "../types"
import { createStore, type KeyValueStorage } from "./store"

export const SHELF_STORAGE_KEY = "dsh-plugin-inbox:shelves"

export const GROUP_SHELF_STORAGE_KEY = "dsh-plugin-inbox:group-shelves"

export type Shelf = "working" | "snoozed" | "settled"

const FIRST_SETTLED_PAGE = 10
const NEXT_SETTLED_PAGE = 25

export interface ShelfState {
  readonly open: Readonly<Record<Shelf, boolean>>
  readonly groups: Readonly<Record<string, boolean>>
  readonly settledLimit: number
}

export interface ShelfStore extends ObservableSnapshot<ShelfState> {
  toggle(shelf: Shelf): void
  toggleGroup(group: string): void
  showMoreSettled(): void
}

const INITIAL_OPEN: Readonly<Record<Shelf, boolean>> = {
  working: true,
  snoozed: false,
  settled: false,
}

function parseRecord(value: string | null): Record<string, unknown> | null {
  if (value === null) return null
  try {
    const parsed: unknown = JSON.parse(value)
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null
    return parsed as Record<string, unknown>
  } catch {
    return null
  }
}

function decodeShelves(value: string | null): Readonly<Record<Shelf, boolean>> {
  const record = parseRecord(value)
  if (record === null) return INITIAL_OPEN
  const read = (shelf: Shelf): boolean =>
    typeof record[shelf] === "boolean" ? (record[shelf] as boolean) : INITIAL_OPEN[shelf]
  return { working: read("working"), snoozed: read("snoozed"), settled: read("settled") }
}

function decodeGroups(value: string | null): Readonly<Record<string, boolean>> {
  const record = parseRecord(value)
  if (record === null) return {}
  return Object.fromEntries(
    Object.entries(record).filter(
      (entry): entry is [string, boolean] => typeof entry[1] === "boolean",
    ),
  )
}

export function createShelfStore(storage: KeyValueStorage): ShelfStore {
  const store = createStore<ShelfState>({
    open: decodeShelves(storage.getItem(SHELF_STORAGE_KEY)),
    groups: decodeGroups(storage.getItem(GROUP_SHELF_STORAGE_KEY)),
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
        ...current,
        open,
        settledLimit: shelf === "settled" ? FIRST_SETTLED_PAGE : current.settledLimit,
      })
    },
    toggleGroup(group) {
      const current = store.getSnapshot()
      const groups = { ...current.groups, [group]: current.groups[group] !== true }
      storage.setItem(GROUP_SHELF_STORAGE_KEY, JSON.stringify(groups))
      store.set({ ...current, groups })
    },
    showMoreSettled() {
      const current = store.getSnapshot()
      store.set({ ...current, settledLimit: current.settledLimit + NEXT_SETTLED_PAGE })
    },
  }
}
