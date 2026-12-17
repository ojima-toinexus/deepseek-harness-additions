import { describe, expect, it } from "vitest"
import { bashMetaOf, bashText, commandOutputOf, readBashMeta } from "../src/core/bash-meta"
import type { BashStatus } from "../src/core/types"

const STATUS_LINE =
  "[harness] turn 2 | context 10 tokens | total in 10 (cached 0) out 1 | 0.1 min elapsed"

const exited: BashStatus = { kind: "exited", exitCode: 0, durationMs: 1234, cwd: "/work" }
const failed: BashStatus = { kind: "exited", exitCode: 2, durationMs: 40, cwd: "/work" }
const timedOut: BashStatus = { kind: "timed-out", timeoutSeconds: 5, cwd: "/work" }
const notRun: BashStatus = { kind: "not-run" }

describe("bash result text", () => {
  it("puts the output, the marker and the notes on their own lines", () => {
    expect(bashText("hello", exited, ["[harness] note", STATUS_LINE])).toBe(
      `hello\n[exit 0, 1.2s]\n[harness] note\n${STATUS_LINE}`,
    )
  })

  it("starts with the marker when there is no output", () => {
    expect(bashText("", failed, [STATUS_LINE])).toBe(`[exit 2, 0.0s]\n${STATUS_LINE}`)
  })

  it("shows a negative exit code for a command stopped by a signal", () => {
    const status: BashStatus = { kind: "exited", exitCode: -15, durationMs: 2000, cwd: "/w" }
    expect(bashText("", status, [])).toBe("[exit -15, 2.0s]")
  })

  it("says when the command was killed by its timeout", () => {
    expect(bashText("partial", timedOut, [STATUS_LINE])).toBe(
      `partial\n[killed after 5s timeout]\n${STATUS_LINE}`,
    )
  })

  it("has no marker when nothing was run", () => {
    expect(bashText("bash: bad timeout; the command was not run", notRun, [STATUS_LINE])).toBe(
      `bash: bad timeout; the command was not run\n${STATUS_LINE}`,
    )
  })
})

describe("command output of a result", () => {
  it.each([
    ["hello\nworld", exited, ["[harness] note", STATUS_LINE]],
    ["", failed, [STATUS_LINE]],
    ["partial", timedOut, [STATUS_LINE]],
    ["bash: bad timeout; the command was not run", notRun, [STATUS_LINE]],
    ["[exit 0, 1.2s]", exited, [STATUS_LINE]],
  ] as const)("gives back the output %j", (output, status, notes) => {
    const meta = bashMetaOf(status, [...notes])
    expect(commandOutputOf(bashText(output, status, notes), meta)).toBe(output)
  })

  it("is null when the text does not end with the marker and the notes", () => {
    const meta = bashMetaOf(exited, [STATUS_LINE])
    expect(commandOutputOf(`hello\n[exit 1, 1.2s]\n${STATUS_LINE}`, meta)).toBeNull()
    expect(commandOutputOf("hello", meta)).toBeNull()
    expect(commandOutputOf(`hello[exit 0, 1.2s]\n${STATUS_LINE}`, meta)).toBeNull()
  })
})

describe("bash presentation data", () => {
  it("names its kind and version", () => {
    expect(bashMetaOf(timedOut, [STATUS_LINE])).toEqual({
      kind: "freehand-bash",
      version: 1,
      status: timedOut,
      notes: [STATUS_LINE],
    })
  })

  it.each([exited, failed, timedOut, notRun])("reads back %j", (status) => {
    const meta = bashMetaOf(status, [STATUS_LINE])
    expect(readBashMeta(JSON.parse(JSON.stringify(meta)))).toEqual(meta)
  })

  it("reads a negative exit code", () => {
    const status: BashStatus = { kind: "exited", exitCode: -15, durationMs: 0, cwd: "/w" }
    expect(readBashMeta(bashMetaOf(status, []))?.status).toEqual(status)
  })

  it.each([
    ["no data", undefined],
    ["the data of results recorded before this card", { exitCode: 3, timedOut: false }],
    ["another tool's data", { cwd: "/work" }],
    ["another kind", { ...bashMetaOf(exited, []), kind: "bash" }],
    ["another version", { ...bashMetaOf(exited, []), version: 2 }],
    ["notes that are not text", { ...bashMetaOf(exited, []), notes: [1] }],
    ["no notes", { kind: "freehand-bash", version: 1, status: exited }],
    ["an unknown status", { ...bashMetaOf(exited, []), status: { kind: "aborted" } }],
    [
      "an exit code that is not a whole number",
      { ...bashMetaOf(exited, []), status: { ...exited, exitCode: 1.5 } },
    ],
    ["a negative duration", { ...bashMetaOf(exited, []), status: { ...exited, durationMs: -1 } }],
    [
      "a status with no working directory",
      { ...bashMetaOf(exited, []), status: { kind: "timed-out", timeoutSeconds: 5 } },
    ],
    [
      "a timeout of zero seconds",
      { ...bashMetaOf(exited, []), status: { ...timedOut, timeoutSeconds: 0 } },
    ],
  ])("is null for %s", (_name, value) => {
    expect(readBashMeta(value)).toBeNull()
  })
})
