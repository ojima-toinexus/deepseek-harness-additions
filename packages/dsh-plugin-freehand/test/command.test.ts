import type { ShellExecRequest, ShellExecSpec, ShellRunResult } from "@deepseek-ai/dsh-shell"
import { describe, expect, it } from "vitest"
import { type CommandPorts, type CommandRequest, runCommand } from "../src/agent/command"

type Behaviour = (spec: ShellExecSpec) => Promise<Partial<ShellRunResult>>

function setup(behaviour: Behaviour) {
  const requests: ShellExecRequest[] = []
  const timers: { ms: number; fire: () => void; cancelled: boolean }[] = []
  let time = 0
  const ports: CommandPorts = {
    shell: {
      resolve: (request) => {
        requests.push(request)
        return {
          ...request,
          workdir: request.workdir ?? "",
          timeoutMs: 600000,
          stdoutMaxBytes: request.stdoutMaxBytes ?? 0,
          onExpiry: request.onExpiry ?? "kill",
          sandboxPolicy: request.sandboxPolicy,
        } as ShellExecSpec
      },
      execute: async (spec) =>
        ({
          result: async () => {
            const partial = await behaviour(spec)
            time += 1500
            return {
              exitCode: 0,
              signal: null,
              timedOut: false,
              aborted: false,
              timeoutMs: 600000,
              stdout: { text: "", truncated: false },
              stderr: { text: "", truncated: false },
              ...partial,
            }
          },
        }) as never,
    },
    clock: {
      now: () => time,
      after: (ms, fire) => {
        const timer = { ms, fire, cancelled: false }
        timers.push(timer)
        return () => {
          timer.cancelled = true
        }
      },
    },
    signalNumber: (name) => (name === "SIGKILL" ? 9 : 15),
  }
  return { ports, requests, timers }
}

function request(signal = new AbortController().signal): CommandRequest {
  return {
    command: "echo hi",
    timeoutSeconds: 30,
    workdir: "/work",
    signal,
    stdoutMaxBytes: 4000000,
    dshEnv: {},
    sandboxPolicy: undefined,
  }
}

function abortedBy(spec: ShellExecSpec): Promise<Partial<ShellRunResult>> {
  return new Promise((resolve) => {
    spec.signal?.addEventListener("abort", () =>
      resolve({
        exitCode: null,
        signal: "SIGTERM",
        aborted: true,
        stdout: { text: "part", truncated: false },
      }),
    )
  })
}

describe("command runner", () => {
  it("runs the command with stderr merged into stdout and no executor deadline", async () => {
    const { ports, requests, timers } = setup(async () => ({
      stdout: { text: "hi\n", truncated: false },
    }))
    const run = await runCommand(ports, request())
    expect(requests[0]).toMatchObject({
      command: "exec 2>&1\necho hi",
      workdir: "/work",
      onExpiry: "none",
      stdoutMaxBytes: 4000000,
      dshEnv: {},
    })
    expect(requests[0]?.timeoutMs).toBeUndefined()
    expect(run).toEqual({
      kind: "finished",
      exitCode: 0,
      durationMs: 1500,
      workdir: "/work",
      stdout: { text: "hi\n", truncated: false },
    })
    expect(timers.map((timer) => [timer.ms, timer.cancelled])).toEqual([[30000, true]])
  })

  it("gives the private signal to the shell, not the call signal", async () => {
    const call = new AbortController()
    const { ports, requests } = setup(async () => ({}))
    await runCommand(ports, request(call.signal))
    expect(requests[0]?.signal).toBeInstanceOf(AbortSignal)
    expect(requests[0]?.signal).not.toBe(call.signal)
  })

  it("does not abort the private signal after the command returned", async () => {
    const call = new AbortController()
    const { ports, requests } = setup(async () => ({}))
    await runCommand(ports, request(call.signal))
    call.abort()
    expect(requests[0]?.signal?.aborted).toBe(false)
  })

  it("kills the command when its timeout passes", async () => {
    const { ports, timers } = setup(abortedBy)
    const pending = runCommand(ports, request())
    await Promise.resolve()
    await Promise.resolve()
    timers[0]?.fire()
    expect(await pending).toEqual({
      kind: "timed-out",
      timeoutSeconds: 30,
      workdir: "/work",
      stdout: { text: "part", truncated: false },
    })
  })

  it("stops the command when the call is aborted", async () => {
    const call = new AbortController()
    const { ports, timers } = setup(abortedBy)
    const pending = runCommand(ports, request(call.signal))
    await Promise.resolve()
    await Promise.resolve()
    call.abort()
    expect(await pending).toEqual({ kind: "aborted" })
    expect(timers[0]?.cancelled).toBe(true)
  })

  it("runs nothing when the call is already aborted", async () => {
    const call = new AbortController()
    call.abort()
    const { ports, requests } = setup(async () => ({}))
    expect(await runCommand(ports, request(call.signal))).toEqual({ kind: "aborted" })
    expect(requests).toEqual([])
  })

  it("reports a command killed by a signal from outside as a negative exit code", async () => {
    const { ports } = setup(async () => ({ exitCode: null, signal: "SIGKILL" }))
    expect(await runCommand(ports, request())).toMatchObject({ kind: "finished", exitCode: -9 })
  })
})
