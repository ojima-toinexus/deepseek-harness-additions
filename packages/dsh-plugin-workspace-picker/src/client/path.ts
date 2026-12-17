import { tildePath } from "./catalog"
import type { DirectoryEntry } from "./types"

export type PathQuery =
  | { kind: "path"; directory: string; leaf: string; tilde: boolean }
  | { kind: "home-unknown" }

export function isPathQuery(query: string): boolean {
  const text = query.trimStart()
  return text.startsWith("/") || text === "~" || text.startsWith("~/")
}

function splitPath(absolute: string): { directory: string; leaf: string } {
  const collapsed = absolute.replace(/\/+/gu, "/")
  const index = collapsed.lastIndexOf("/")
  const leaf = collapsed.slice(index + 1)
  const directory = index === 0 ? "/" : collapsed.slice(0, index)
  return { directory, leaf }
}

export function parsePathQuery(query: string, home: string | undefined): PathQuery | undefined {
  if (!isPathQuery(query)) return undefined
  const text = query.trimStart()
  if (text.startsWith("/")) return { kind: "path", ...splitPath(text), tilde: false }
  if (home === undefined) return { kind: "home-unknown" }
  const rest = text.slice(1)
  if (rest.replace(/\/+/gu, "") === "")
    return { kind: "path", directory: home, leaf: "", tilde: true }
  return { kind: "path", ...splitPath(`${home}${rest}`), tilde: true }
}

export function matchFolders(entries: readonly DirectoryEntry[], leaf: string): DirectoryEntry[] {
  const needle = leaf.toLowerCase()
  const visible = entries.filter((entry) => !entry.hidden || leaf.startsWith("."))
  const exact = visible.filter((entry) => needle !== "" && entry.name === leaf)
  const prefix = visible.filter(
    (entry) => entry.name !== leaf && entry.name.toLowerCase().startsWith(needle),
  )
  const inner = visible.filter(
    (entry) =>
      needle !== "" &&
      !entry.name.toLowerCase().startsWith(needle) &&
      entry.name.toLowerCase().includes(needle),
  )
  return [...exact, ...prefix, ...inner]
}

export function completionOf(path: string, tilde: boolean, home: string | undefined): string {
  const written = tilde ? tildePath(path, home) : path
  return written.endsWith("/") ? written : `${written}/`
}
