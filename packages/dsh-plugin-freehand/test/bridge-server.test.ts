import { connect, type Socket } from "node:net"
import { afterEach, describe, expect, it } from "vitest"
import { type BridgeServer, startBridgeServer } from "../src/agent/bridge-server"
import { mintTicket, ticketMatches } from "../src/agent/bridge-ticket"
import { type BridgeRequest, readBridgeRequest } from "../src/core/bridge-protocol"

const TICKET = "b".repeat(64)

function frame(request: BridgeRequest): string {
  const head = ["freehand-tools 1", `ticket: ${request.ticket}`, `op: ${request.op}`]
  if (request.name !== null) head.push(`name: ${request.name}`)
  if (request.op === "call") head.push(`length: ${Buffer.byteLength(request.body)}`)
  return `${head.join("\n")}\n\n${request.body}`
}

function call(url: string, text: string): Promise<string> {
  const [host, port] = url.split(":") as [string, string]
  return new Promise((resolve, reject) => {
    const socket: Socket = connect(Number(port), host)
    let reply = ""
    socket.setEncoding("utf8")
    socket.on("connect", () => socket.write(text))
    socket.on("data", (chunk: string) => {
      reply += chunk
    })
    socket.on("end", () => resolve(reply))
    socket.on("error", reject)
  })
}

describe("bridge ticket", () => {
  it("mints 64 hexadecimal characters and compares exactly", () => {
    const ticket = mintTicket()
    expect(ticket).toMatch(/^[0-9a-f]{64}$/)
    expect(ticketMatches(ticket, ticket)).toBe(true)
    expect(ticketMatches(ticket, mintTicket())).toBe(false)
    expect(ticketMatches(ticket, ticket.slice(1))).toBe(false)
  })
})

describe("bridge server", () => {
  let server: BridgeServer | undefined

  afterEach(async () => {
    await server?.close(Date.now() + 1000)
    server = undefined
  })

  async function start(
    handle: (
      request: BridgeRequest,
      signal: AbortSignal,
    ) => Promise<{ ok: true; text: string } | { ok: false; code: 1 | 2; text: string }>,
    maxQueue = 8,
    limits: { maxConnections?: number; requestTimeoutMs?: number } = {},
  ) {
    server = await startBridgeServer({
      ticket: TICKET,
      maxRequestBytes: 1000,
      maxQueue,
      maxConnections: limits.maxConnections ?? 16,
      requestTimeoutMs: limits.requestTimeoutMs ?? 30_000,
      now: Date.now,
      handle,
    })
    return server
  }

  it("answers a request with the right ticket", async () => {
    const seen: BridgeRequest[] = []
    const host = await start(async (request) => {
      seen.push(request)
      return { ok: true, text: "two tools" }
    })
    expect(host.url.startsWith("127.0.0.1:")).toBe(true)
    expect(seen).toEqual([])
    const reply = await call(host.url, frame({ ticket: TICKET, op: "list", name: null, body: "" }))
    expect(reply).toBe("#ok\ntwo tools\n")
    expect(seen).toEqual([{ ticket: TICKET, op: "list", name: null, body: "" }])
  })

  it("refuses another ticket", async () => {
    let handled = 0
    const host = await start(async () => {
      handled += 1
      return { ok: true, text: "x" }
    })
    const reply = await call(
      host.url,
      frame({ ticket: "c".repeat(64), op: "list", name: null, body: "" }),
    )
    expect(reply).toBe("#fail 1\nthis tools bridge does not accept this ticket\n")
    expect(handled).toBe(0)
  })

  it("refuses every request after it closes", async () => {
    const host = await start(async () => ({ ok: true, text: "x" }))
    const url = host.url
    await host.close(Date.now() + 1000)
    await expect(
      call(url, frame({ ticket: TICKET, op: "list", name: null, body: "" })),
    ).rejects.toThrow()
  })

  it("refuses a malformed request with exit code 2", async () => {
    const host = await start(async () => ({ ok: true, text: "x" }))
    const reply = await call(host.url, "freehand-tools 2\nticket: x\nop: list\n\n")
    expect(reply.startsWith("#fail 2\n")).toBe(true)
  })

  it("serializes calls and refuses more than the queue holds", async () => {
    let release: (() => void) | undefined
    const first = new Promise<void>((resolve) => {
      release = resolve
    })
    let started: () => void = () => {}
    const running = new Promise<void>((resolve) => {
      started = resolve
    })
    const host = await start(async (request) => {
      if (request.name === "slow") {
        started()
        await first
      }
      return { ok: true, text: request.name ?? "list" }
    }, 1)
    const slow = call(host.url, frame({ ticket: TICKET, op: "call", name: "slow", body: "{}" }))
    await running
    const queued = call(host.url, frame({ ticket: TICKET, op: "call", name: "next", body: "{}" }))
    await new Promise((resolve) => setTimeout(resolve, 20))
    const refused = await call(
      host.url,
      frame({ ticket: TICKET, op: "call", name: "third", body: "{}" }),
    )
    expect(refused).toBe("#fail 1\ntoo many calls at once\n")
    release?.()
    expect(await slow).toBe("#ok\nslow\n")
    expect(await queued).toBe("#ok\nnext\n")
  })

  it("aborts a running call when the client leaves", async () => {
    const aborted = new Promise<boolean>((resolve) => {
      server = undefined
      void start(async (_request, signal) => {
        signal.addEventListener("abort", () => resolve(true), { once: true })
        await new Promise<void>((settle) =>
          signal.addEventListener("abort", () => settle(), { once: true }),
        )
        return { ok: true, text: "late" }
      }).then((host) => {
        server = host
      })
    })
    await new Promise((resolve) => setTimeout(resolve, 5))
    const current = server as BridgeServer
    const [host, port] = current.url.split(":") as [string, string]
    const socket = connect(Number(port), host)
    socket.write(frame({ ticket: TICKET, op: "list", name: null, body: "" }))
    await new Promise((resolve) => setTimeout(resolve, 20))
    socket.destroy()
    expect(await aborted).toBe(true)
  })

  it("refuses a connection over the limit", async () => {
    const host = await start(async () => ({ ok: true, text: "x" }), 8, { maxConnections: 1 })
    const [hostname, port] = host.url.split(":") as [string, string]
    const open = connect(Number(port), hostname)
    await new Promise<void>((resolve) => open.on("connect", () => resolve()))
    const refused = await call(
      host.url,
      frame({ ticket: TICKET, op: "list", name: null, body: "" }),
    )
    expect(refused).toBe("#fail 1\ntoo many connections to the tools bridge\n")
    open.destroy()
  })

  it("closes a request that arrives too slowly", async () => {
    const host = await start(async () => ({ ok: true, text: "x" }), 8, { requestTimeoutMs: 50 })
    const [hostname, port] = host.url.split(":") as [string, string]
    const socket = connect(Number(port), hostname)
    let reply = ""
    socket.setEncoding("utf8")
    await new Promise<void>((resolve) => socket.on("connect", () => resolve()))
    socket.write("freehand-tools 1\n")
    socket.on("data", (chunk: string) => {
      reply += chunk
    })
    await new Promise<void>((resolve) => socket.on("end", () => resolve()))
    expect(reply).toBe("#fail 1\nthe tools bridge request took too long\n")
  })

  it("refuses a wrong ticket before it waits for the body", async () => {
    const host = await start(async () => ({ ok: true, text: "x" }))
    const reply = await call(
      host.url,
      `freehand-tools 1\nticket: ${"c".repeat(64)}\nop: call\nname: web_search\nlength: 900\n\n`,
    )
    expect(reply).toBe("#fail 1\nthis tools bridge does not accept this ticket\n")
  })

  it("closes a request whose headers are too large", async () => {
    const host = await start(async () => ({ ok: true, text: "x" }))
    const reply = await call(host.url, "x".repeat(9000))
    expect(reply).toBe("#fail 2\nthe request headers are too large\n")
  })

  it("waits for a running call to settle before it returns from close", async () => {
    const order: string[] = []
    let started: () => void = () => {}
    const running = new Promise<void>((resolve) => {
      started = resolve
    })
    const host = await start(async (_request, signal) => {
      started()
      await new Promise<void>((settle) =>
        signal.addEventListener("abort", () => settle(), { once: true }),
      )
      order.push("settled")
      return { ok: true, text: "late" }
    })
    void call(host.url, frame({ ticket: TICKET, op: "list", name: null, body: "" })).catch(() => "")
    await running
    expect(await host.close(Date.now() + 1000)).toEqual({ unfinished: [] })
    order.push("closed")
    expect(order).toEqual(["settled", "closed"])
  })

  it("stops waiting at the deadline and names the calls that did not stop", async () => {
    let started: () => void = () => {}
    const running = new Promise<void>((resolve) => {
      started = resolve
    })
    const host = await start(async () => {
      started()
      await new Promise(() => {})
      return { ok: true, text: "late" }
    })
    void call(host.url, frame({ ticket: TICKET, op: "call", name: "slow", body: "{}" })).catch(
      () => "",
    )
    await running
    const startedAt = Date.now()
    expect(await host.close(Date.now())).toEqual({ unfinished: ["slow"] })
    expect(Date.now() - startedAt).toBeLessThan(1000)
  })

  it("closes running calls when the server closes", async () => {
    const seen: AbortSignal[] = []
    let started: () => void = () => {}
    const running = new Promise<void>((resolve) => {
      started = resolve
    })
    const host = await start(async (_request, signal) => {
      seen.push(signal)
      started()
      await new Promise<void>((settle) =>
        signal.addEventListener("abort", () => settle(), { once: true }),
      )
      return { ok: true, text: "late" }
    })
    void call(host.url, frame({ ticket: TICKET, op: "list", name: null, body: "" })).catch(() => "")
    await running
    expect(seen[0]?.aborted).toBe(false)
    await host.close(Date.now() + 1000)
    expect(seen[0]?.aborted).toBe(true)
  })
})

describe("bridge protocol framing on a real socket", () => {
  it("reads a split request only when it is complete", () => {
    const head = Buffer.from(
      `freehand-tools 1\nticket: ${"d".repeat(64)}\nop: call\nname: x\nlength: 4\n\n`,
    )
    expect(readBridgeRequest(head, { maxRequestBytes: 100 })).toEqual({ kind: "incomplete" })
    const rest = Buffer.concat([head, Buffer.from("{}")])
    expect(readBridgeRequest(rest, { maxRequestBytes: 100 })).toEqual({ kind: "incomplete" })
    const full = Buffer.concat([head, Buffer.from("{}\n\n")])
    expect(readBridgeRequest(full, { maxRequestBytes: 100 })).toMatchObject({
      kind: "request",
      request: { body: "{}\n\n" },
    })
  })
})
