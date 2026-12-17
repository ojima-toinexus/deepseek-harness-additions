import { type ChildProcessByStdio, spawn } from "node:child_process"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Readable, Writable } from "node:stream"
import { afterEach, describe, expect, it } from "vitest"
import { type BridgeServer, startBridgeServer } from "../src/agent/bridge-server"
import {
  type BridgeReply,
  type BridgeRequest,
  readBridgeRequest,
} from "../src/core/bridge-protocol"
import { BRIDGE_SCRIPT } from "../src/core/bridge-script"

const TICKET = "e".repeat(64)
const RESET_BODY_FILLER_BYTES = 100_000

interface RunResult {
  readonly code: number | null
  readonly signal: NodeJS.Signals | null
  readonly stdout: string
  readonly stderr: string
}

function summary(result: RunResult): string {
  return `exit code ${result.code} with signal ${result.signal}; stderr ${JSON.stringify(result.stderr)}`
}

function expectCode(result: RunResult, code: number): void {
  expect(result.code, summary(result)).toBe(code)
}

function start(
  script: string,
  args: string[],
  env: Record<string, string>,
  withInput: boolean,
): ChildProcessByStdio<Writable | null, Readable, Readable> {
  const options = { env: { PATH: process.env.PATH ?? "", ...env } }
  return withInput
    ? spawn("bash", [script, ...args], { ...options, stdio: ["pipe", "pipe", "pipe"] })
    : spawn("bash", [script, ...args], { ...options, stdio: ["ignore", "pipe", "pipe"] })
}

function run(
  script: string,
  args: string[],
  env: Record<string, string>,
  stdin?: string,
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = start(script, args, env, stdin !== undefined)
    let stdout = ""
    let stderr = ""
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk
    })
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr += chunk
    })
    child.on("error", reject)
    child.on("close", (code, signal) => resolve({ code, signal, stdout, stderr }))
    if (stdin !== undefined) child.stdin?.end(stdin)
  })
}

interface RefusedAddress {
  readonly url: string
  close(): Promise<void>
}

async function refusedAddress(): Promise<RefusedAddress> {
  const { createServer } = await import("node:net")
  const holder = createServer()
  await new Promise<void>((resolve) => holder.listen(0, "127.0.0.1", resolve))
  const port = (holder.address() as unknown as { port: number }).port
  return {
    url: `127.0.0.2:${port}`,
    close: () => new Promise<void>((resolve) => holder.close(() => resolve())),
  }
}

describe("freehand-tools client", () => {
  let server: BridgeServer | undefined
  let directory: string | undefined

  afterEach(async () => {
    await server?.close(Date.now() + 1000)
    server = undefined
    if (directory !== undefined) await rm(directory, { recursive: true, force: true })
    directory = undefined
  })

  async function install(): Promise<string> {
    directory = await mkdtemp(join(tmpdir(), "freehand-tools-"))
    const path = join(directory, "freehand-tools")
    await writeFile(path, BRIDGE_SCRIPT, { mode: 0o700 })
    return path
  }

  async function serve(handle: (request: BridgeRequest) => BridgeReply | Promise<BridgeReply>) {
    const seen: BridgeRequest[] = []
    server = await startBridgeServer({
      ticket: TICKET,
      maxRequestBytes: 1000,
      maxQueue: 8,
      maxConnections: 16,
      requestTimeoutMs: 30000,
      now: Date.now,
      handle: async (request) => {
        seen.push(request)
        return handle(request)
      },
    })
    return { seen, env: { FREEHAND_TOOLS_URL: server.url, FREEHAND_TOOLS_TICKET: TICKET } }
  }

  it("lists the tools", async () => {
    const script = await install()
    const host = await serve(() => ({ ok: true, text: "web_search  Search the web" }))
    const result = await run(script, ["list"], host.env)
    expect(result).toEqual({
      code: 0,
      signal: null,
      stdout: "web_search  Search the web\n",
      stderr: "",
    })
    expect(host.seen).toEqual([{ ticket: TICKET, op: "list", name: null, body: "" }])
  })

  it("shows one tool schema", async () => {
    const script = await install()
    const host = await serve(() => ({ ok: true, text: "{}" }))
    const result = await run(script, ["schema", "web_search"], host.env)
    expectCode(result, 0)
    expect(host.seen[0]).toMatchObject({ op: "schema", name: "web_search" })
  })

  it("calls a tool with JSON from the command line", async () => {
    const script = await install()
    const host = await serve(() => ({ ok: true, text: "done" }))
    const body = '{"query":"hello"}'
    const result = await run(script, ["call", "web_search", body], host.env)
    expectCode(result, 0)
    expect(result.stdout).toBe("done\n")
    expect(host.seen[0]).toEqual({ ticket: TICKET, op: "call", name: "web_search", body })
  })

  it("calls a tool with JSON from stdin", async () => {
    const script = await install()
    const host = await serve(() => ({ ok: true, text: "from stdin" }))
    const body = '{"query":"a b"}'
    const result = await run(script, ["call", "web_search", "-"], host.env, body)
    expect(result.stdout).toBe("from stdin\n")
    expect(host.seen[0]?.body).toBe(body)
  })

  it("calls a tool with no arguments", async () => {
    const script = await install()
    const host = await serve(() => ({ ok: true, text: "ok" }))
    const result = await run(script, ["call", "get_goal"], host.env)
    expectCode(result, 0)
    expect(host.seen[0]?.body).toBe("{}")
  })

  it("exits with the code of a refused call", async () => {
    const script = await install()
    const host = await serve(() => ({ ok: false, code: 2, text: "no such tool" }))
    const result = await run(script, ["list"], host.env)
    expect(result).toEqual({ code: 2, signal: null, stdout: "no such tool\n", stderr: "" })
  })

  it("says the bridge is not open without its environment", async () => {
    const script = await install()
    const result = await run(script, ["list"], {})
    expectCode(result, 1)
    expect(result.stderr).toBe("freehand-tools: the tools bridge is not open for this command\n")
  })

  it("says the harness is not reachable where no server listens", async () => {
    const script = await install()
    const address = await refusedAddress()
    const result = await run(script, ["list"], {
      FREEHAND_TOOLS_URL: address.url,
      FREEHAND_TOOLS_TICKET: TICKET,
    })
    await address.close()
    expectCode(result, 1)
    expect(result.stderr).toContain("the harness is not reachable")
  })

  it("refuses a bad command line with exit code 2", async () => {
    const script = await install()
    const host = await serve(() => ({ ok: true, text: "x" }))
    for (const args of [[], ["list", "extra"], ["schema"], ["call"], ["unknown"]]) {
      const result = await run(script, args, host.env)
      expectCode(result, 2)
      expect(result.stderr).toMatch(/usage: freehand-tools/)
    }
    expect(host.seen).toEqual([])
  })

  it("says no answer came when the host closes without replying", async () => {
    const script = await install()
    const { createServer } = await import("node:net")
    const mute = createServer((socket) => {
      let buffer = Buffer.alloc(0)
      socket.on("data", (chunk: Buffer) => {
        buffer = Buffer.concat([buffer, chunk])
        if (readBridgeRequest(buffer, { maxRequestBytes: 1000 }).kind === "request") socket.end()
      })
    })
    await new Promise<void>((resolve) => mute.listen(0, "127.0.0.1", resolve))
    const port = (mute.address() as unknown as { port: number }).port
    const result = await run(script, ["list"], {
      FREEHAND_TOOLS_URL: `127.0.0.1:${port}`,
      FREEHAND_TOOLS_TICKET: TICKET,
    })
    await new Promise<void>((resolve) => mute.close(() => resolve()))
    expectCode(result, 1)
    expect(result.stderr).toContain("freehand-tools: no answer from the harness")
  })

  it("says no answer came when the host resets the connection during the request", async () => {
    const script = await install()
    const { createServer } = await import("node:net")
    const reset = createServer((socket) => socket.once("data", () => socket.resetAndDestroy()))
    await new Promise<void>((resolve) => reset.listen(0, "127.0.0.1", resolve))
    const port = (reset.address() as unknown as { port: number }).port
    const body = JSON.stringify({ query: "x".repeat(RESET_BODY_FILLER_BYTES) })
    const result = await run(script, ["call", "web_search", body], {
      FREEHAND_TOOLS_URL: `127.0.0.1:${port}`,
      FREEHAND_TOOLS_TICKET: TICKET,
    })
    await new Promise<void>((resolve) => reset.close(() => resolve()))
    expectCode(result, 1)
    expect(result.stderr).toContain("freehand-tools: no answer from the harness")
  })
})
