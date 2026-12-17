import { describe, expect, it } from "vitest"
import {
  buildSections,
  catalogEntries,
  RECENT_VISIBLE,
  searchEntries,
  tildePath,
  type WorkspaceEntry,
} from "../src/client/catalog"
import type { WorkspaceView } from "../src/client/types"

const HOME = "/home/me"

function workspace(
  id: string,
  path: string,
  title: string,
  sessionIds: string[] = [],
): WorkspaceView {
  return {
    workspaceId: id,
    path,
    title,
    sessionIds,
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
  }
}

const workspaces = [
  workspace("plugins", "/home/me/ghq/github.com/me/my-dsh-plugins", "my-dsh-plugins", ["s1", "s2"]),
  workspace("day24", "/home/me/Documents/2026/11/24", "24", ["s3"]),
  workspace("day25", "/home/me/Documents/2026/11/25", "25", ["s4"]),
  workspace("renamed", "/srv/data/project", "Data", []),
  workspace(
    "default",
    "/home/me/Documents/deepseek-harness/default-workspace",
    "default-workspace",
  ),
]

const sessions = {
  s1: { updatedAt: 100, blank: false },
  s2: { updatedAt: 300, blank: false },
  s3: { updatedAt: 200, blank: false },
  s4: { updatedAt: 900, blank: true },
}

function entries(): WorkspaceEntry[] {
  return catalogEntries({ workspaces, sessions, home: HOME, defaultName: "Default workspace" })
}

function ids(list: readonly WorkspaceEntry[]): string[] {
  return list.map((entry) => entry.id)
}

describe("tildePath", () => {
  it("writes the home directory as ~", () => {
    expect(tildePath("/home/me", HOME)).toBe("~")
    expect(tildePath("/home/me/ghq", HOME)).toBe("~/ghq")
  })

  it("keeps other paths and paths that only share a prefix with home", () => {
    expect(tildePath("/home/meadow", HOME)).toBe("/home/meadow")
    expect(tildePath("/srv", HOME)).toBe("/srv")
  })

  it("keeps the path while the home directory is unknown", () => {
    expect(tildePath("/home/me/ghq", undefined)).toBe("/home/me/ghq")
  })
})

describe("catalogEntries", () => {
  it("keeps the Host order and shows where each workspace lives", () => {
    const list = entries()
    expect(ids(list)).toEqual(["plugins", "day24", "day25", "renamed", "default"])
    expect(list[0]?.location).toBe("~/ghq/github.com/me")
    expect(list[1]?.location).toBe("~/Documents/2026/11")
  })

  it("shows the whole path when the title is not the folder name", () => {
    expect(entries()[3]?.location).toBe("/srv/data/project")
  })

  it("labels the first-use workspace with the localized default name", () => {
    expect(entries()[4]?.title).toBe("Default workspace")
  })

  it("dates each workspace by its latest session that is not blank", () => {
    const [plugins, day24, day25, renamed] = entries()
    expect(plugins?.lastActive).toBe(300)
    expect(day24?.lastActive).toBe(200)
    expect(day25?.lastActive).toBeUndefined()
    expect(renamed?.lastActive).toBeUndefined()
  })
})

describe("searchEntries", () => {
  it("finds workspaces by title words", () => {
    expect(ids(searchEntries(entries(), "dsh plug", []))).toEqual(["plugins"])
  })

  it("finds workspaces by path parts", () => {
    expect(ids(searchEntries(entries(), "11/24", []))).toEqual(["day24"])
    expect(ids(searchEntries(entries(), "documents 2026", []))).toEqual(["day24", "day25"])
  })

  it("searches the path as it is shown, with home written as ~", () => {
    expect(ids(searchEntries(entries(), "home", []))).toEqual([])
    expect(ids(searchEntries(entries(), "ho", []))).toEqual([])
    expect(ids(searchEntries(entries(), "~/ghq", []))).toEqual(["plugins"])
    expect(ids(searchEntries(entries(), "srv", []))).toEqual(["renamed"])
  })

  it("puts an exact title first, then prefixes, then other matches", () => {
    expect(ids(searchEntries(entries(), "24", []))).toEqual(["day24"])
    expect(ids(searchEntries(entries(), "data", []))).toEqual(["renamed"])
  })

  it("breaks ties by favorites, then recent use, then Host order", () => {
    const list = entries()
    expect(ids(searchEntries(list, "2026", []))).toEqual(["day24", "day25"])
    expect(ids(searchEntries(list, "2026", ["/home/me/Documents/2026/11/25"]))).toEqual([
      "day25",
      "day24",
    ])
  })

  it("returns nothing for an empty query", () => {
    expect(searchEntries(entries(), "   ", [])).toEqual([])
  })
})

describe("buildSections", () => {
  it("lists favorites, recent workspaces, then every workspace", () => {
    const sections = buildSections({
      entries: entries(),
      favorites: ["/srv/data/project"],
      query: "",
    })
    expect(sections.map((section) => section.id)).toEqual(["favorites", "recent", "all"])
    expect(ids(sections[0]?.entries ?? [])).toEqual(["renamed"])
    expect(ids(sections[1]?.entries ?? [])).toEqual(["plugins", "day24"])
    expect(ids(sections[2]?.entries ?? [])).toEqual([
      "plugins",
      "day24",
      "day25",
      "renamed",
      "default",
    ])
  })

  it("keeps favorites in the order they were added and skips missing ones", () => {
    const sections = buildSections({
      entries: entries(),
      favorites: ["/gone", "/home/me/Documents/2026/11/25", "/srv/data/project"],
      query: "",
    })
    expect(ids(sections[0]?.entries ?? [])).toEqual(["day25", "renamed"])
  })

  it("leaves recent workspaces out of the recent section when they are favorites", () => {
    const sections = buildSections({
      entries: entries(),
      favorites: ["/home/me/ghq/github.com/me/my-dsh-plugins"],
      query: "",
    })
    expect(ids(sections.find((section) => section.id === "recent")?.entries ?? [])).toEqual([
      "day24",
    ])
  })

  it("shows at most the recent limit", () => {
    const many = Array.from({ length: RECENT_VISIBLE + 2 }, (_, index) =>
      workspace(`w${index}`, `/w${index}`, `w${index}`, [`s${index}`]),
    )
    const rows = Object.fromEntries(
      many.map((_, index) => [`s${index}`, { updatedAt: index, blank: false }]),
    )
    const sections = buildSections({
      entries: catalogEntries({ workspaces: many, sessions: rows, home: HOME, defaultName: "" }),
      favorites: [],
      query: "",
    })
    expect(sections[0]?.id).toBe("recent")
    expect(sections[0]?.entries).toHaveLength(RECENT_VISIBLE)
    expect(sections[0]?.entries[0]?.id).toBe(`w${RECENT_VISIBLE + 1}`)
  })

  it("shows one ranked results section for a query", () => {
    const sections = buildSections({ entries: entries(), favorites: [], query: "plugins" })
    expect(sections.map((section) => section.id)).toEqual(["results"])
  })

  it("shows nothing when the query matches nothing", () => {
    expect(buildSections({ entries: entries(), favorites: [], query: "zzz" })).toEqual([])
  })
})
