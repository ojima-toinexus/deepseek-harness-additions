export interface IpAddress {
  family: 4 | 6
  bytes: readonly number[]
}

const IPV4_PART = /^(0|[1-9][0-9]{0,2})$/u
const IPV6_GROUP = /^[0-9a-fA-F]{1,4}$/u
const MAPPED_PREFIX = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xff]

export function parseIpAddress(text: string): IpAddress | undefined {
  const v4 = parseIpv4(text)
  if (v4 !== undefined) return { family: 4, bytes: v4 }
  const v6 = parseIpv6(text)
  if (v6 !== undefined) return { family: 6, bytes: v6 }
  return undefined
}

export function ipv4Of(address: IpAddress): readonly number[] | undefined {
  if (address.family === 4) return address.bytes
  const mapped = MAPPED_PREFIX.every((byte, index) => address.bytes[index] === byte)
  return mapped ? address.bytes.slice(12) : undefined
}

export function prefixMatches(
  network: readonly number[],
  address: readonly number[],
  prefix: number,
): boolean {
  for (let bit = 0; bit < prefix; bit += 1) {
    const index = Math.floor(bit / 8)
    const mask = 0x80 >> (bit % 8)
    if (((network[index] as number) & mask) !== ((address[index] as number) & mask)) return false
  }
  return true
}

function parseIpv4(text: string): number[] | undefined {
  const parts = text.split(".")
  if (parts.length !== 4) return undefined
  const bytes: number[] = []
  for (const part of parts) {
    if (!IPV4_PART.test(part)) return undefined
    const value = Number(part)
    if (value > 255) return undefined
    bytes.push(value)
  }
  return bytes
}

function parseIpv6(text: string): number[] | undefined {
  const halves = text.split("::")
  if (halves.length > 2) return undefined
  const head = parseGroups(halves[0] as string, halves.length === 1)
  const tail = halves.length === 2 ? parseGroups(halves[1] as string, true) : []
  if (head === undefined || tail === undefined) return undefined
  const missing = 16 - head.length - tail.length
  if (halves.length === 1 ? missing !== 0 : missing < 2) return undefined
  return [...head, ...new Array<number>(missing).fill(0), ...tail]
}

function parseGroups(text: string, allowIpv4Tail: boolean): number[] | undefined {
  if (text.length === 0) return []
  const groups = text.split(":")
  const bytes: number[] = []
  for (const [index, group] of groups.entries()) {
    if (allowIpv4Tail && index === groups.length - 1 && group.includes(".")) {
      const v4 = parseIpv4(group)
      if (v4 === undefined) return undefined
      bytes.push(...v4)
      continue
    }
    if (!IPV6_GROUP.test(group)) return undefined
    const value = Number.parseInt(group, 16)
    bytes.push(value >> 8, value & 0xff)
  }
  return bytes
}
