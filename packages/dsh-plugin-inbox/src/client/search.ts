import { matchesQuery, normalizeQuery } from "../domain/search"
import type { SessionId } from "../shared/model"
import type { SessionListState, SessionStatusSnapshot } from "./types"
import { type InboxRow, type InboxView, rowsInOrder } from "./view-model"

export interface ContentHit {
  readonly sessionId: SessionId
  readonly snippet: string
}

export interface SearchResult {
  readonly row: InboxRow
  readonly snippet: string | null
}

export function contentQuery(query: string, enabled: boolean): string | null {
  const trimmed = query.trim()
  if (!enabled || trimmed === "") return null
  return trimmed
}

export function searchRows(
  view: InboxView,
  query: string,
  hits: readonly ContentHit[],
  limit: number,
): readonly SearchResult[] {
  if (normalizeQuery(query) === "") return []
  const all = rowsInOrder(view)
  const byId = new Map(all.map((row) => [row.id, row]))
  const results: SearchResult[] = []
  const seen = new Set<SessionId>()
  for (const row of all) {
    if (matchesQuery([row.title ?? "", row.workspace ?? ""], query)) {
      results.push({ row, snippet: null })
      seen.add(row.id)
    }
  }
  for (const hit of hits) {
    const row = byId.get(hit.sessionId)
    if (row === undefined || seen.has(row.id)) continue
    results.push({ row, snippet: hit.snippet })
    seen.add(row.id)
  }
  return results.slice(0, limit)
}

export function attentionCount(
  list: SessionListState,
  statuses: SessionStatusSnapshot,
  archived: ReadonlySet<SessionId>,
  hidden: ReadonlySet<SessionId>,
): number {
  let count = 0
  for (const [id, status] of statuses) {
    const summary = list.byId[id]
    if (summary === undefined || summary.origin === "subagent") continue
    if (archived.has(id) || hidden.has(id)) continue
    if (status.pendingInteraction !== undefined || status.completionUnread) count += 1
  }
  return count
}
