import { buildSections, type SectionKind, tildePath, type WorkspaceEntry } from "./catalog"
import type { DirectoryState } from "./directory"
import { matchFolders, parsePathQuery } from "./path"
import type { ListPhase } from "./types"

export type PickerRow =
  | { kind: "workspace"; key: string; entry: WorkspaceEntry }
  | {
      kind: "folder"
      key: string
      path: string
      name: string
      self: boolean
      workspace: WorkspaceEntry | undefined
    }

export type GroupHeading =
  | { kind: "section"; section: SectionKind }
  | { kind: "folder"; location: string }

export interface PickerGroup {
  id: string
  heading: GroupHeading
  rows: PickerRow[]
}

export type PickerStatus =
  | { kind: "none" }
  | { kind: "loading-workspaces" }
  | { kind: "no-workspaces" }
  | { kind: "no-match" }
  | { kind: "path-unavailable" }
  | { kind: "home-unknown" }
  | { kind: "path-loading" }
  | { kind: "path-error"; location: string }
  | { kind: "no-folders" }
  | { kind: "truncated" }

export interface PickerView {
  mode: "search" | "path"
  groups: PickerGroup[]
  rows: PickerRow[]
  status: PickerStatus
}

export interface ViewInput {
  entries: readonly WorkspaceEntry[]
  favorites: readonly string[]
  query: string
  phase: ListPhase
  home: string | undefined
  pathAccess: boolean
  directory: DirectoryState
}

export function directoryRequestOf(
  query: string,
  home: string | undefined,
  pathAccess: boolean,
): string | undefined {
  if (!pathAccess) return undefined
  const parsed = parsePathQuery(query, home)
  return parsed?.kind === "path" ? parsed.directory : undefined
}

function pathView(groups: PickerGroup[], status: PickerStatus): PickerView {
  return { mode: "path", groups, rows: groups.flatMap((group) => group.rows), status }
}

function searchView(input: ViewInput): PickerView {
  const { entries, favorites, query, phase } = input
  const sections = buildSections({ entries, favorites, query })
  const groups = sections.map((section) => ({
    id: section.id,
    heading: { kind: "section", section: section.id } as const,
    rows: section.entries.map(
      (entry): PickerRow => ({ kind: "workspace", key: `${section.id}:${entry.id}`, entry }),
    ),
  }))
  const status: PickerStatus =
    entries.length === 0
      ? phase === "pending"
        ? { kind: "loading-workspaces" }
        : { kind: "no-workspaces" }
      : groups.length === 0
        ? { kind: "no-match" }
        : { kind: "none" }
  return { mode: "search", groups, rows: groups.flatMap((group) => group.rows), status }
}

export function buildView(input: ViewInput): PickerView {
  const { entries, query, home, pathAccess, directory } = input
  const parsed = parsePathQuery(query, home)
  if (parsed === undefined) return searchView(input)
  if (!pathAccess) return pathView([], { kind: "path-unavailable" })
  if (parsed.kind === "home-unknown") return pathView([], { kind: "home-unknown" })
  const location = tildePath(parsed.directory, home)
  if (directory.status === "error" && directory.path === parsed.directory) {
    return pathView([], { kind: "path-error", location })
  }
  if (directory.status !== "ready" || directory.path !== parsed.directory) {
    return pathView([], { kind: "path-loading" })
  }
  const byPath = new Map(entries.map((entry) => [entry.path, entry]))
  const folderRow = (path: string, name: string, self: boolean): PickerRow => ({
    kind: "folder",
    key: `folder:${path}`,
    path,
    name,
    self,
    workspace: byPath.get(path),
  })
  const rows = [
    ...(parsed.leaf === "" ? [folderRow(parsed.directory, location, true)] : []),
    ...matchFolders(directory.listing.entries, parsed.leaf).map((entry) =>
      folderRow(entry.path, entry.name, false),
    ),
  ]
  if (rows.length === 0) return pathView([], { kind: "no-folders" })
  return pathView([{ id: "folders", heading: { kind: "folder", location }, rows }], {
    kind: directory.listing.truncated ? "truncated" : "none",
  })
}
