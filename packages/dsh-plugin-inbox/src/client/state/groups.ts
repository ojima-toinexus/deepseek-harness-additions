import { mergeGroups, type SessionGroup, sameGroups } from "../../domain/groups"
import type { ObservableSnapshot } from "../types"
import { createStore } from "./store"

export const GROUPS_SERVICE = "inboxGroups"

export type GroupSource = ObservableSnapshot<readonly SessionGroup[]>

export interface InboxGroups {
  group(source: GroupSource): () => void
}

export interface Groups {
  readonly service: InboxGroups
  readonly groups: ObservableSnapshot<readonly SessionGroup[]>
}

const NONE: readonly SessionGroup[] = []

export function createGroups(): Groups {
  const groups = createStore<readonly SessionGroup[]>(NONE)
  const sources = new Map<GroupSource, () => void>()

  const recompute = (): void => {
    const next = mergeGroups([...sources.keys()].map((source) => source.getSnapshot()))
    if (!sameGroups(next, groups.getSnapshot())) groups.set(next)
  }

  return {
    groups,
    service: {
      group(source) {
        if (sources.has(source)) return () => {}
        sources.set(source, source.subscribe(recompute))
        recompute()
        return () => {
          const unsubscribe = sources.get(source)
          if (unsubscribe === undefined) return
          unsubscribe()
          sources.delete(source)
          recompute()
        }
      },
    },
  }
}
