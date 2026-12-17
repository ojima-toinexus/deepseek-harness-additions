import { describe, expect, it } from "vitest"
import type { OwnFileRead, OwnFiles } from "../src/agent/own-files"
import { writtenStateStore } from "../src/agent/written-state"

function filesWith(initial?: string) {
  let text = initial
  const files = {
    read: async (): Promise<OwnFileRead> =>
      text === undefined ? { kind: "missing" } : { kind: "text", text },
    write: async (_path: string, value: string) => {
      text = value
    },
  } as unknown as OwnFiles
  return { files, text: () => text }
}

describe("written state store", () => {
  it("has no state before the first write", async () => {
    expect(await writtenStateStore(filesWith().files, "/h/s1.state.json").load()).toEqual({
      kind: "none",
    })
  })

  it("saves and loads the state", async () => {
    const { files } = filesWith()
    const store = writtenStateStore(files, "/h/s1.state.json")
    await store.save({ sha256: "abc", seqs: [0, 1, 4] })
    expect(await store.load()).toEqual({
      kind: "ok",
      state: { sha256: "abc", seqs: [0, 1, 4] },
    })
  })

  it("reports a state file it cannot read", async () => {
    const store = writtenStateStore(filesWith('{"sha256": 3}').files, "/h/s1.state.json")
    expect(await store.load()).toEqual({
      kind: "invalid",
      reason: "/h/s1.state.json is not a valid state file",
    })
  })

  it("reports a state file it refuses to read", async () => {
    const files = {
      read: async () => ({ kind: "refused", reason: "s1.state.json is a symbolic link" }),
      write: async () => {},
    } as unknown as OwnFiles
    expect(await writtenStateStore(files, "/h/s1.state.json").load()).toEqual({
      kind: "refused",
      reason: "/h/s1.state.json: s1.state.json is a symbolic link",
    })
  })

  it("reports a state file whose read fails", async () => {
    const files = {
      read: async () => {
        throw new Error("EACCES: permission denied")
      },
      write: async () => {},
    } as unknown as OwnFiles
    expect(await writtenStateStore(files, "/h/s1.state.json").load()).toEqual({
      kind: "invalid",
      reason: "/h/s1.state.json could not be read: EACCES: permission denied",
    })
  })
})
