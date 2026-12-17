import { describe, expect, it } from "vitest"
import {
  BRIDGE_PROTOCOL_VERSION,
  readBridgeRequest,
  renderReply,
} from "../src/core/bridge-protocol"

const TICKET = "a".repeat(64)
const limits = { maxRequestBytes: 1000 }

function request(headers: string[], body: string | undefined = undefined): Buffer {
  const head = [BRIDGE_PROTOCOL_VERSION, ...headers].join("\n")
  return Buffer.from(body === undefined ? `${head}\n\n` : `${head}\n\n${body}`)
}

function raw(text: string): Buffer {
  return Buffer.from(text)
}

describe("bridge request", () => {
  it("reads a list request", () => {
    const read = readBridgeRequest(request([`ticket: ${TICKET}`, "op: list"]), limits)
    expect(read).toEqual({
      kind: "request",
      request: { ticket: TICKET, op: "list", name: null, body: "" },
    })
  })

  it("reads a schema request", () => {
    const read = readBridgeRequest(
      request([`ticket: ${TICKET}`, "op: schema", "name: web_search"]),
      limits,
    )
    expect(read).toEqual({
      kind: "request",
      request: { ticket: TICKET, op: "schema", name: "web_search", body: "" },
    })
  })

  it("reads a call request by its byte length", () => {
    const body = '{"query":"\u00e9"}'
    const read = readBridgeRequest(
      request(
        [`ticket: ${TICKET}`, "op: call", "name: web_search", `length: ${Buffer.byteLength(body)}`],
        body,
      ),
      limits,
    )
    expect(read).toEqual({
      kind: "request",
      request: { ticket: TICKET, op: "call", name: "web_search", body },
    })
  })

  it("waits for the rest of an incomplete request", () => {
    expect(readBridgeRequest(Buffer.from(`freehand-tools 1\nticket: ${TICKET}`), limits)).toEqual({
      kind: "incomplete",
    })
    const partial = request(
      [`ticket: ${TICKET}`, "op: call", "name: web_search", "length: 10"],
      "01234",
    )
    expect(readBridgeRequest(partial, limits)).toEqual({ kind: "incomplete" })
  })

  it("refuses a request whose headers are too long", () => {
    const read = readBridgeRequest(Buffer.from("x".repeat(9000)), limits)
    expect(read).toMatchObject({ kind: "malformed" })
  })

  it.each([
    ["a wrong version", raw(`freehand-tools 2\nticket: ${TICKET}\nop: list\n\n`)],
    ["no version", raw(`ticket: ${TICKET}\nop: list\n\n`)],
    ["a short ticket", request(["ticket: abc", "op: list"])],
    ["a missing ticket", request(["op: list"])],
    ["an unknown op", request([`ticket: ${TICKET}`, "op: read"])],
    ["a schema without a name", request([`ticket: ${TICKET}`, "op: schema"])],
    ["a list with a name", request([`ticket: ${TICKET}`, "op: list", "name: bash"])],
    ["a call without a length", request([`ticket: ${TICKET}`, "op: call", "name: web_search"])],
    [
      "a call with a bad length",
      request([`ticket: ${TICKET}`, "op: call", "name: web_search", "length: many"]),
    ],
    [
      "a call over the size limit",
      request([`ticket: ${TICKET}`, "op: call", "name: web_search", "length: 1001"], ""),
    ],
    [
      "a call with extra bytes",
      request([`ticket: ${TICKET}`, "op: call", "name: web_search", "length: 2"], "abc"),
    ],
    ["a duplicate header", request([`ticket: ${TICKET}`, `ticket: ${TICKET}`, "op: list"])],
    ["an unknown header", request([`ticket: ${TICKET}`, "op: list", "extra: 1"])],
    ["a header without a value", request([`ticket: ${TICKET}`, "op:list"])],
  ])("refuses %s", (_name, buffer) => {
    expect(readBridgeRequest(buffer, limits)).toMatchObject({ kind: "malformed" })
  })
})

describe("bridge reply", () => {
  it("marks success and keeps the text", () => {
    expect(renderReply({ ok: true, text: "one\ntwo" })).toBe("#ok\none\ntwo\n")
    expect(renderReply({ ok: true, text: "one\n" })).toBe("#ok\none\n")
    expect(renderReply({ ok: true, text: "" })).toBe("#ok\n")
  })

  it("marks a failure with its exit code", () => {
    expect(renderReply({ ok: false, code: 2, text: "no such tool" })).toBe(
      "#fail 2\nno such tool\n",
    )
  })
})
