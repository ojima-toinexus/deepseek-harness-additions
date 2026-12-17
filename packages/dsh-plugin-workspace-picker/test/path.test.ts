import { describe, expect, it } from "vitest"
import { completionOf, isPathQuery, matchFolders, parsePathQuery } from "../src/client/path"
import type { DirectoryEntry } from "../src/client/types"

const HOME = "/home/me"

function folder(name: string, hidden = false): DirectoryEntry {
  return { name, path: `/home/me/${name}`, hidden }
}

describe("isPathQuery", () => {
  it("treats queries that start with / or ~ as paths", () => {
    expect(isPathQuery("/")).toBe(true)
    expect(isPathQuery("/srv")).toBe(true)
    expect(isPathQuery("~")).toBe(true)
    expect(isPathQuery("~/ghq")).toBe(true)
    expect(isPathQuery("  ~/ghq")).toBe(true)
  })

  it("treats other text as a search", () => {
    expect(isPathQuery("")).toBe(false)
    expect(isPathQuery("dsh")).toBe(false)
    expect(isPathQuery("~other")).toBe(false)
    expect(isPathQuery("11/24")).toBe(false)
  })
})

describe("parsePathQuery", () => {
  it("splits an absolute path into the folder to list and the name being typed", () => {
    expect(parsePathQuery("/home/me/gh", HOME)).toEqual({
      kind: "path",
      directory: "/home/me",
      leaf: "gh",
      tilde: false,
    })
    expect(parsePathQuery("/home/me/ghq/", HOME)).toEqual({
      kind: "path",
      directory: "/home/me/ghq",
      leaf: "",
      tilde: false,
    })
  })

  it("lists the root for /", () => {
    expect(parsePathQuery("/", HOME)).toEqual({
      kind: "path",
      directory: "/",
      leaf: "",
      tilde: false,
    })
    expect(parsePathQuery("/sr", HOME)).toEqual({
      kind: "path",
      directory: "/",
      leaf: "sr",
      tilde: false,
    })
  })

  it("joins repeated slashes", () => {
    expect(parsePathQuery("//home///me", HOME)).toEqual({
      kind: "path",
      directory: "/home",
      leaf: "me",
      tilde: false,
    })
  })

  it("expands ~ to the home directory", () => {
    expect(parsePathQuery("~", HOME)).toEqual({
      kind: "path",
      directory: HOME,
      leaf: "",
      tilde: true,
    })
    expect(parsePathQuery("~/", HOME)).toEqual({
      kind: "path",
      directory: HOME,
      leaf: "",
      tilde: true,
    })
    expect(parsePathQuery("~/ghq/git", HOME)).toEqual({
      kind: "path",
      directory: "/home/me/ghq",
      leaf: "git",
      tilde: true,
    })
  })

  it("reports a ~ path while the home directory is unknown", () => {
    expect(parsePathQuery("~/ghq", undefined)).toEqual({ kind: "home-unknown" })
  })

  it("returns nothing for a search", () => {
    expect(parsePathQuery("dsh", HOME)).toBeUndefined()
  })
})

describe("matchFolders", () => {
  const entries = [
    folder("Documents"),
    folder("dotfiles"),
    folder("ghq"),
    folder(".config", true),
    folder("docs"),
  ]

  it("lists every visible folder for an empty name", () => {
    expect(matchFolders(entries, "").map((entry) => entry.name)).toEqual([
      "Documents",
      "dotfiles",
      "ghq",
      "docs",
    ])
  })

  it("puts folders that start with the name first, ignoring case", () => {
    expect(matchFolders(entries, "do").map((entry) => entry.name)).toEqual([
      "Documents",
      "dotfiles",
      "docs",
    ])
    expect(matchFolders(entries, "files").map((entry) => entry.name)).toEqual(["dotfiles"])
  })

  it("puts the exact name before other prefixes", () => {
    expect(matchFolders(entries, "docs").map((entry) => entry.name)).toEqual(["docs"])
    expect(matchFolders([folder("ab"), folder("a")], "a").map((entry) => entry.name)).toEqual([
      "a",
      "ab",
    ])
  })

  it("shows hidden folders only when the name starts with a dot", () => {
    expect(matchFolders(entries, "conf").map((entry) => entry.name)).toEqual([])
    expect(matchFolders(entries, ".c").map((entry) => entry.name)).toEqual([".config"])
  })
})

describe("completionOf", () => {
  it("writes the folder the way the query was typed, ending with /", () => {
    expect(completionOf("/home/me/ghq", false, HOME)).toBe("/home/me/ghq/")
    expect(completionOf("/home/me/ghq", true, HOME)).toBe("~/ghq/")
    expect(completionOf("/home/me", true, HOME)).toBe("~/")
    expect(completionOf("/", false, HOME)).toBe("/")
  })
})
