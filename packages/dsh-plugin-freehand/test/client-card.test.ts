import { describe, expect, it } from "vitest"
import { freehandCardOf, outputLines, promptLabel } from "../src/client/card"
import type { ToolResultBlock } from "../src/client/types"
import { bashMetaOf, bashText } from "../src/core/bash-meta"
import type { BashStatus } from "../src/core/types"

const STATUS_LINE =
  "[harness] turn 2 | context 10 tokens | total in 10 (cached 0) out 1 | 0.1 min elapsed"
const EDIT_NOTE = "[harness] loaded your edited transcript.json (4 -> 3 items)."

function result(
  output: string,
  status: BashStatus,
  notes: string[],
  args: Record<string, unknown> = { command: "ls -la", description: "List all files" },
): ToolResultBlock {
  return {
    kind: "tool-result",
    content: [{ type: "text", text: bashText(output, status, notes) }],
    isError: false,
    meta: bashMetaOf(status, notes),
    call: { name: "bash", argsRaw: JSON.stringify(args) },
  }
}

const exited: BashStatus = { kind: "exited", exitCode: 0, durationMs: 1234, cwd: "/home/me/app" }

describe("freehand card", () => {
  it("splits a result into the command, the output, the status and the harness lines", () => {
    expect(freehandCardOf(result("a\nb", exited, [EDIT_NOTE, STATUS_LINE]))).toEqual({
      command: "ls -la",
      description: "List all files",
      output: "a\nb",
      status: exited,
      notes: [EDIT_NOTE, STATUS_LINE],
    })
  })

  it("keeps a failed, a timed-out and a refused call", () => {
    const failed: BashStatus = { ...exited, exitCode: 2 }
    const timedOut: BashStatus = { kind: "timed-out", timeoutSeconds: 5, cwd: "/w" }
    expect(freehandCardOf(result("", failed, [STATUS_LINE]))?.status).toEqual(failed)
    expect(freehandCardOf(result("part", timedOut, [STATUS_LINE]))?.output).toBe("part")
    const refused = freehandCardOf(result("bash: bad timeout", { kind: "not-run" }, [STATUS_LINE]))
    expect(refused?.output).toBe("bash: bad timeout")
    expect(refused?.notes).toEqual([STATUS_LINE])
  })

  it("keeps the status and shows the whole text when the text was changed after the call", () => {
    const failed: BashStatus = { ...exited, exitCode: 1 }
    const block = { ...result("", failed, [STATUS_LINE]), content: [{ type: "text", text: "cut" }] }
    expect(freehandCardOf(block)).toEqual({
      command: "ls -la",
      description: "List all files",
      output: "cut",
      status: failed,
      notes: [],
    })
  })

  it("has no description when the call gave none or an empty one", () => {
    expect(freehandCardOf(result("", exited, [], { command: "ls" }))?.description).toBeNull()
    expect(
      freehandCardOf(result("", exited, [], { command: "ls", description: " " }))?.description,
    ).toBeNull()
  })

  it.each([
    ["an error result", { ...result("", exited, []), isError: true }],
    [
      "a result recorded before this card",
      { ...result("", exited, []), meta: { exitCode: 0, timedOut: false } },
    ],
    ["a result with no data", { ...result("", exited, []), meta: undefined }],
    ["a result whose call is not loaded", { ...result("", exited, []), call: null }],
    [
      "a result of another tool",
      { ...result("", exited, []), call: { name: "read", argsRaw: "{}" } },
    ],
    ["a call with no command", result("", exited, [], { description: "x" })],
    [
      "a call whose arguments are not JSON",
      { ...result("", exited, []), call: { name: "bash", argsRaw: "{" } },
    ],
    [
      "more than one content block",
      {
        ...result("", exited, []),
        content: [
          { type: "text", text: "[exit 0, 1.2s]" },
          { type: "text", text: "x" },
        ],
      },
    ],
  ] as [string, ToolResultBlock][])("is null for %s", (_name, block) => {
    expect(freehandCardOf(block)).toBeNull()
  })
})

describe("output lines", () => {
  it("splits lines and drops one empty last line", () => {
    expect(outputLines("a\nb\n")).toEqual(["a", "b"])
    expect(outputLines("a\n\nb")).toEqual(["a", "", "b"])
    expect(outputLines("")).toEqual([""])
  })

  it("removes terminal escape codes and keeps what a carriage return leaves", () => {
    expect(outputLines("\u001b[31mred\u001b[0m\r\nok")).toEqual(["red", "ok"])
    expect(outputLines("10%\r50%\r100%")).toEqual(["100%"])
    expect(outputLines("\u001b]0;title\u0007text")).toEqual(["text"])
  })
})

describe("prompt label", () => {
  it("shows the last part of the working directory", () => {
    expect(promptLabel("/home/me/app/")).toBe("app")
    expect(promptLabel("/")).toBe("/")
  })
})
