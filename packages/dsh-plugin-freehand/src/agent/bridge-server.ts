import { type AddressInfo, createServer, type Server, type Socket } from "node:net"
import {
  BRIDGE_HEADER_MAX_BYTES,
  type BridgeReply,
  type BridgeRequest,
  type BridgeRequestHead,
  readBridgeRequest,
  readBridgeRequestHead,
  renderReply,
} from "../core/bridge-protocol"
import { ticketMatches } from "./bridge-ticket"

const HOST = "127.0.0.1"
const HEADER_SEPARATOR = "\n\n"
const CLOSE_DRAIN_MS = 5000
const REFUSED_LINGER_MS = 1000

export interface BridgeHandler {
  handle(request: BridgeRequest, signal: AbortSignal): Promise<BridgeReply>
}

export interface BridgeServerOptions extends BridgeHandler {
  readonly ticket: string
  readonly maxRequestBytes: number
  readonly maxQueue: number
  readonly maxConnections: number
  readonly requestTimeoutMs: number
  now(): number
}

export interface BridgeCloseReport {
  readonly unfinished: readonly string[]
}

export interface BridgeServer {
  readonly url: string
  readonly signal: AbortSignal
  close(deadline: number): Promise<BridgeCloseReport>
}

interface Waiter {
  readonly wake: () => void
  readonly fail: (error: Error) => void
}

export async function startBridgeServer(options: BridgeServerOptions): Promise<BridgeServer> {
  const lifetime = new AbortController()
  const sockets = new Set<Socket>()
  const inflight = new Map<Promise<void>, string>()
  const waiting: Waiter[] = []
  let running = false
  let closed = false

  const release = (): void => {
    const next = waiting.shift()
    if (next === undefined) {
      running = false
      return
    }
    next.wake()
  }

  const obtain = (): Promise<void> => {
    if (!running) {
      running = true
      return Promise.resolve()
    }
    if (waiting.length >= options.maxQueue) {
      return Promise.reject(new Error("too many calls at once"))
    }
    return new Promise<void>((wake, fail) => {
      waiting.push({ wake, fail })
    })
  }

  const reply = async (request: BridgeRequest, signal: AbortSignal): Promise<BridgeReply> => {
    if (!ticketMatches(options.ticket, request.ticket)) {
      return { ok: false, code: 1, text: "this tools bridge does not accept this ticket" }
    }
    if (closed) return { ok: false, code: 1, text: "the tools bridge is closed for this call" }
    try {
      await obtain()
    } catch (error) {
      return { ok: false, code: 1, text: messageOf(error) }
    }
    try {
      return await options.handle(request, signal)
    } finally {
      release()
    }
  }

  const server: Server = createServer((socket) => {
    sockets.add(socket)
    socket.on("close", () => sockets.delete(socket))
    if (sockets.size > options.maxConnections) {
      socket.on("error", () => {})
      const linger = setTimeout(() => socket.destroy(), REFUSED_LINGER_MS)
      socket.on("close", () => clearTimeout(linger))
      socket.end(
        renderReply({ ok: false, code: 1, text: "too many connections to the tools bridge" }),
      )
      return
    }
    const connection = new AbortController()
    let head: BridgeRequestHead | null = null
    let buffer = Buffer.alloc(0)
    let handled = false
    socket.setTimeout(options.requestTimeoutMs)
    socket.on("error", () => connection.abort(new Error("the connection failed")))
    socket.on("timeout", () => {
      if (handled) return
      handled = true
      socket.end(
        renderReply({ ok: false, code: 1, text: "the tools bridge request took too long" }),
      )
    })
    socket.on("close", () => connection.abort(new Error("the client closed the connection")))
    socket.on("data", (chunk: Buffer) => {
      if (handled) return
      const next = Buffer.concat([buffer, chunk])
      if (head === null) {
        if (next.length > BRIDGE_HEADER_MAX_BYTES && next.indexOf(HEADER_SEPARATOR) < 0) {
          handled = true
          socket.end(renderReply({ ok: false, code: 2, text: "the request headers are too large" }))
          return
        }
        buffer = next
        const read = readBridgeRequestHead(buffer, {
          maxRequestBytes: options.maxRequestBytes,
        })
        if (read.kind === "incomplete") return
        if (read.kind === "malformed") {
          handled = true
          socket.end(renderReply({ ok: false, code: 2, text: read.reason }))
          return
        }
        head = read.head
        if (!ticketMatches(options.ticket, head.ticket)) {
          handled = true
          socket.end(
            renderReply({
              ok: false,
              code: 1,
              text: "this tools bridge does not accept this ticket",
            }),
          )
          return
        }
      } else {
        buffer = next
        if (buffer.length > head.bodyStart + head.bodyLength) {
          handled = true
          socket.end(
            renderReply({ ok: false, code: 2, text: "the request has more bytes than its length" }),
          )
          return
        }
      }
      const read = readBridgeRequest(buffer, { maxRequestBytes: options.maxRequestBytes })
      if (read.kind === "incomplete") return
      handled = true
      socket.setTimeout(0)
      if (read.kind === "malformed") {
        socket.end(renderReply({ ok: false, code: 2, text: read.reason }))
        return
      }
      const signal = AbortSignal.any([lifetime.signal, connection.signal])
      const work = reply(read.request, signal).then(
        (answer) => {
          socket.end(renderReply(answer))
        },
        (error) => {
          socket.end(renderReply({ ok: false, code: 1, text: messageOf(error) }))
        },
      )
      inflight.set(work, read.request.name ?? read.request.op)
      void work.finally(() => inflight.delete(work))
    })
  })
  server.unref()
  server.on("error", () => {
    lifetime.abort(new Error("the tools bridge server failed"))
  })

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, HOST, () => {
      server.removeListener("error", reject)
      resolve()
    })
  })
  const address = server.address() as AddressInfo

  return {
    url: `${HOST}:${address.port}`,
    signal: lifetime.signal,
    close: async (deadline) => {
      if (closed) return { unfinished: [] }
      closed = true
      lifetime.abort(new Error("the tools bridge is closed for this call"))
      for (const waiter of waiting.splice(0)) {
        waiter.fail(new Error("the tools bridge is closed for this call"))
      }
      for (const socket of sockets) socket.destroy()
      const unfinished = await drain(inflight, deadline, options.now)
      await new Promise<void>((resolve) => {
        server.close(() => resolve())
      })
      return { unfinished }
    },
  }
}

async function drain(
  inflight: Map<Promise<void>, string>,
  deadline: number,
  now: () => number,
): Promise<readonly string[]> {
  if (inflight.size === 0) return []
  const remaining = Math.min(deadline - now(), CLOSE_DRAIN_MS)
  if (remaining <= 0) return [...new Set(inflight.values())]
  let timer: NodeJS.Timeout | undefined
  const timedOut = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), remaining)
  })
  const settled = Promise.allSettled([...inflight.keys()]).then(() => "settled" as const)
  const outcome = await Promise.race([settled, timedOut])
  if (timer !== undefined) clearTimeout(timer)
  return outcome === "settled" ? [] : [...new Set(inflight.values())]
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
