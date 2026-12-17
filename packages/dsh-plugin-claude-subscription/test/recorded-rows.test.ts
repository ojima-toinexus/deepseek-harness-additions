import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { recordedRows } from "./support/recorded-rows"

function fileWith(text: string): string {
  const root = mkdtempSync(join(tmpdir(), "recorded-rows-"))
  const path = join(root, "record.jsonl")
  writeFileSync(path, text)
  return path
}

describe("recordedRows", () => {
  it("reads one row per complete line", () => {
    expect(recordedRows(fileWith('{"a":1}\n{"b":2}\n'))).toEqual([{ a: 1 }, { b: 2 }])
  })

  it("ignores a row the writer has not finished", () => {
    expect(recordedRows(fileWith('{"a":1}\n{"b":'))).toEqual([{ a: 1 }])
  })

  it("is empty while no line is complete", () => {
    expect(recordedRows(fileWith('{"a":1}'))).toEqual([])
  })

  it("is empty when the file does not exist", () => {
    expect(recordedRows("/nonexistent/record.jsonl")).toEqual([])
  })
})
