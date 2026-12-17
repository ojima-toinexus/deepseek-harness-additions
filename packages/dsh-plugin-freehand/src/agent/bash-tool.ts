import type { Agent } from "@deepseek-ai/dsh-agent"
import { HarnessError } from "@deepseek-ai/dsh-llm"
import type { CollectedOutput } from "@deepseek-ai/dsh-shell"
import {
  TOOL_ABORTED,
  ToolContextUnavailableError,
  type ToolDefinition,
  type ToolResult,
  type ToolResultView,
  type ToolRunContext,
} from "@deepseek-ai/dsh-tools"
import { bashMetaOf, bashText, commandOutputOf, readBashMeta } from "../core/bash-meta"
import { shownOutput, validateBashArguments } from "../core/bash-output"
import { BASH_TOOL_NAME, type BashArguments, type BashStatus } from "../core/types"
import type { CommandRun } from "./command"
import type { FailureKey, FailureNotices } from "./notices"
import { type CommandOutput, messageOf } from "./output"

export interface BashCallPorts {
  syncBefore(): Promise<string[]>
  run(args: BashArguments): Promise<CommandRun>
  readOutput(stdout: CollectedOutput): Promise<CommandOutput>
  syncAfter(): Promise<string[]>
  sandboxNote(): string | null
  statusLine(): string
}

export interface BashToolDeps {
  readonly defaultTimeoutSeconds: number
  readonly maxChars: number
  readonly failures: FailureNotices
  portsFor(exec: ToolRunContext, agent: Agent): BashCallPorts
}

export interface BashValue {
  text: string
  status: BashStatus
  notes: string[]
}

export const DESCRIPTION_PARAMETER =
  "Required: a clear, concise description of what this command does, in active voice and in the person's language. Never use words like 'complex' or 'risk'; just describe what it does. Use plain words, not internal reasoning. Do not echo the command's text, flags or file paths: the person often reads this description without seeing the command. For simple commands (git, npm, standard CLI tools), keep it brief (about 5–10 English words, or similarly concise in the person's language): ls → 'List files in current directory'; git status → 'Show working tree status'; npm install → 'Install package dependencies'. For commands harder to parse at a glance (pipes, obscure flags, etc.), add enough context to clarify what they do: find . -name '*.tmp' -delete → 'Find and delete temporary files recursively'; git reset --hard origin/main → 'Discard all local changes and match remote main'; curl -s url | jq '.data[]' → 'Fetch JSON from URL and extract data array elements'."

export function createBashTool(deps: BashToolDeps): ToolDefinition {
  return {
    name: BASH_TOOL_NAME,
    description: bashDescription(deps.defaultTimeoutSeconds),
    parameters: {
      type: "object",
      properties: {
        command: { type: "string" },
        timeout_s: { type: "integer", description: "seconds before the command is killed" },
        description: { type: "string", description: DESCRIPTION_PARAMETER },
      },
      required: ["command", "description"],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["text", "status", "notes"],
        properties: {
          text: { type: "string" },
          status: {
            oneOf: [
              {
                type: "object",
                additionalProperties: false,
                required: ["kind", "exitCode", "durationMs", "cwd"],
                properties: {
                  kind: { type: "string", const: "exited" },
                  exitCode: { type: "integer" },
                  durationMs: { type: "number" },
                  cwd: { type: "string" },
                },
              },
              {
                type: "object",
                additionalProperties: false,
                required: ["kind", "timeoutSeconds", "cwd"],
                properties: {
                  kind: { type: "string", const: "timed-out" },
                  timeoutSeconds: { type: "integer" },
                  cwd: { type: "string" },
                },
              },
              {
                type: "object",
                additionalProperties: false,
                required: ["kind"],
                properties: { kind: { type: "string", const: "not-run" } },
              },
            ],
          },
          notes: { type: "array", items: { type: "string" } },
        },
      },
      render: (_args, value) => [{ type: "text", text: (value as unknown as BashValue).text }],
      presentationMeta: (_args, value) => {
        const { status, notes } = value as unknown as BashValue
        return bashMetaOf(status, notes)
      },
    },
    execute: async (args, exec) => {
      const agent = exec.agent
      if (agent === undefined) {
        throw new ToolContextUnavailableError("bash: this tool needs a calling agent session")
      }
      const value: BashValue = await runBash(deps, deps.portsFor(exec, agent), args)
      return value
    },
    presentCall: (args) => {
      const command = stringField(args, "command")
      if (command === null) return undefined
      const description = stringField(args, "description")
      return description === null
        ? { card: "terminal", title: command }
        : { card: "terminal", title: command, description }
    },
    presentResult: (_args, result) => presentResult(result),
  }
}

async function runBash(
  deps: BashToolDeps,
  ports: BashCallPorts,
  args: unknown,
): Promise<BashValue> {
  const validated = validateBashArguments(args, deps.defaultTimeoutSeconds)
  if (!validated.ok) {
    return bashValue(validated.error, { kind: "not-run" }, [
      ...guarded("status-line", "the status line", deps.failures, () => ports.statusLine()),
    ])
  }
  const before = await notesOf(
    "transcript-sync-before",
    "syncing transcript.json",
    deps.failures,
    () => ports.syncBefore(),
  )
  const run = await ports.run(validated.arguments)
  if (run.kind === "aborted") throw toolAborted()
  const output = await ports.readOutput(run.stdout)
  const shown = shownOutput({
    output: output.output,
    maxChars: deps.maxChars,
    fullOutputPath: output.fullOutputPath,
  })
  const after = await notesOf(
    "transcript-sync-after",
    "checking transcript.json",
    deps.failures,
    () => ports.syncAfter(),
  )
  return bashValue(shown, statusOf(run), [
    ...output.notes,
    ...before,
    ...after,
    ...guardedNote("sandbox-mode", "the sandbox mode", deps.failures, () => ports.sandboxNote()),
    ...guarded("status-line", "the status line", deps.failures, () => ports.statusLine()),
  ])
}

function bashValue(output: string, status: BashStatus, notes: string[]): BashValue {
  return { text: bashText(output, status, notes), status, notes }
}

async function notesOf(
  key: FailureKey,
  label: string,
  failures: FailureNotices,
  run: () => Promise<string[]>,
): Promise<string[]> {
  try {
    const notes = await run()
    failures.recovered(key)
    return notes
  } catch (error) {
    const message = messageOf(error)
    return failures.isNew(key, message) ? [failureNote(label, message)] : []
  }
}

function guarded(
  key: FailureKey,
  label: string,
  failures: FailureNotices,
  run: () => string,
): string[] {
  try {
    const value = run()
    failures.recovered(key)
    return [value]
  } catch (error) {
    const message = messageOf(error)
    return failures.isNew(key, message) ? [failureNote(label, message)] : []
  }
}

function guardedNote(
  key: FailureKey,
  label: string,
  failures: FailureNotices,
  run: () => string | null,
): string[] {
  try {
    const note = run()
    failures.recovered(key)
    return note === null ? [] : [note]
  } catch (error) {
    const message = messageOf(error)
    return failures.isNew(key, message) ? [failureNote(label, message)] : []
  }
}

function failureNote(label: string, message: string): string {
  return `[harness] ${label} failed: ${message}`
}

function statusOf(run: Exclude<CommandRun, { kind: "aborted" }>): BashStatus {
  return run.kind === "finished"
    ? { kind: "exited", exitCode: run.exitCode, durationMs: run.durationMs, cwd: run.workdir }
    : { kind: "timed-out", timeoutSeconds: run.timeoutSeconds, cwd: run.workdir }
}

function bashDescription(defaultTimeoutSeconds: number): string {
  return (
    "Run a bash command (bash -c) in the working directory of the session. Returns combined stdout+stderr and the " +
    `exit code; the command and the processes it started are killed after timeout_s seconds (default ${defaultTimeoutSeconds}). ` +
    "When the host sandbox is on (read-only or workspace-write mode), processes started in the background stop when the command returns; to wait for a long job, give it a long timeout_s. " +
    "With full access, a job that should keep running can be started detached and logged to a file: nohup CMD > LOG 2>&1 &  then read LOG later. " +
    "In read-only mode commands cannot write files, so transcript.json cannot be edited."
  )
}

function toolAborted(): HarnessError {
  const error = new HarnessError("tool call aborted", TOOL_ABORTED)
  error.name = "AbortError"
  return error
}

function stringField(args: unknown, name: "command" | "description"): string | null {
  if (typeof args !== "object" || args === null) return null
  const value = (args as Record<string, unknown>)[name]
  return typeof value === "string" ? value : null
}

function presentResult(result: ToolResult): ToolResultView | undefined {
  const block = result.content[0]
  if (result.isError || result.content.length !== 1 || block?.type !== "text") return undefined
  const meta = readBashMeta(result.meta)
  if (meta === null) return undefined
  const output = commandOutputOf(block.text, meta)
  if (output === null) return undefined
  return {
    card: "terminal",
    output,
    ...(meta.status.kind === "exited" ? { exitCode: meta.status.exitCode } : {}),
  }
}
