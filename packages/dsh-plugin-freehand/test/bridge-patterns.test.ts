import { describe, expect, it } from "vitest"
import { isToolReachable, matchesPattern } from "../src/core/bridge-patterns"

describe("bridge patterns", () => {
  it("matches an exact name", () => {
    expect(matchesPattern("web_search", "web_search")).toBe(true)
    expect(matchesPattern("web_search", "web_fetch")).toBe(false)
  })

  it("matches a trailing wildcard", () => {
    expect(matchesPattern("remote_*", "remote_exec")).toBe(true)
    expect(matchesPattern("mcp__*", "mcp__cosense__search_pages")).toBe(true)
    expect(matchesPattern("mcp__*", "web_search")).toBe(false)
  })

  it("matches a middle wildcard", () => {
    expect(matchesPattern("mcp__*__read", "mcp__cosense__read")).toBe(true)
    expect(matchesPattern("mcp__*__read", "mcp__cosense__write")).toBe(false)
    expect(matchesPattern("a*c", "abc")).toBe(true)
    expect(matchesPattern("a*c", "ab")).toBe(false)
  })

  it("matches everything with a lone wildcard", () => {
    expect(matchesPattern("*", "anything")).toBe(true)
    expect(matchesPattern("*", "")).toBe(true)
  })

  it("needs a prefix before a leading wildcard", () => {
    expect(matchesPattern("bash", "bash")).toBe(true)
    expect(matchesPattern("bash", "my_bash")).toBe(false)
    expect(matchesPattern("*bash", "my_bash")).toBe(true)
  })

  it("keeps a name when no deny pattern matches", () => {
    const deny = ["bash", "run_code", "remote_*"]
    expect(isToolReachable("web_search", deny)).toBe(true)
    expect(isToolReachable("bash", deny)).toBe(false)
    expect(isToolReachable("remote_exec", deny)).toBe(false)
    expect(isToolReachable("anything", [])).toBe(true)
  })
})
