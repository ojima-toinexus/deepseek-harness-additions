import type { SessionListSnapshot, WorkspaceView } from "./types"

export const RECENT_VISIBLE = 5

const DEFAULT_WORKSPACE_TITLE = "default-workspace"

export interface WorkspaceEntry {
  readonly id: string
  readonly title: string
  readonly path: string
  readonly location: string
  readonly displayPath: string
  readonly lastActive: number | undefined
  readonly order: number
}

export type SectionKind = "favorites" | "recent" | "all" | "results"

export interface WorkspaceSection {
  readonly id: SectionKind
  readonly entries: readonly WorkspaceEntry[]
}

export function tildePath(path: string, home: string | undefined): string {
  if (home === undefined) return path
  if (path === home) return "~"
  const prefix = home.endsWith("/") ? home : `${home}/`
  return path.startsWith(prefix) ? `~/${path.slice(prefix.length)}` : path
}

function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1)
}

function parentOf(path: string): string {
  const index = path.lastIndexOf("/")
  return index <= 0 ? "/" : path.slice(0, index)
}

function lastActiveOf(
  workspace: WorkspaceView,
  sessions: SessionListSnapshot["byId"],
): number | undefined {
  let latest: number | undefined
  for (const sessionId of workspace.sessionIds) {
    const session = sessions[sessionId]
    if (session === undefined || session.blank) continue
    if (latest === undefined || session.updatedAt > latest) latest = session.updatedAt
  }
  return latest
}

export function catalogEntries(input: {
  workspaces: readonly WorkspaceView[]
  sessions: SessionListSnapshot["byId"]
  home: string | undefined
  defaultName: string
}): WorkspaceEntry[] {
  const { workspaces, sessions, home, defaultName } = input
  return workspaces.map((workspace, order) => ({
    id: workspace.workspaceId,
    title: workspace.title === DEFAULT_WORKSPACE_TITLE ? defaultName : workspace.title,
    path: workspace.path,
    location: tildePath(
      baseName(workspace.path) === workspace.title ? parentOf(workspace.path) : workspace.path,
      home,
    ),
    displayPath: tildePath(workspace.path, home),
    lastActive: lastActiveOf(workspace, sessions),
    order,
  }))
}

export function tokenize(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/u)
    .filter((token) => token.length > 0)
}

type MatchTier = 0 | 1 | 2 | 3

const WORD_CHAR = /[\p{L}\p{N}]/u

function termTier(field: string, term: string): 1 | 2 | 3 | undefined {
  if (field.startsWith(term)) return 1
  let index = field.indexOf(term)
  if (index < 0) return undefined
  while (index > 0) {
    if (!WORD_CHAR.test(field[index - 1] ?? "")) return 2
    index = field.indexOf(term, index + 1)
  }
  return 3
}

function matchTier(entry: WorkspaceEntry, terms: readonly string[]): MatchTier | undefined {
  const title = entry.title.trim().toLowerCase()
  if (terms.join(" ") === title) return 0
  const fields = [title, entry.displayPath.toLowerCase()]
  let worst: MatchTier = 1
  for (const term of terms) {
    let best: 1 | 2 | 3 | undefined
    for (const field of fields) {
      const tier = termTier(field, term)
      if (tier !== undefined && (best === undefined || tier < best)) best = tier
    }
    if (best === undefined) return undefined
    if (best > worst) worst = best
  }
  return worst
}

function byRecentUse(left: WorkspaceEntry, right: WorkspaceEntry): number {
  return (
    (right.lastActive ?? Number.NEGATIVE_INFINITY) - (left.lastActive ?? Number.NEGATIVE_INFINITY)
  )
}

export function searchEntries(
  entries: readonly WorkspaceEntry[],
  query: string,
  favorites: readonly string[],
): WorkspaceEntry[] {
  const terms = tokenize(query)
  if (terms.length === 0) return []
  const favorite = new Set(favorites)
  const scored: { entry: WorkspaceEntry; tier: MatchTier }[] = []
  for (const entry of entries) {
    const tier = matchTier(entry, terms)
    if (tier !== undefined) scored.push({ entry, tier })
  }
  scored.sort(
    (left, right) =>
      left.tier - right.tier ||
      (favorite.has(left.entry.path) ? 0 : 1) - (favorite.has(right.entry.path) ? 0 : 1) ||
      byRecentUse(left.entry, right.entry) ||
      left.entry.order - right.entry.order,
  )
  return scored.map((item) => item.entry)
}

export function buildSections(input: {
  entries: readonly WorkspaceEntry[]
  favorites: readonly string[]
  query: string
}): WorkspaceSection[] {
  const { entries, favorites, query } = input
  if (tokenize(query).length > 0) {
    const results = searchEntries(entries, query, favorites)
    return results.length === 0 ? [] : [{ id: "results", entries: results }]
  }
  const byPath = new Map(entries.map((entry) => [entry.path, entry]))
  const favoriteEntries = favorites.flatMap((path) => {
    const entry = byPath.get(path)
    return entry === undefined ? [] : [entry]
  })
  const favorite = new Set(favorites)
  const recentEntries = entries
    .filter((entry) => entry.lastActive !== undefined && !favorite.has(entry.path))
    .sort((left, right) => byRecentUse(left, right) || left.order - right.order)
    .slice(0, RECENT_VISIBLE)
  const sections: WorkspaceSection[] = []
  if (favoriteEntries.length > 0) sections.push({ id: "favorites", entries: favoriteEntries })
  if (recentEntries.length > 0) sections.push({ id: "recent", entries: recentEntries })
  if (entries.length > 0) sections.push({ id: "all", entries })
  return sections
}
