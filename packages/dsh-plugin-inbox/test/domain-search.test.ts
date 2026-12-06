import { describe, expect, it } from "vitest"
import { matchesQuery, normalizeQuery } from "../src/domain/search"

describe("normalizeQuery", () => {
  it("trims, lowercases, and collapses spaces", () => {
    expect(normalizeQuery("  Fix   Webhook ")).toBe("fix webhook")
  })
})

describe("matchesQuery", () => {
  it("matches when every word appears in one of the fields", () => {
    expect(matchesQuery(["Fix the webhook", "mni-cloud"], "webhook mni")).toBe(true)
    expect(matchesQuery(["Fix the webhook", "mni-cloud"], "webhook dsh")).toBe(false)
  })

  it("ignores letter case", () => {
    expect(matchesQuery(["T3 Code"], "t3 code")).toBe(true)
  })
})
