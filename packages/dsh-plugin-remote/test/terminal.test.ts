import { describe, expect, it } from "vitest"
import {
  compilePromptPattern,
  endsWithPrompt,
  escapeRawLine,
  TerminalBuffer,
} from "../src/host/sessions/terminal"

describe("TerminalBuffer", () => {
  it("returns plain lines for plain output", () => {
    const buffer = new TerminalBuffer()
    buffer.write("hello\nworld")
    expect(buffer.all()).toEqual(["hello", "world"])
  })

  it("strips CSI and OSC sequences", () => {
    const buffer = new TerminalBuffer()
    buffer.write("\u001b[31mred\u001b[0m\n\u001b]0;title\u0007done")
    expect(buffer.all()).toEqual(["red", "done"])
  })

  it("keeps escape sequences split across chunks invisible", () => {
    const buffer = new TerminalBuffer()
    buffer.write("a\u001b[")
    buffer.write("32mb")
    expect(buffer.all()).toEqual(["ab"])
  })

  it("overwrites a line on carriage return", () => {
    const buffer = new TerminalBuffer()
    buffer.write("progress 10%\rprogress 100%")
    expect(buffer.all()).toEqual(["progress 100%"])
  })

  it("treats carriage return plus newline as one line break", () => {
    const buffer = new TerminalBuffer()
    buffer.write("one\r\ntwo")
    expect(buffer.all()).toEqual(["one", "two"])
  })

  it("moves the cursor with backspace", () => {
    const buffer = new TerminalBuffer()
    buffer.write("abc\b\bX")
    expect(buffer.all()).toEqual(["aXc"])
  })

  it("reports output since a mark", () => {
    const buffer = new TerminalBuffer()
    buffer.write("old\n")
    const mark = buffer.mark()
    buffer.write("new\npartial")
    expect(buffer.since(mark)).toBe("new\npartial")
  })

  it("pages history with 1-based offsets", () => {
    const buffer = new TerminalBuffer()
    buffer.write("a\nb\nc\nd")
    expect(buffer.page(2, 2)).toEqual({ lines: ["b", "c"], offset: 2, count: 2, totalLines: 4 })
  })

  it("drops the oldest lines past its cap", () => {
    const buffer = new TerminalBuffer(2)
    buffer.write("a\nb\nc\n")
    expect(buffer.all()).toEqual(["b", "c"])
    expect(buffer.page(1, 5).totalLines).toBe(3)
  })

  it("keeps a line that ends in CR CR LF", () => {
    const buffer = new TerminalBuffer()
    buffer.write("abc\r\r\nnext")
    expect(buffer.all()).toEqual(["abc", "next"])
  })

  it("keeps a line that ends in CR NUL LF", () => {
    const buffer = new TerminalBuffer()
    buffer.write("abc\r\u0000\nnext")
    expect(buffer.all()).toEqual(["abc", "next"])
  })

  it("keeps a line when CR and LF arrive in different chunks", () => {
    const buffer = new TerminalBuffer()
    buffer.write("abc\r")
    buffer.write("\r\n")
    buffer.write("x")
    expect(buffer.all()).toEqual(["abc", "x"])
  })

  it("lets a CR before LF only move to column 0", () => {
    const buffer = new TerminalBuffer()
    buffer.write("\n\rline\r\n")
    expect(buffer.all()).toEqual(["", "line"])
  })

  it("overwrites from the cursor column after a carriage return", () => {
    const buffer = new TerminalBuffer()
    buffer.write("abcdef\rXY")
    expect(buffer.all()).toEqual(["XYcdef"])
  })

  it("erases from the cursor to the end of the line", () => {
    const buffer = new TerminalBuffer()
    buffer.write("abc\rX\u001b[K")
    expect(buffer.all()).toEqual(["X"])
  })

  it("erases to the cursor after a backspace", () => {
    const buffer = new TerminalBuffer()
    buffer.write("abc\b\u001b[K")
    expect(buffer.all()).toEqual(["ab"])
  })

  it("erases from the start of the line through the cursor", () => {
    const buffer = new TerminalBuffer()
    buffer.write("abc\rX\u001b[1K")
    expect(buffer.all()).toEqual(["  c"])
  })

  it("clears the whole line but keeps the cursor", () => {
    const buffer = new TerminalBuffer()
    buffer.write("abc\u001b[2Kd")
    expect(buffer.all()).toEqual(["   d"])
  })

  it("moves the cursor with CSI C, D and G", () => {
    const forward = new TerminalBuffer()
    forward.write("abcdef\r\u001b[2CXY")
    expect(forward.all()).toEqual(["abXYef"])

    const back = new TerminalBuffer()
    back.write("abcdef\r\u001b[4C\u001b[2DZ")
    expect(back.all()).toEqual(["abZdef"])

    const column = new TerminalBuffer()
    column.write("abc\r\u001b[3GX")
    expect(column.all()).toEqual(["abX"])
  })

  it("erases the Cisco pager marker with backspaces and spaces", () => {
    const buffer = new TerminalBuffer()
    buffer.write(`--More--${"\b".repeat(8)}${" ".repeat(8)}${"\b".repeat(8)}Gi0/1 up`)
    expect(buffer.all()).toEqual(["Gi0/1 up"])
  })

  it("keeps raw lines beside the text lines", () => {
    const buffer = new TerminalBuffer()
    buffer.write("ab\rX\u001b[31m\nnext")
    expect(buffer.page(1, 2, "text").lines).toEqual(["Xb", "next"])
    expect(buffer.page(1, 2, "raw").lines).toEqual(["ab\rX\u001b[31m", "next"])
  })

  it("counts a current line with only raw text in both views", () => {
    const buffer = new TerminalBuffer()
    buffer.write("\r")
    expect(buffer.page(1, 5, "text")).toMatchObject({ lines: [""], totalLines: 1 })
    expect(buffer.page(1, 5, "raw")).toMatchObject({ lines: ["\r"], totalLines: 1 })
  })

  it("trims raw lines with the same cap", () => {
    const buffer = new TerminalBuffer(2)
    buffer.write("a\r\nb\r\nc\r\n")
    expect(buffer.page(1, 5, "raw")).toMatchObject({
      lines: ["b\r", "c\r"],
      totalLines: 3,
    })
  })

  it("keeps an LF inside an OSC string in the raw line", () => {
    const buffer = new TerminalBuffer()
    buffer.write("\u001b]0;ti\ntle\u0007done")
    expect(buffer.page(1, 2, "text").lines).toEqual(["done"])
    expect(buffer.page(1, 2, "raw").lines).toEqual(["\u001b]0;ti\ntle\u0007done"])
  })

  it("finds a prompt on the current line", () => {
    const pattern = compilePromptPattern("[>#$%]\\s*$")
    const buffer = new TerminalBuffer()
    buffer.write("last login\nuser@host:~$ ")
    expect(endsWithPrompt(buffer.promptLine(), pattern)).toBe(true)
  })

  it("does not report a prompt in the middle of a line", () => {
    const pattern = compilePromptPattern("[>#$%]\\s*$")
    expect(endsWithPrompt("user@host:~$ ls", pattern)).toBe(false)
  })
})

describe("escapeRawLine", () => {
  it("shows control characters as escapes and leaves other characters alone", () => {
    expect(escapeRawLine("a\\b\r\n\t\b\u001b\u0000\u007fZ")).toBe(
      "a\\\\b\\r\\n\\t\\b\\x1b\\x00\\x7fZ",
    )
  })
})
