import { randomBytes, timingSafeEqual } from "node:crypto"

const TICKET_BYTES = 32

export function mintTicket(): string {
  return randomBytes(TICKET_BYTES).toString("hex")
}

export function ticketMatches(expected: string, given: string): boolean {
  if (expected.length !== given.length) return false
  return timingSafeEqual(Buffer.from(expected, "utf8"), Buffer.from(given, "utf8"))
}
