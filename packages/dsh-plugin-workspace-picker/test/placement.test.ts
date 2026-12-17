import { describe, expect, it } from "vitest"
import { isCoarsePointer, placeMenu, viewBoxOf } from "../src/client/placement"

const view = { left: 0, top: 0, width: 1200, height: 800 }

describe("placeMenu", () => {
  it("opens below the anchor, aligned to its left edge", () => {
    const placement = placeMenu(
      { left: 300, top: 200, bottom: 228 },
      { width: 400, height: 300 },
      view,
    )
    expect(placement).toEqual({ left: 300, top: 234, maxHeight: 554 })
  })

  it("stays inside the right edge of the page", () => {
    const placement = placeMenu(
      { left: 1000, top: 200, bottom: 228 },
      { width: 400, height: 300 },
      view,
    )
    expect(placement.left).toBe(788)
  })

  it("opens above the anchor when there is not enough room below", () => {
    const placement = placeMenu(
      { left: 300, top: 700, bottom: 728 },
      { width: 400, height: 300 },
      view,
    )
    expect(placement).toEqual({ left: 300, top: 394, maxHeight: 682 })
  })

  it("keeps opening below when the room above is even smaller", () => {
    const short = { left: 0, top: 0, width: 1200, height: 300 }
    const placement = placeMenu(
      { left: 0, top: 120, bottom: 148 },
      { width: 400, height: 300 },
      short,
    )
    expect(placement.top).toBe(154)
    expect(placement.maxHeight).toBe(134)
  })
})

describe("viewBoxOf", () => {
  it("uses the visual viewport, which leaves out the on-screen keyboard", () => {
    expect(
      viewBoxOf({
        innerWidth: 1000,
        innerHeight: 900,
        visualViewport: { offsetLeft: 0, offsetTop: 40, width: 1000, height: 500 },
      }),
    ).toEqual({ left: 0, top: 40, width: 1000, height: 500 })
  })

  it("uses the window size without a visual viewport", () => {
    expect(viewBoxOf({ innerWidth: 1000, innerHeight: 900 })).toEqual({
      left: 0,
      top: 0,
      width: 1000,
      height: 900,
    })
  })
})

describe("isCoarsePointer", () => {
  it("is true on touch screens only", () => {
    expect(
      isCoarsePointer({ innerWidth: 1, innerHeight: 1, matchMedia: () => ({ matches: true }) }),
    ).toBe(true)
    expect(
      isCoarsePointer({ innerWidth: 1, innerHeight: 1, matchMedia: () => ({ matches: false }) }),
    ).toBe(false)
  })
})
