import { describe, expect, it } from "vitest"
import { type OutputFiles, readCommandOutput } from "../src/agent/output"

function filesOf(contents: Record<string, string> = {}, failure: { write?: string } = {}) {
  const store = new Map(Object.entries(contents))
  const written: string[] = []
  const files: OutputFiles = {
    write: async (path, text) => {
      if (failure.write !== undefined) throw new Error(failure.write)
      written.push(path)
      store.set(path, text)
    },
    copy: async (from, to) => {
      if (!store.has(from)) throw Object.assign(new Error(`ENOENT: ${from}`), { code: "ENOENT" })
      written.push(to)
      store.set(to, store.get(from) ?? "")
    },
    size: async (path) => Buffer.byteLength(store.get(path) ?? ""),
    readRange: async (path, start, length) =>
      Buffer.from(store.get(path) ?? "")
        .subarray(start, start + length)
        .toString("utf8"),
  }
  return { files, store, written }
}

const limits = { maxChars: 6, readMaxBytes: 8 }

describe("command output", () => {
  it("keeps short output in memory and saves nothing", async () => {
    const { files, written } = filesOf()
    const output = await readCommandOutput(
      files,
      { text: "abc", truncated: false },
      "/s/output/c1.txt",
      limits,
    )
    expect(output).toEqual({ output: "abc", fullOutputPath: null, notes: [] })
    expect(written).toEqual([])
  })

  it("saves output longer than the limit and names the file", async () => {
    const { files, store } = filesOf()
    const output = await readCommandOutput(
      files,
      { text: "abcdefghij", truncated: false },
      "/s/output/c1.txt",
      limits,
    )
    expect(output).toEqual({
      output: "abcdefghij",
      fullOutputPath: "/s/output/c1.txt",
      notes: [],
    })
    expect(store.get("/s/output/c1.txt")).toBe("abcdefghij")
  })

  it("copies the shell's full copy and reads its head and tail when the shell cut the output", async () => {
    const { files, store } = filesOf({ "/tmp/spill": "0123456789abcdefghij" })
    const output = await readCommandOutput(
      files,
      { text: "cdefghij", truncated: true, spillPath: "/tmp/spill" },
      "/s/output/c1.txt",
      limits,
    )
    expect(store.get("/s/output/c1.txt")).toBe("0123456789abcdefghij")
    expect(output).toEqual({
      output: "0123\n…[12 bytes omitted here; full output: /s/output/c1.txt]…\nghij",
      fullOutputPath: "/s/output/c1.txt",
      notes: [],
    })
  })

  it("returns the kept tail with a note when the shell kept no full copy", async () => {
    const { files, store } = filesOf()
    const output = await readCommandOutput(
      files,
      { text: "cdefghij", truncated: true },
      "/s/output/c1.txt",
      limits,
    )
    expect(output).toEqual({
      output: "cdefghij",
      fullOutputPath: "/s/output/c1.txt",
      notes: [
        "[harness] the output was longer than the shell keeps; only its last 8 bytes were kept, and the earlier part is lost.",
      ],
    })
    expect(store.get("/s/output/c1.txt")).toBe("cdefghij")
  })

  it("returns the kept tail with a note when the shell's full copy is gone", async () => {
    const { files } = filesOf()
    const output = await readCommandOutput(
      files,
      { text: "ij", truncated: true, spillPath: "/tmp/gone" },
      "/s/output/c1.txt",
      limits,
    )
    expect(output).toEqual({
      output: "ij",
      fullOutputPath: null,
      notes: [
        "[harness] the full output could not be kept (ENOENT: /tmp/gone); only its last 2 bytes are shown.",
      ],
    })
  })

  it("returns the output with a note when the full output cannot be saved", async () => {
    const { files } = filesOf({}, { write: "output is not a plain directory" })
    const output = await readCommandOutput(
      files,
      { text: "abcdefghij", truncated: false },
      "/s/output/c1.txt",
      limits,
    )
    expect(output).toEqual({
      output: "abcdefghij",
      fullOutputPath: null,
      notes: ["[harness] the full output could not be saved (output is not a plain directory)."],
    })
  })
})
