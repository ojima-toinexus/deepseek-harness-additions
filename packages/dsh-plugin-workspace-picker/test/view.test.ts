import { describe, expect, it } from "vitest"
import { catalogEntries } from "../src/client/catalog"
import type { DirectoryState } from "../src/client/directory"
import type { DirectoryListing, WorkspaceView } from "../src/client/types"
import { buildView, directoryRequestOf, type ViewInput } from "../src/client/view"

const HOME = "/home/me"

function workspace(id: string, path: string, title: string): WorkspaceView {
  return {
    workspaceId: id,
    path,
    title,
    sessionIds: [],
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
  }
}

const entries = catalogEntries({
  workspaces: [
    workspace("ghq", "/home/me/ghq", "ghq"),
    workspace("docs", "/home/me/Documents", "Documents"),
  ],
  sessions: {},
  home: HOME,
  defaultName: "Default workspace",
})

function listing(path: string, names: string[]): DirectoryListing {
  return {
    path,
    home: HOME,
    crumbs: [],
    entries: names.map((name) => ({
      name,
      path: `${path === "/" ? "" : path}/${name}`,
      hidden: name.startsWith("."),
    })),
    truncated: false,
  }
}

function input(overrides: Partial<ViewInput>): ViewInput {
  return {
    entries,
    favorites: [],
    query: "",
    phase: "ready",
    home: HOME,
    pathAccess: true,
    directory: { status: "idle" },
    ...overrides,
  }
}

function ready(path: string, names: string[]): DirectoryState {
  return { status: "ready", path, listing: listing(path, names) }
}

describe("directoryRequestOf", () => {
  it("asks for the folder a path query is typing in", () => {
    expect(directoryRequestOf("~/gh", HOME, true)).toBe(HOME)
    expect(directoryRequestOf("/srv/", HOME, true)).toBe("/srv")
  })

  it("asks for nothing for a search, an unknown home, or without access", () => {
    expect(directoryRequestOf("dsh", HOME, true)).toBeUndefined()
    expect(directoryRequestOf("~/gh", undefined, true)).toBeUndefined()
    expect(directoryRequestOf("/srv", HOME, false)).toBeUndefined()
  })
})

describe("buildView in search mode", () => {
  it("lists the sections and one row per section entry", () => {
    const view = buildView(input({}))
    expect(view.mode).toBe("search")
    expect(view.groups.map((group) => group.id)).toEqual(["all"])
    expect(view.rows.map((row) => row.key)).toEqual(["all:ghq", "all:docs"])
    expect(view.status).toEqual({ kind: "none" })
  })

  it("says the list is loading before the first workspaces arrive", () => {
    expect(buildView(input({ entries: [], phase: "pending" })).status).toEqual({
      kind: "loading-workspaces",
    })
  })

  it("says there is no workspace yet", () => {
    expect(buildView(input({ entries: [] })).status).toEqual({ kind: "no-workspaces" })
  })

  it("says nothing matches a search", () => {
    expect(buildView(input({ query: "zzz" })).status).toEqual({ kind: "no-match" })
  })
})

describe("buildView in path mode", () => {
  it("offers the typed folder and its folders, marking the ones that are workspaces", () => {
    const view = buildView(
      input({ query: "~/", directory: ready(HOME, ["Documents", "ghq", "notes"]) }),
    )
    expect(view.mode).toBe("path")
    expect(view.groups).toHaveLength(1)
    expect(view.groups[0]?.heading).toEqual({ kind: "folder", location: "~" })
    expect(
      view.rows.map((row) =>
        row.kind === "folder" ? [row.path, row.self, row.workspace?.id] : [row.key],
      ),
    ).toEqual([
      ["/home/me", true, undefined],
      ["/home/me/Documents", false, "docs"],
      ["/home/me/ghq", false, "ghq"],
      ["/home/me/notes", false, undefined],
    ])
  })

  it("offers only the folders that match the typed name", () => {
    const view = buildView(input({ query: "~/no", directory: ready(HOME, ["Documents", "notes"]) }))
    expect(view.rows.map((row) => (row.kind === "folder" ? row.name : row.key))).toEqual(["notes"])
  })

  it("says when the Host listed only part of a large folder", () => {
    const listingState: DirectoryState = {
      status: "ready",
      path: HOME,
      listing: { ...listing(HOME, ["notes"]), truncated: true },
    }
    const view = buildView(input({ query: "~/", directory: listingState }))
    expect(view.rows).toHaveLength(2)
    expect(view.status).toEqual({ kind: "truncated" })
  })

  it("says no folder matches the typed name", () => {
    const view = buildView(input({ query: "~/zz", directory: ready(HOME, ["notes"]) }))
    expect(view.rows).toEqual([])
    expect(view.status).toEqual({ kind: "no-folders" })
  })

  it("waits for the listing of the folder being typed in", () => {
    expect(
      buildView(input({ query: "~/no", directory: { status: "loading", path: HOME } })).status,
    ).toEqual({
      kind: "path-loading",
    })
    expect(buildView(input({ query: "~/no", directory: ready("/srv", ["notes"]) })).status).toEqual(
      {
        kind: "path-loading",
      },
    )
  })

  it("reports a folder the Host cannot list", () => {
    const view = buildView(
      input({ query: "/nope/x", directory: { status: "error", path: "/nope", message: "ENOENT" } }),
    )
    expect(view.status).toEqual({ kind: "path-error", location: "/nope" })
  })

  it("reports when adding folders is not allowed or home is unknown", () => {
    expect(buildView(input({ query: "/srv", pathAccess: false })).status).toEqual({
      kind: "path-unavailable",
    })
    expect(buildView(input({ query: "~/srv", home: undefined })).status).toEqual({
      kind: "home-unknown",
    })
  })
})
