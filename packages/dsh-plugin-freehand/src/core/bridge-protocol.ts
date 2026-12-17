export const BRIDGE_PROTOCOL_VERSION = "freehand-tools 1"

export const BRIDGE_HEADER_MAX_BYTES = 8192
const TICKET_PATTERN = /^[0-9a-f]{64}$/
const SEPARATOR = "\n\n"

export type BridgeOperation = "list" | "schema" | "call"

export interface BridgeRequest {
  readonly ticket: string
  readonly op: BridgeOperation
  readonly name: string | null
  readonly body: string
}

export type BridgeRequestRead =
  | { readonly kind: "incomplete" }
  | { readonly kind: "malformed"; readonly reason: string }
  | { readonly kind: "request"; readonly request: BridgeRequest }

export type BridgeReply =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly code: 1 | 2; readonly text: string }

export interface BridgeLimits {
  readonly maxRequestBytes: number
}

export interface BridgeRequestHead {
  readonly ticket: string
  readonly op: BridgeOperation
  readonly name: string | null
  readonly bodyLength: number
  readonly bodyStart: number
}

export type BridgeHeadRead =
  | { readonly kind: "incomplete" }
  | { readonly kind: "malformed"; readonly reason: string }
  | { readonly kind: "head"; readonly head: BridgeRequestHead }

export function readBridgeRequestHead(buffer: Buffer, limits: BridgeLimits): BridgeHeadRead {
  const headerEnd = buffer.indexOf(SEPARATOR)
  if (headerEnd < 0) {
    return buffer.length > BRIDGE_HEADER_MAX_BYTES
      ? { kind: "malformed", reason: "the request headers are too large" }
      : { kind: "incomplete" }
  }
  if (headerEnd > BRIDGE_HEADER_MAX_BYTES) {
    return { kind: "malformed", reason: "the request headers are too large" }
  }
  const headers = readHeaders(buffer.subarray(0, headerEnd).toString("utf8"))
  if (typeof headers === "string") return { kind: "malformed", reason: headers }
  const op = headers.get("op")
  if (op !== "list" && op !== "schema" && op !== "call") {
    return { kind: "malformed", reason: "op must be list, schema or call" }
  }
  const ticket = headers.get("ticket")
  if (ticket === undefined || !TICKET_PATTERN.test(ticket)) {
    return { kind: "malformed", reason: "ticket must be 64 hexadecimal characters" }
  }
  const name = headers.get("name")
  if (op !== "list" && (name === undefined || name === "")) {
    return { kind: "malformed", reason: `${op} needs a tool name` }
  }
  if (op === "list" && name !== undefined) {
    return { kind: "malformed", reason: "list takes no tool name" }
  }
  const length = headers.get("length")
  if (op !== "call" && length !== undefined) {
    return { kind: "malformed", reason: `${op} takes no body` }
  }
  if (op === "call" && length === undefined) {
    return { kind: "malformed", reason: "call needs a body length" }
  }
  let bodyLength = 0
  if (op === "call") {
    if (!/^\d+$/.test(length as string)) {
      return { kind: "malformed", reason: "length must be a number" }
    }
    bodyLength = Number(length)
    if (!Number.isSafeInteger(bodyLength) || bodyLength > limits.maxRequestBytes) {
      return {
        kind: "malformed",
        reason: `the body is longer than ${limits.maxRequestBytes} bytes`,
      }
    }
  }
  return {
    kind: "head",
    head: {
      ticket,
      op,
      name: op === "list" ? null : (name as string),
      bodyLength,
      bodyStart: headerEnd + SEPARATOR.length,
    },
  }
}

export function readBridgeRequest(buffer: Buffer, limits: BridgeLimits): BridgeRequestRead {
  const read = readBridgeRequestHead(buffer, limits)
  if (read.kind !== "head") return read
  const { head } = read
  if (head.op !== "call") {
    return {
      kind: "request",
      request: { ticket: head.ticket, op: head.op, name: head.name, body: "" },
    }
  }
  const available = buffer.length - head.bodyStart
  if (available < head.bodyLength) return { kind: "incomplete" }
  if (available > head.bodyLength) {
    return { kind: "malformed", reason: "the request has more bytes than its length" }
  }
  return {
    kind: "request",
    request: {
      ticket: head.ticket,
      op: head.op,
      name: head.name as string,
      body: buffer.subarray(head.bodyStart, head.bodyStart + head.bodyLength).toString("utf8"),
    },
  }
}

export function renderReply(reply: BridgeReply): string {
  const text = reply.text === "" || reply.text.endsWith("\n") ? reply.text : `${reply.text}\n`
  return reply.ok ? `#ok\n${text}` : `#fail ${reply.code}\n${text}`
}

function readHeaders(text: string): Map<string, string> | string {
  const lines = text.split("\n")
  if (lines[0] !== BRIDGE_PROTOCOL_VERSION) {
    return `the first line must be "${BRIDGE_PROTOCOL_VERSION}"`
  }
  const headers = new Map<string, string>()
  for (const line of lines.slice(1)) {
    const at = line.indexOf(": ")
    if (at < 0) return `a header line has no ": " separator: ${line}`
    const key = line.slice(0, at)
    const value = line.slice(at + 2)
    switch (key) {
      case "ticket":
      case "op":
      case "name":
      case "length":
        break
      default:
        return `unknown header: ${key}`
    }
    if (headers.has(key)) return `duplicate header: ${key}`
    headers.set(key, value)
  }
  return headers
}
