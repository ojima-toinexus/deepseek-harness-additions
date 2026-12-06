import type { SessionId } from "../../shared/model"
import type { ObservableSnapshot } from "../types"
import { createStore } from "./store"

export const VISIBILITY_SERVICE = "inboxVisibility"

export type HiddenSource = ObservableSnapshot<ReadonlySet<SessionId>>

export interface InboxVisibility {
  hide(source: HiddenSource): () => void
}

export interface Visibility {
  readonly service: InboxVisibility
  readonly hidden: ObservableSnapshot<ReadonlySet<SessionId>>
}

const NONE: ReadonlySet<SessionId> = new Set()

function sameSet(left: ReadonlySet<SessionId>, right: ReadonlySet<SessionId>): boolean {
  if (left.size !== right.size) return false
  for (const id of left) if (!right.has(id)) return false
  return true
}

export function createVisibility(): Visibility {
  const hidden = createStore<ReadonlySet<SessionId>>(NONE)
  const sources = new Map<HiddenSource, () => void>()

  const recompute = (): void => {
    const next = new Set<SessionId>()
    for (const source of sources.keys()) {
      for (const id of source.getSnapshot()) next.add(id)
    }
    if (!sameSet(next, hidden.getSnapshot())) hidden.set(next)
  }

  return {
    hidden,
    service: {
      hide(source) {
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
