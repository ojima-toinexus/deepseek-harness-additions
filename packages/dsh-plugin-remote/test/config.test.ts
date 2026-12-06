import { describe, expect, it } from "vitest"
import { Config } from "../src/config"

describe("remote config schema", () => {
  it("starts with no trusted destinations", () => {
    expect(Config({}).trustedDestinations.get()).toEqual([])
  })

  it("reads trusted destinations through a live value", () => {
    const parsed = Config({ trustedDestinations: ["10.0.0.0/8", "fd00::/8"] })
    expect(parsed.trustedDestinations.get()).toEqual(["10.0.0.0/8", "fd00::/8"])
  })
})
