import type { CollectedOutput } from "@deepseek-ai/dsh-shell"
import {
  assertSupportedJsonSchema,
  ToolContextUnavailableError,
  type ToolRunContext,
  validateJsonSchemaValue,
} from "@deepseek-ai/dsh-tools"
import { describe, expect, it } from "vitest"
import { type BashCallPorts, createBashTool } from "../src/agent/bash-tool"
import type { CommandRun } from "../src/agent/command"
import { FailureNotices } from "../src/agent/notices"
import { bashMetaOf } from "../src/core/bash-meta"

const DESCRIPTION_TEXT =
  "Required: a clear, concise description of what this command does, in active voice and in the person's language. Never use words like 'complex' or 'risk'; just describe what it does. Use plain words, not internal reasoning. Do not echo the command's text, flags or file paths: the person often reads this description without seeing the command. For simple commands (git, npm, standard CLI tools), keep it brief (about 5–10 English words, or similarly concise in the person's language): ls → 'List files in current directory'; git status → 'Show working tree status'; npm install → 'Install package dependencies'. For commands harder to parse at a glance (pipes, obscure flags, etc.), add enough context to clarify what they do: find . -name '*.tmp' -delete → 'Find and delete temporary files recursively'; git reset --hard origin/main → 'Discard all local changes and match remote main'; curl -s url | jq '.data[]' → 'Fetch JSON from URL and extract data array elements'."

const STATUS =
  "[harness] turn 2 | context 10 tokens | total in 10 (cached 0) out 1 | 0.1 min elapsed"

interface Options {
  note?: string | null
  full?: string | null
  notes?: string[]
  failWrite?: boolean
  failReconcile?: boolean
  failStatus?: boolean
  statusError?: string
  sandboxNote?: string
}

function setup(run: CommandRun, options: Options = {}) {
  const calls: string[] = []
  const failures = new FailureNotices()
  const ports: BashCallPorts = {
    syncBefore: async () => {
      calls.push("sync before")
      if (options.failWrite === true) throw new Error("s1 is not a plain directory")
      return []
    },
    syncAfter: async () => {
      calls.push("sync after")
      if (options.failReconcile === true) throw new Error("disk full")
      return options.note === undefined || options.note === null ? [] : [options.note]
    },
    run: async (args) => {
      calls.push(`run ${args.command} ${args.timeoutSeconds}`)
      return run
    },
    readOutput: async (stdout: CollectedOutput) => {
      calls.push("output")
      return {
        output: stdout.text,
        fullOutputPath: options.full ?? null,
        notes: options.notes ?? [],
      }
    },
    sandboxNote: () => options.sandboxNote ?? null,
    statusLine: () => {
      calls.push("status")
      if (options.failStatus === true) throw new Error(options.statusError ?? "provider gone")
      return STATUS
    },
  }
  const agents: unknown[] = []
  const tool = createBashTool({
    defaultTimeoutSeconds: 120,
    maxChars: 8,
    failures,
    portsFor: (_exec, agent) => {
      agents.push(agent)
      return ports
    },
  })
  return { tool, calls, agents, options }
}

function exec(agent: unknown = AGENT): ToolRunContext {
  return {
    callId: "c1",
    rootCallId: "c1",
    name: "bash",
    arguments: {},
    agent,
    signal: new AbortController().signal,
    deferContext: () => {},
    concludeTurn: () => {},
  } as unknown as ToolRunContext
}

const AGENT = { id: "s1" }

const finished: CommandRun = {
  kind: "finished",
  exitCode: 0,
  durationMs: 1200,
  workdir: "/work",
  stdout: { text: "hello\n", truncated: false },
}

describe("bash tool", () => {
  it("has Freehand's schema", () => {
    const { tool } = setup(finished)
    expect(tool.name).toBe("bash")
    expect(tool.parameters).toEqual({
      type: "object",
      properties: {
        command: { type: "string" },
        timeout_s: { type: "integer", description: "seconds before the command is killed" },
        description: { type: "string", description: DESCRIPTION_TEXT },
      },
      required: ["command", "description"],
      additionalProperties: false,
    })
    expect(tool.description).toContain("(default 120)")
    expect(tool.description).toContain(
      "When the host sandbox is on (read-only or workspace-write mode), processes started in the background stop when the command returns; to wait for a long job, give it a long timeout_s.",
    )
    expect(tool.description).toContain(
      "With full access, a job that should keep running can be started detached and logged to a file: nohup CMD > LOG 2>&1 &  then read LOG later.",
    )
    expect(tool.description).toContain(
      "In read-only mode commands cannot write files, so transcript.json cannot be edited.",
    )
    expect(tool.isConcurrencySafe).toBeUndefined()
  })

  it("syncs the transcript, runs the command, checks the transcript and adds the status line", async () => {
    const { tool, calls, agents } = setup(finished, {
      note: "[harness] loaded your edited transcript.json (4 -> 3 items).",
    })
    const value = await tool.execute({ command: "echo hello" }, exec())
    expect(calls).toEqual(["sync before", "run echo hello 120", "output", "sync after", "status"])
    expect(agents).toEqual([AGENT])
    expect(value).toEqual({
      text: `hello\n[exit 0, 1.2s]\n[harness] loaded your edited transcript.json (4 -> 3 items).\n${STATUS}`,
      status: { kind: "exited", exitCode: 0, durationMs: 1200, cwd: "/work" },
      notes: ["[harness] loaded your edited transcript.json (4 -> 3 items).", STATUS],
    })
  })

  it("cuts long output in the middle and names the saved file", async () => {
    const { tool } = setup(
      { ...finished, stdout: { text: "abcdefghijkl", truncated: false } },
      { full: "/s/output/c1.txt" },
    )
    const value = (await tool.execute({ command: "x" }, exec())) as { text: string }
    expect(value.text).toBe(
      `abcd\n…[4 chars truncated; full output: /s/output/c1.txt]…\nijkl\n[exit 0, 1.2s]\n${STATUS}`,
    )
  })

  it("keeps the result when optional parts fail and says what failed", async () => {
    const { tool } = setup(finished, {
      failReconcile: true,
      failStatus: true,
      notes: ["[harness] kept only the tail."],
    })
    const value = (await tool.execute({ command: "echo hello" }, exec())) as { text: string }
    expect(value.text).toBe(
      "hello\n[exit 0, 1.2s]\n[harness] kept only the tail.\n[harness] checking transcript.json failed: disk full\n[harness] the status line failed: provider gone",
    )
  })

  it("reports a repeated optional failure once until it changes or recovers", async () => {
    const { tool, options } = setup(finished, { failStatus: true })
    const first = (await tool.execute({ command: "x" }, exec())) as { text: string }
    const second = (await tool.execute({ command: "x" }, exec())) as { text: string }
    expect(first.text).toContain("[harness] the status line failed: provider gone")
    expect(second.text).not.toContain("the status line failed")
    options.statusError = "provider still gone"
    const third = (await tool.execute({ command: "x" }, exec())) as { text: string }
    expect(third.text).toContain("[harness] the status line failed: provider still gone")
    options.failStatus = false
    const fourth = (await tool.execute({ command: "x" }, exec())) as { text: string }
    expect(fourth.text).toContain(STATUS)
    options.failStatus = true
    const fifth = (await tool.execute({ command: "x" }, exec())) as { text: string }
    expect(fifth.text).toContain("[harness] the status line failed: provider still gone")
  })

  it("reports a repeated sync failure once", async () => {
    const { tool } = setup(finished, { failReconcile: true })
    const first = (await tool.execute({ command: "x" }, exec())) as { text: string }
    const second = (await tool.execute({ command: "x" }, exec())) as { text: string }
    expect(first.text).toContain("[harness] checking transcript.json failed: disk full")
    expect(second.text).not.toContain("checking transcript.json failed")
  })

  it("still runs the command when transcript.json cannot be synced", async () => {
    const { tool, calls } = setup(finished, { failWrite: true })
    const value = (await tool.execute({ command: "echo hello" }, exec())) as { text: string }
    expect(calls).toEqual(["sync before", "run echo hello 120", "output", "sync after", "status"])
    expect(value.text).toBe(
      `hello\n[exit 0, 1.2s]\n[harness] syncing transcript.json failed: s1 is not a plain directory\n${STATUS}`,
    )
  })

  it("tells a changed sandbox mode before the status line", async () => {
    const { tool } = setup(finished, { sandboxNote: "[harness] sandbox mode: read-only." })
    const value = (await tool.execute({ command: "echo hello" }, exec())) as { text: string }
    expect(value.text).toBe(`hello\n[exit 0, 1.2s]\n[harness] sandbox mode: read-only.\n${STATUS}`)
  })

  it("reports a timeout", async () => {
    const { tool } = setup({
      kind: "timed-out",
      timeoutSeconds: 5,
      workdir: "/work",
      stdout: { text: "", truncated: false },
    })
    expect(await tool.execute({ command: "sleep 9", timeout_s: 5 }, exec())).toEqual({
      text: `[killed after 5s timeout]\n${STATUS}`,
      status: { kind: "timed-out", timeoutSeconds: 5, cwd: "/work" },
      notes: [STATUS],
    })
  })

  it("runs a command whose call has no description", async () => {
    const { tool, calls } = setup(finished)
    await tool.execute({ command: "echo hello", description: "Say hello" }, exec())
    await tool.execute({ command: "echo hello" }, exec())
    expect(calls.filter((call) => call.startsWith("run"))).toEqual([
      "run echo hello 120",
      "run echo hello 120",
    ])
  })

  it("runs nothing for a bad timeout and says why", async () => {
    const { tool, calls } = setup(finished)
    expect(await tool.execute({ command: "ls", timeout_s: 0 }, exec())).toEqual({
      text: `bash: timeout_s must be between 1 and 86400 seconds, got 0; the command was not run\n${STATUS}`,
      status: { kind: "not-run" },
      notes: [STATUS],
    })
    expect(calls).toEqual(["status"])
  })

  it("fails as aborted when the call is cancelled", async () => {
    const { tool, calls } = setup({ kind: "aborted" })
    await expect(tool.execute({ command: "sleep 9" }, exec())).rejects.toMatchObject({
      name: "AbortError",
      code: "ABORTED",
    })
    expect(calls).toEqual(["sync before", "run sleep 9 120"])
  })

  it("needs a calling agent", async () => {
    const { tool } = setup(finished)
    const call = { ...exec(), agent: undefined } as unknown as ToolRunContext
    await expect(tool.execute({ command: "ls" }, call)).rejects.toBeInstanceOf(
      ToolContextUnavailableError,
    )
  })

  it("declares an output schema that DSH accepts for every status", async () => {
    const { tool } = setup(finished)
    const schema = tool.output.schema
    assertSupportedJsonSchema(schema)
    const timedOutRun: CommandRun = {
      kind: "timed-out",
      timeoutSeconds: 5,
      workdir: "/work",
      stdout: { text: "", truncated: false },
    }
    const values = [
      await tool.execute({ command: "echo hello" }, exec()),
      await setup(timedOutRun).tool.execute({ command: "sleep 9" }, exec()),
      await tool.execute({ command: "ls", timeout_s: 0 }, exec()),
    ]
    for (const value of values) expect(validateJsonSchemaValue(schema, value)).toEqual([])
    expect(
      validateJsonSchemaValue(schema, { text: "x", status: { kind: "aborted" }, notes: [] }),
    ).not.toEqual([])
  })

  it("renders its text for the model", () => {
    const { tool } = setup(finished)
    const value = { text: "out", status: { kind: "not-run" }, notes: [] }
    expect(tool.output.render({}, value)).toEqual([{ type: "text", text: "out" }])
  })

  it("records the status and the harness lines as presentation data", async () => {
    const { tool } = setup(finished, {
      note: "[harness] loaded your edited transcript.json (4 -> 3 items).",
    })
    const value = await tool.execute({ command: "echo hello" }, exec())
    expect(tool.output.presentationMeta?.({}, value as never)).toEqual(
      bashMetaOf({ kind: "exited", exitCode: 0, durationMs: 1200, cwd: "/work" }, [
        "[harness] loaded your edited transcript.json (4 -> 3 items).",
        STATUS,
      ]),
    )
  })

  it("shows calls as terminal cards", () => {
    const { tool } = setup(finished)
    expect(tool.presentCall?.({ command: "ls -la" })).toEqual({ card: "terminal", title: "ls -la" })
    expect(tool.presentCall?.({ command: "ls -la", description: "List all files" })).toEqual({
      card: "terminal",
      title: "ls -la",
      description: "List all files",
    })
    expect(tool.presentCall?.({ command: "ls", description: 3 })).toEqual({
      card: "terminal",
      title: "ls",
    })
    expect(tool.presentCall?.({})).toBeUndefined()
  })

  it("shows results as terminal cards with the command output only", () => {
    const { tool } = setup(finished)
    const exited = bashMetaOf({ kind: "exited", exitCode: 3, durationMs: 100, cwd: "/w" }, [STATUS])
    const content = [{ type: "text" as const, text: `out\n[exit 3, 0.1s]\n${STATUS}` }]
    expect(
      tool.presentResult?.({ command: "x" }, { content, isError: false, meta: exited }),
    ).toEqual({ card: "terminal", output: "out", exitCode: 3 })
    const timedOut = bashMetaOf({ kind: "timed-out", timeoutSeconds: 5, cwd: "/w" }, [STATUS])
    const killed = [{ type: "text" as const, text: `out\n[killed after 5s timeout]\n${STATUS}` }]
    expect(
      tool.presentResult?.({ command: "x" }, { content: killed, isError: false, meta: timedOut }),
    ).toEqual({ card: "terminal", output: "out" })
  })

  it("leaves results without its presentation data to the generic card", () => {
    const { tool } = setup(finished)
    const content = [{ type: "text" as const, text: "out\n[exit 3, 0.1s]" }]
    const old = { exitCode: 3, timedOut: false }
    expect(tool.presentResult?.({ command: "x" }, { content, isError: false, meta: old })).toBe(
      undefined,
    )
    const meta = bashMetaOf({ kind: "exited", exitCode: 0, durationMs: 100, cwd: "/w" }, [STATUS])
    expect(tool.presentResult?.({ command: "x" }, { content, isError: false, meta })).toBe(
      undefined,
    )
    expect(tool.presentResult?.({ command: "x" }, { content, isError: true })).toBeUndefined()
  })
})
