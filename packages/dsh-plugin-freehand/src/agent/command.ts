import type {
  CollectedOutput,
  DshEnvironment,
  ShellExecRequest,
  ShellExecutor,
  ShellRunResult,
} from "@deepseek-ai/dsh-shell"

export interface Clock {
  now(): number
  after(ms: number, fire: () => void): () => void
}

export interface CommandPorts {
  readonly shell: Pick<ShellExecutor, "resolve" | "execute">
  readonly clock: Clock
  signalNumber(name: NodeJS.Signals): number
}

export interface CommandRequest {
  readonly command: string
  readonly timeoutSeconds: number
  readonly workdir: string
  readonly signal: AbortSignal
  readonly stdoutMaxBytes: number
  readonly dshEnv: DshEnvironment
  readonly sandboxPolicy: ShellExecRequest["sandboxPolicy"]
  readonly env?: Record<string, string>
}

export type CommandRun =
  | {
      kind: "finished"
      exitCode: number
      durationMs: number
      workdir: string
      stdout: CollectedOutput
    }
  | { kind: "timed-out"; timeoutSeconds: number; workdir: string; stdout: CollectedOutput }
  | { kind: "aborted" }

type StopCause = "timeout" | "call-aborted"

export async function runCommand(
  ports: CommandPorts,
  request: CommandRequest,
): Promise<CommandRun> {
  if (request.signal.aborted) return { kind: "aborted" }
  const controller = new AbortController()
  let cause: StopCause | null = null
  const stop = (reason: StopCause) => {
    cause ??= reason
    controller.abort(new Error(`freehand bash: ${reason}`))
  }
  const onCallAbort = () => stop("call-aborted")
  request.signal.addEventListener("abort", onCallAbort, { once: true })
  const cancelTimer = ports.clock.after(request.timeoutSeconds * 1000, () => stop("timeout"))
  const startedAt = ports.clock.now()
  let result: ShellRunResult
  try {
    const spec = ports.shell.resolve({
      command: `exec 2>&1\n${request.command}`,
      workdir: request.workdir,
      onExpiry: "none",
      signal: controller.signal,
      stdoutMaxBytes: request.stdoutMaxBytes,
      dshEnv: request.dshEnv,
      sandboxPolicy: request.sandboxPolicy,
      ...(request.env === undefined ? {} : { env: request.env }),
    })
    result = await (await ports.shell.execute(spec)).result()
  } finally {
    cancelTimer()
    request.signal.removeEventListener("abort", onCallAbort)
  }
  if (cause === "call-aborted") return { kind: "aborted" }
  if (cause === "timeout") {
    return {
      kind: "timed-out",
      timeoutSeconds: request.timeoutSeconds,
      workdir: request.workdir,
      stdout: result.stdout,
    }
  }
  return {
    kind: "finished",
    exitCode: exitCodeOf(ports, result),
    durationMs: ports.clock.now() - startedAt,
    workdir: request.workdir,
    stdout: result.stdout,
  }
}

function exitCodeOf(ports: CommandPorts, result: ShellRunResult): number {
  if (result.exitCode !== null) return result.exitCode
  if (result.signal !== null) return -ports.signalNumber(result.signal)
  throw new Error("freehand bash: the command ended with neither an exit code nor a signal")
}
