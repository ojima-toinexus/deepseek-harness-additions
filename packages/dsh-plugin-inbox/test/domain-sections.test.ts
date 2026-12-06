import { describe, expect, it } from "vitest"
import type { Placement } from "../src/domain/placement"
import { type ArrangeInput, arrangeSections } from "../src/domain/sections"

function row(
  id: string,
  placement: Partial<Placement>,
  extra: Partial<ArrangeInput> = {},
): ArrangeInput {
  return {
    id,
    placement: {
      section: "active",
      returnedAt: 0,
      settledAt: null,
      snoozedUntil: null,
      woke: false,
      ...placement,
    },
    lastPromptAt: 0,
    pinIndex: null,
    ...extra,
  }
}

describe("arrangeSections", () => {
  it("returns every section, empty when nothing is in it", () => {
    expect(arrangeSections([])).toEqual({
      pinned: [],
      active: [],
      working: [],
      snoozed: [],
      settled: [],
    })
  })

  it("orders each section by its own key", () => {
    const sections = arrangeSections([
      row("p2", { section: "pinned" }, { pinIndex: 1 }),
      row("p1", { section: "pinned" }, { pinIndex: 0 }),
      row("a-old", { returnedAt: 10 }),
      row("a-new", { returnedAt: 30 }),
      row("w-old", { section: "working" }, { lastPromptAt: 5 }),
      row("w-new", { section: "working" }, { lastPromptAt: 50 }),
      row("s-late", { section: "snoozed", snoozedUntil: 900 }),
      row("s-soon", { section: "snoozed", snoozedUntil: 100 }),
      row("d-old", { section: "settled", settledAt: 1 }),
      row("d-new", { section: "settled", settledAt: 2 }),
    ])
    expect(sections).toEqual({
      pinned: ["p1", "p2"],
      active: ["a-new", "a-old"],
      working: ["w-new", "w-old"],
      snoozed: ["s-soon", "s-late"],
      settled: ["d-new", "d-old"],
    })
  })

  it("breaks ties by session id", () => {
    const sections = arrangeSections([row("b", { returnedAt: 5 }), row("a", { returnedAt: 5 })])
    expect(sections.active).toEqual(["a", "b"])
  })
})
