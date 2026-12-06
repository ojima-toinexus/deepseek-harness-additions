import { describe, expect, it } from "vitest"
import {
  TrustedRangeError,
  TrustedRanges,
  trustedDestinationProblem,
} from "../src/shared/trusted-ranges"

describe("TrustedRanges.parse", () => {
  it("accepts IPv4 and IPv6 addresses and CIDR blocks", () => {
    const ranges = TrustedRanges.parse(["10.0.0.0/8", "192.168.1.10", "fd00::/8", "2001:db8::1"])
    expect(ranges.isEmpty).toBe(false)
    expect(ranges.entries).toEqual(["10.0.0.0/8", "192.168.1.10", "fd00::/8", "2001:db8::1"])
  })

  it("is empty without entries", () => {
    expect(TrustedRanges.parse([]).isEmpty).toBe(true)
  })

  it.each([
    ["", /empty/],
    ["example.com", /IPv4 or IPv6/],
    ["10.0.0.0/33", /prefix/],
    ["fd00::/129", /prefix/],
    ["10.0.0.0/", /prefix/],
    ["10.0.0.0/8/8", /IPv4 or IPv6/],
    ["10.0.0.0/08", /prefix/],
    [" 10.0.0.1", /IPv4 or IPv6/],
    ["fe80::1%eth0", /IPv4 or IPv6/],
    ["01.2.3.4", /IPv4 or IPv6/],
    ["256.0.0.1", /IPv4 or IPv6/],
    ["1:2:3:4:5:6:7:8:9", /IPv4 or IPv6/],
    ["1::2::3", /IPv4 or IPv6/],
    ["12345::1", /IPv4 or IPv6/],
  ])("rejects %j", (entry, message) => {
    expect(() => TrustedRanges.parse([entry])).toThrow(TrustedRangeError)
    expect(() => TrustedRanges.parse([entry])).toThrow(message)
  })

  it("names the bad entry in the error", () => {
    expect(() => TrustedRanges.parse(["10.0.0.0/8", "lab"])).toThrow(/"lab"/)
  })

  it("rejects an entry given more than once", () => {
    expect(() => TrustedRanges.parse(["10.0.0.0/8", "10.0.0.0/8"])).toThrow(/more than once/)
  })
})

describe("TrustedRanges.match", () => {
  const ranges = TrustedRanges.parse(["10.0.0.0/8", "192.168.1.10", "fd00::/8"])

  it("returns the entry that holds an address", () => {
    expect(ranges.match("10.20.30.40")).toBe("10.0.0.0/8")
    expect(ranges.match("192.168.1.10")).toBe("192.168.1.10")
    expect(ranges.match("fd12:3456::1")).toBe("fd00::/8")
  })

  it("matches an IPv4-mapped IPv6 address against an IPv4 range", () => {
    expect(ranges.match("::ffff:10.1.2.3")).toBe("10.0.0.0/8")
  })

  it("matches the short and the embedded IPv4 forms of IPv6", () => {
    const v6 = TrustedRanges.parse(["2001:db8::/32", "::1", "0.0.0.0/0"])
    expect(v6.match("2001:0db8:0000:0000:0000:0000:0000:0001")).toBe("2001:db8::/32")
    expect(v6.match("0:0:0:0:0:0:0:1")).toBe("::1")
    expect(v6.match("2001:db9::1")).toBeUndefined()
    expect(v6.match("203.0.113.9")).toBe("0.0.0.0/0")
  })

  it("returns undefined for an address outside every range", () => {
    expect(ranges.match("11.0.0.1")).toBeUndefined()
    expect(ranges.match("192.168.1.11")).toBeUndefined()
    expect(ranges.match("fe80::1")).toBeUndefined()
  })

  it("returns undefined for text that is not an IP address", () => {
    expect(ranges.match("example.com")).toBeUndefined()
    expect(ranges.match("fd00::1%eth0")).toBeUndefined()
  })
})
describe("trustedDestinationProblem", () => {
  it("accepts a new address or block", () => {
    expect(trustedDestinationProblem("10.0.0.0/8", [])).toBeUndefined()
    expect(trustedDestinationProblem("fd00::/8", ["10.0.0.0/8"])).toBeUndefined()
  })

  it("names the problem of a bad entry", () => {
    expect(trustedDestinationProblem("", [])).toBe("empty")
    expect(trustedDestinationProblem("lab.example", [])).toBe("address")
    expect(trustedDestinationProblem("10.0.0.0/40", [])).toBe("prefix")
    expect(trustedDestinationProblem("10.0.0.0/8", ["10.0.0.0/8"])).toBe("duplicate")
  })
})
