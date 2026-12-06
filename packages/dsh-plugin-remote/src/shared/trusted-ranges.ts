import { type IpAddress, ipv4Of, parseIpAddress, prefixMatches } from "./ip"

export type TrustedDestinationProblem = "empty" | "address" | "prefix" | "duplicate"

export class TrustedRangeError extends Error {
  readonly entry: string
  readonly problem: TrustedDestinationProblem

  constructor(entry: string, problem: TrustedDestinationProblem) {
    super(problemMessage(entry, problem))
    this.name = "TrustedRangeError"
    this.entry = entry
    this.problem = problem
  }
}

interface TrustedRange {
  entry: string
  network: IpAddress
  prefix: number
}

type ParsedEntry = { range: TrustedRange } | { problem: TrustedDestinationProblem }

const PREFIX = /^(0|[1-9][0-9]{0,2})$/u

export class TrustedRanges {
  readonly #ranges: readonly TrustedRange[]

  private constructor(ranges: readonly TrustedRange[]) {
    this.#ranges = ranges
  }

  static parse(entries: readonly string[]): TrustedRanges {
    const ranges: TrustedRange[] = []
    for (const [index, entry] of entries.entries()) {
      if (entries.indexOf(entry) !== index) throw new TrustedRangeError(entry, "duplicate")
      const parsed = parseEntry(entry)
      if ("problem" in parsed) throw new TrustedRangeError(entry, parsed.problem)
      ranges.push(parsed.range)
    }
    return new TrustedRanges(ranges)
  }

  get isEmpty(): boolean {
    return this.#ranges.length === 0
  }

  get entries(): string[] {
    return this.#ranges.map((range) => range.entry)
  }

  match(address: string): string | undefined {
    const parsed = parseIpAddress(address)
    if (parsed === undefined) return undefined
    return this.#ranges.find((range) => rangeHolds(range, parsed))?.entry
  }
}

export function trustedDestinationProblem(
  entry: string,
  existing: readonly string[],
): TrustedDestinationProblem | undefined {
  if (existing.includes(entry)) return "duplicate"
  const parsed = parseEntry(entry)
  return "problem" in parsed ? parsed.problem : undefined
}

function rangeHolds(range: TrustedRange, address: IpAddress): boolean {
  if (range.network.family === 4) {
    const v4 = ipv4Of(address)
    return v4 !== undefined && prefixMatches(range.network.bytes, v4, range.prefix)
  }
  return address.family === 6 && prefixMatches(range.network.bytes, address.bytes, range.prefix)
}

function parseEntry(entry: string): ParsedEntry {
  if (entry.length === 0) return { problem: "empty" }
  const parts = entry.split("/")
  const network = parts.length > 2 ? undefined : parseIpAddress(parts[0] as string)
  if (network === undefined) return { problem: "address" }
  const maxPrefix = network.family === 4 ? 32 : 128
  if (parts.length === 1) return { range: { entry, network, prefix: maxPrefix } }
  const text = parts[1] as string
  const prefix = PREFIX.test(text) ? Number(text) : Number.NaN
  if (!Number.isInteger(prefix) || prefix > maxPrefix) return { problem: "prefix" }
  return { range: { entry, network, prefix } }
}

function problemMessage(entry: string, problem: TrustedDestinationProblem): string {
  const quoted = JSON.stringify(entry)
  switch (problem) {
    case "empty":
      return "A trusted destination must not be empty"
    case "address":
      return `${quoted} is not an IPv4 or IPv6 address or a CIDR block such as 10.0.0.0/8`
    case "prefix":
      return `The prefix of ${quoted} must be a whole number from 0 to 32 for IPv4 or 0 to 128 for IPv6`
    case "duplicate":
      return `${quoted} is given more than once`
  }
}
