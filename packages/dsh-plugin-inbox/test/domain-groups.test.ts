import { describe, expect, it } from "vitest"
import {
  arrangeGroups,
  groupMembership,
  joinsGroup,
  mergeGroups,
  sameGroups,
} from "../src/domain/groups"

describe("mergeGroups", () => {
  it("joins the groups of every source in order and keeps the first group of an id", () => {
    const merged = mergeGroups([
      [{ id: "bot:a", label: "A", sessionIds: ["1"] }],
      [
        { id: "bot:b", label: "B", sessionIds: ["2"] },
        { id: "bot:a", label: "Other A", sessionIds: ["3"] },
      ],
    ])
    expect(merged).toEqual([
      { id: "bot:a", label: "A", sessionIds: ["1"] },
      { id: "bot:b", label: "B", sessionIds: ["2"] },
    ])
  })
})

describe("groupMembership", () => {
  it("puts a session in the first group that lists it", () => {
    const membership = groupMembership([
      { id: "a", label: "A", sessionIds: ["1", "2"] },
      { id: "b", label: "B", sessionIds: ["2", "3"] },
    ])
    expect([...membership.entries()].map(([id, group]) => [id, group.id])).toEqual([
      ["1", "a"],
      ["2", "a"],
      ["3", "b"],
    ])
  })
})

describe("joinsGroup", () => {
  it("lets only Active and Working sessions move into a group", () => {
    expect(joinsGroup("active")).toBe(true)
    expect(joinsGroup("working")).toBe(true)
    expect(joinsGroup("pinned")).toBe(false)
    expect(joinsGroup("snoozed")).toBe(false)
    expect(joinsGroup("settled")).toBe(false)
  })
})

describe("arrangeGroups", () => {
  it("keeps the group order, sorts each group by the newest return, and drops empty groups", () => {
    const groups = [
      { id: "a", label: "A", sessionIds: ["1", "2", "3"] },
      { id: "empty", label: "Empty", sessionIds: ["9"] },
      { id: "b", label: "B", sessionIds: ["4"] },
    ]
    const arranged = arrangeGroups(groups, [
      { id: "4", group: "b", returnedAt: 50 },
      { id: "2", group: "a", returnedAt: 30 },
      { id: "1", group: "a", returnedAt: 10 },
      { id: "3", group: "a", returnedAt: 30 },
    ])
    expect(arranged).toEqual([
      { id: "a", label: "A", sessionIds: ["2", "3", "1"] },
      { id: "b", label: "B", sessionIds: ["4"] },
    ])
  })
})

describe("sameGroups", () => {
  it("compares ids, labels, and session ids", () => {
    const left = [{ id: "a", label: "A", sessionIds: ["1"] }]
    expect(sameGroups(left, [{ id: "a", label: "A", sessionIds: ["1"] }])).toBe(true)
    expect(sameGroups(left, [{ id: "a", label: "B", sessionIds: ["1"] }])).toBe(false)
    expect(sameGroups(left, [{ id: "a", label: "A", sessionIds: ["2"] }])).toBe(false)
    expect(sameGroups(left, [])).toBe(false)
  })
})
