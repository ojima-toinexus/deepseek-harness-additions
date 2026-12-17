import { describe, expect, it } from "vitest"
import { stepIndex } from "../src/client/navigation"

describe("stepIndex", () => {
  it("wraps around with the arrow keys", () => {
    expect(stepIndex(2, 1, 3, true)).toBe(0)
    expect(stepIndex(0, -1, 3, true)).toBe(2)
  })

  it("stops at the ends with page keys", () => {
    expect(stepIndex(1, 10, 3, false)).toBe(2)
    expect(stepIndex(1, -10, 3, false)).toBe(0)
  })

  it("starts from the first or last row without a highlight", () => {
    expect(stepIndex(-1, 1, 3, true)).toBe(0)
    expect(stepIndex(-1, -1, 3, true)).toBe(2)
  })

  it("has nothing to move to in an empty list", () => {
    expect(stepIndex(0, 1, 0, true)).toBe(-1)
  })
})
