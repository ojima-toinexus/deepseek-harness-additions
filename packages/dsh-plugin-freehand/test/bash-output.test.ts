import { describe, expect, it } from "vitest"
import {
  exceedsLimit,
  joinLongOutput,
  shownOutput,
  truncateMiddle,
  validateBashArguments,
} from "../src/core/bash-output"

describe("middle truncation", () => {
  it("keeps the head and the tail and names the full output", () => {
    expect(truncateMiddle("abcdefghij", 4, "/out/t001_c1.txt")).toBe(
      "ab\n…[6 chars truncated; full output: /out/t001_c1.txt]…\nij",
    )
  })

  it("gives the tail the larger half of an odd limit", () => {
    expect(truncateMiddle("abcdefghij", 5, null)).toBe("ab\n…[5 chars truncated]…\nhij")
  })

  it("keeps text that fits and text under a limit of zero", () => {
    expect(truncateMiddle("abc", 3, null)).toBe("abc")
    expect(truncateMiddle("abcdef", 0, null)).toBe("abcdef")
  })

  it("counts characters, not UTF-16 units", () => {
    expect(truncateMiddle("😀😀😀😀😀😀", 2, null)).toBe("😀\n…[4 chars truncated]…\n😀")
  })
})

describe("output limits", () => {
  it("says when text is longer than the limit in characters", () => {
    expect(exceedsLimit("abcd", 4)).toBe(false)
    expect(exceedsLimit("abcde", 4)).toBe(true)
    expect(exceedsLimit("😀😀", 2)).toBe(false)
    expect(exceedsLimit("abcdef", 0)).toBe(false)
  })

  it("joins the head and the tail of an output too long to read whole, as Freehand does", () => {
    expect(joinLongOutput("head", "tail", 5000, "/s/output/c1.txt")).toBe(
      "head\n…[5000 bytes omitted here; full output: /s/output/c1.txt]…\ntail",
    )
  })
})

describe("shown output", () => {
  it("drops the trailing newlines", () => {
    expect(shownOutput({ output: "hello\n\n", maxChars: 40000, fullOutputPath: null })).toBe(
      "hello",
    )
  })

  it("is empty when the output is blank", () => {
    expect(shownOutput({ output: " \n", maxChars: 40000, fullOutputPath: null })).toBe("")
  })

  it("truncates long output in the middle", () => {
    expect(shownOutput({ output: "abcdefghij", maxChars: 4, fullOutputPath: "/out/a.txt" })).toBe(
      "ab\n…[6 chars truncated; full output: /out/a.txt]…\nij",
    )
  })
})

describe("bash arguments", () => {
  it("uses the default timeout when none is given", () => {
    expect(validateBashArguments({ command: "ls" }, 120)).toEqual({
      ok: true,
      arguments: { command: "ls", timeoutSeconds: 120 },
    })
    expect(validateBashArguments({ command: "ls", timeout_s: null }, 120)).toEqual({
      ok: true,
      arguments: { command: "ls", timeoutSeconds: 120 },
    })
  })

  it.each([
    [30, 30],
    [30.9, 30],
    ["30", 30],
    [" 45 ", 45],
    [86400, 86400],
  ])("reads timeout_s %j as %d seconds", (timeout, seconds) => {
    expect(validateBashArguments({ command: "ls", timeout_s: timeout }, 120)).toEqual({
      ok: true,
      arguments: { command: "ls", timeoutSeconds: seconds },
    })
  })

  it("needs an object", () => {
    expect(validateBashArguments("ls", 120)).toEqual({
      ok: false,
      error: "bash: arguments must be a JSON object; nothing was run",
    })
  })

  it("needs a command string", () => {
    expect(validateBashArguments({ cmd: "ls" }, 120)).toEqual({
      ok: false,
      error:
        'bash: missing or invalid argument(s) command; nothing was run. Received: {"cmd":"ls"}',
    })
  })

  it("cuts the received arguments at 500 characters", () => {
    const result = validateBashArguments({ cmd: "x".repeat(600) }, 120)
    expect(result.ok === false && result.error.length).toBe(
      "bash: missing or invalid argument(s) command; nothing was run. Received: ".length + 500,
    )
  })

  it.each([[true], ["abc"], ["1.5"], [{}], [[]]])("rejects timeout_s %j", (timeout) => {
    expect(validateBashArguments({ command: "ls", timeout_s: timeout }, 120)).toEqual({
      ok: false,
      error: "bash: timeout_s must be a number of seconds; nothing was run",
    })
  })

  it.each([
    [Number.POSITIVE_INFINITY, "Infinity"],
    [Number.NaN, "NaN"],
  ])("rejects timeout_s %s that is not a finite number", (timeout, shown) => {
    expect(validateBashArguments({ command: "ls", timeout_s: timeout }, 120)).toEqual({
      ok: false,
      error: `bash: timeout_s must be a number of seconds, got ${shown}; the command was not run`,
    })
  })

  it.each([
    [0, 0],
    [0.5, 0],
    [-3.7, -3],
    [86401, 86401],
  ])("rejects timeout_s %d out of range", (timeout, shown) => {
    expect(validateBashArguments({ command: "ls", timeout_s: timeout }, 120)).toEqual({
      ok: false,
      error: `bash: timeout_s must be between 1 and 86400 seconds, got ${shown}; the command was not run`,
    })
  })
})
