import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import type { OwnFileRead } from "../src/agent/own-files"
import { syncTranscript, type TranscriptPorts } from "../src/agent/transcript-sync"
import type { WrittenStateLoad } from "../src/agent/written-state"
import { renderTranscript } from "../src/core/transcript"
import type { ResolvedEdit, SurfaceNode, WrittenState } from "../src/core/types"
import { assistant, call, image, system, text, tool, user } from "./nodes"

const LINK = "<symbolic link>"

const done: SurfaceNode[] = [
  system(0, "prompt"),
  user(1, text("task")),
  assistant(2, call("c1", "cat big")),
  tool(3, "c1", "very long output"),
]

const running: SurfaceNode[] = [...done, assistant(4, call("c2", "edit transcript"))]

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex")
}

interface Options {
  refuseApply?: boolean
  textOnly?: boolean
  failImageLookup?: boolean
  stateRead?: WrittenStateLoad
}

function setup(surface: SurfaceNode[], options: Options = {}) {
  let file: string | undefined
  let state: WrittenState | null = null
  let nodes = surface
  const applied: ResolvedEdit[] = []
  const imported: string[] = []
  const ports: TranscriptPorts = {
    read: async (): Promise<OwnFileRead> => {
      if (file === undefined) return { kind: "missing" }
      if (file === LINK) return { kind: "refused", reason: "transcript.json is a symbolic link" }
      return { kind: "text", text: file }
    },
    write: async (value) => {
      file = value
    },
    hash,
    loadState: async () => {
      if (options.stateRead !== undefined) return options.stateRead
      return state === null ? { kind: "none" } : { kind: "ok", state }
    },
    saveState: async (value) => {
      state = value
    },
    importImage: async (path) => {
      imported.push(path)
      return path.endsWith(".png")
        ? { ok: true, image: image("sha256:new") }
        : { ok: false, reason: `image ${path} is not a PNG, JPEG, GIF or WebP file` }
    },
    imageSupport: async () => {
      if (options.failImageLookup === true) throw new Error("unknown provider deepseek")
      return options.textOnly === true
        ? { ok: false, reason: "the model deepseek-chat does not take image input" }
        : { ok: true }
    },
    nodes: () => nodes,
    apply: (edit) => {
      if (options.refuseApply === true) throw new Error("surface replace at seq 9: bad range")
      applied.push(edit)
    },
  }
  return {
    ports,
    applied,
    imported,
    file: () => file,
    edit: (items: unknown[]) => {
      file = JSON.stringify({ items })
    },
    setFile: (value: string) => {
      file = value
    },
    state: () => state,
    grow: (more: SurfaceNode[]) => {
      nodes = [...nodes, ...more]
    },
  }
}

const task = { id: "1", role: "user", content: [{ type: "text", text: "task" }] }

describe("transcript sync", () => {
  it("writes the complete nodes and remembers what it wrote", async () => {
    const sync = setup(done)
    expect(await syncTranscript(sync.ports, "adopt-edits", null)).toEqual([])
    expect(sync.file()).toBe(renderTranscript(done))
    expect(sync.state()).toEqual({ sha256: hash(renderTranscript(done)), seqs: [0, 1, 2, 3] })
  })

  it("leaves the assistant item of the running call out of the file", async () => {
    const sync = setup(running)
    await syncTranscript(sync.ports, "adopt-edits", "c2")
    expect(sync.file()).toBe(renderTranscript(done))
  })

  it("writes again with the newer nodes when the file did not change", async () => {
    const sync = setup(done)
    await syncTranscript(sync.ports, "adopt-edits", null)
    sync.grow([user(5, text("more"))])
    expect(await syncTranscript(sync.ports, "adopt-edits", null)).toEqual([])
    expect(sync.applied).toEqual([])
    expect(sync.file()).toBe(renderTranscript([...done, user(5, text("more"))]))
  })

  it("replaces everything with one summary while a call runs and keeps the current turn as a tail", async () => {
    const sync = setup(done)
    await syncTranscript(sync.ports, "adopt-edits", null)
    sync.grow([user(5, text("summarize")), assistant(6, call("c2", "write summary"))])
    sync.edit([{ role: "user", content: [{ type: "text", text: "summary" }] }])
    expect(await syncTranscript(sync.ports, "adopt-edits", "c2")).toEqual([
      "[harness] loaded your edited transcript.json (3 -> 1 items; the 2 items of the current turn were appended after them).",
    ])
    expect(sync.applied).toEqual([
      {
        operations: [
          {
            kind: "replace-user",
            startSeq: 1,
            endSeq: 3,
            shadowedSeqs: [1, 2, 3],
            content: [{ type: "text", text: "summary" }],
          },
        ],
        counts: { before: 3, after: 1 },
      },
    ])
  })

  it("adopts an edit made between turns", async () => {
    const sync = setup(done)
    await syncTranscript(sync.ports, "adopt-edits", null)
    sync.edit([
      task,
      {
        id: "2",
        role: "assistant",
        content: [
          { type: "tool-call", id: "c1", name: "bash", arguments: '{"command":"cat big"}' },
        ],
      },
      { id: "3", role: "tool", toolCallId: "c1", content: [{ type: "text", text: "short" }] },
    ])
    expect(await syncTranscript(sync.ports, "adopt-edits", null)).toEqual([
      "[harness] loaded your edited transcript.json (3 -> 3 items).",
    ])
    expect(sync.applied[0]?.operations).toEqual([
      { kind: "replace-tool-result", seq: 3, content: [{ type: "text", text: "short" }] },
    ])
  })

  it("keeps an edit for later when edits are not adopted now", async () => {
    const sync = setup(done)
    await syncTranscript(sync.ports, "adopt-edits", null)
    sync.edit([{ role: "user", content: [{ type: "text", text: "summary" }] }])
    const edited = sync.file()
    sync.grow([assistant(4, text("done"))])
    expect(await syncTranscript(sync.ports, "keep-edits", null)).toEqual([])
    expect(sync.file()).toBe(edited)
    expect(sync.applied).toEqual([])
  })

  it("writes the file again when the state file is not readable", async () => {
    const sync = setup(done, {
      stateRead: { kind: "invalid", reason: "/h/s1.state.json is not a valid state file" },
    })
    sync.setFile("{ not json")
    expect(await syncTranscript(sync.ports, "adopt-edits", null)).toEqual([
      "[harness] the transcript state could not be read (/h/s1.state.json is not a valid state file); transcript.json was written again.",
    ])
    expect(sync.file()).toBe(renderTranscript(done))
    expect(sync.applied).toEqual([])
    expect(sync.state()).toEqual({ sha256: hash(renderTranscript(done)), seqs: [0, 1, 2, 3] })
  })

  it("stops when the state file cannot be read safely", async () => {
    const sync = setup(done, {
      stateRead: { kind: "refused", reason: "/h/s1.state.json: s1.state.json is a symbolic link" },
    })
    await expect(syncTranscript(sync.ports, "adopt-edits", null)).rejects.toThrow(
      "s1.state.json is a symbolic link",
    )
    expect(sync.file()).toBeUndefined()
  })

  it("writes a file with no earlier state without reading it as an edit", async () => {
    const sync = setup(done)
    sync.setFile("{ old")
    expect(await syncTranscript(sync.ports, "adopt-edits", null)).toEqual([])
    expect(sync.file()).toBe(renderTranscript(done))
  })

  it("imports new images before it applies anything", async () => {
    const sync = setup(done)
    await syncTranscript(sync.ports, "adopt-edits", null)
    sync.edit([
      ...JSON.parse(renderTranscript(done)).items,
      { role: "user", content: [{ type: "image", path: "/w/shot.png" }] },
    ])
    await syncTranscript(sync.ports, "adopt-edits", null)
    expect(sync.imported).toEqual(["/w/shot.png"])
    expect(sync.applied[0]?.operations.at(-1)).toEqual({
      kind: "append-user",
      content: [image("sha256:new")],
    })
  })

  it("imports a new image of a tool result", async () => {
    const sync = setup(done)
    await syncTranscript(sync.ports, "adopt-edits", null)
    const items = JSON.parse(renderTranscript(done)).items
    items[2].content = [{ type: "image", path: "/w/shot.png" }]
    sync.edit(items)
    await syncTranscript(sync.ports, "adopt-edits", null)
    expect(sync.imported).toEqual(["/w/shot.png"])
    expect(sync.applied[0]?.operations).toEqual([
      { kind: "replace-tool-result", seq: 3, content: [image("sha256:new")] },
    ])
  })

  it("refuses a new image in a tool result when the model takes no image input", async () => {
    const sync = setup(done, { textOnly: true })
    await syncTranscript(sync.ports, "adopt-edits", null)
    const items = JSON.parse(renderTranscript(done)).items
    items[2].content = [{ type: "image", path: "/w/shot.png" }]
    sync.edit(items)
    expect(await syncTranscript(sync.ports, "adopt-edits", null)).toEqual([
      "[harness] transcript.json was edited but could not be loaded (the model deepseek-chat does not take image input); the previous transcript is used.",
    ])
    expect(sync.imported).toEqual([])
    expect(sync.applied).toEqual([])
  })

  it("rejects text that is not a transcript and writes the real one back", async () => {
    const sync = setup(done)
    await syncTranscript(sync.ports, "adopt-edits", null)
    sync.setFile("{ not json")
    const notes = await syncTranscript(sync.ports, "adopt-edits", null)
    expect(notes[0]).toMatch(
      /^\[harness\] transcript\.json was edited but could not be loaded \(not valid JSON/,
    )
    expect(sync.file()).toBe(renderTranscript(done))
    expect(sync.applied).toEqual([])
  })

  it("writes the whole surface when the running call is no longer in it", async () => {
    const sync = setup(running)
    expect(await syncTranscript(sync.ports, "adopt-edits", "gone")).toEqual([])
    expect(sync.file()).toBe(renderTranscript(running))
    expect(sync.state()).toEqual({
      sha256: hash(renderTranscript(running)),
      seqs: [0, 1, 2, 3, 4],
    })
  })

  it("rejects an edit made against a conversation that changed since", async () => {
    const sync = setup(done)
    await syncTranscript(sync.ports, "adopt-edits", null)
    sync.edit([task])
    await sync.ports.saveState({ sha256: "other", seqs: [0, 1, 9] })
    expect(await syncTranscript(sync.ports, "adopt-edits", null)).toEqual([
      "[harness] transcript.json was edited but could not be loaded (the conversation changed since transcript.json was written (for example by /compact); edit the new file instead); the previous transcript is used.",
    ])
  })

  it("refuses a transcript.json that is a symbolic link and writes a real file", async () => {
    const sync = setup(done)
    await syncTranscript(sync.ports, "adopt-edits", null)
    sync.setFile(LINK)
    expect(await syncTranscript(sync.ports, "adopt-edits", null)).toEqual([
      "[harness] transcript.json was edited but could not be loaded (transcript.json is a symbolic link; it was not read); the previous transcript is used.",
    ])
    expect(sync.file()).toBe(renderTranscript(done))
  })

  it("refuses a new image when the model takes no image input", async () => {
    const sync = setup(done, { textOnly: true })
    await syncTranscript(sync.ports, "adopt-edits", null)
    sync.edit([
      ...JSON.parse(renderTranscript(done)).items,
      { role: "user", content: [{ type: "image", path: "/w/shot.png" }] },
    ])
    expect(await syncTranscript(sync.ports, "adopt-edits", null)).toEqual([
      "[harness] transcript.json was edited but could not be loaded (the model deepseek-chat does not take image input); the previous transcript is used.",
    ])
    expect(sync.imported).toEqual([])
    expect(sync.applied).toEqual([])
  })

  it("keeps the edit for the next step when the model lookup fails", async () => {
    const sync = setup(done, { failImageLookup: true })
    await syncTranscript(sync.ports, "adopt-edits", null)
    sync.edit([
      ...JSON.parse(renderTranscript(done)).items,
      { role: "user", content: [{ type: "image", path: "/w/shot.png" }] },
    ])
    const edited = sync.file()
    await expect(syncTranscript(sync.ports, "adopt-edits", null)).rejects.toThrow(
      "unknown provider deepseek",
    )
    expect(sync.file()).toBe(edited)
    expect(sync.applied).toEqual([])
    expect(sync.imported).toEqual([])
  })

  it("rejects an edit with an image that cannot be imported", async () => {
    const sync = setup(done)
    await syncTranscript(sync.ports, "adopt-edits", null)
    sync.edit([
      ...JSON.parse(renderTranscript(done)).items,
      { role: "user", content: [{ type: "image", path: "/w/a.txt" }] },
    ])
    expect(await syncTranscript(sync.ports, "adopt-edits", null)).toEqual([
      "[harness] transcript.json was edited but could not be loaded (image /w/a.txt is not a PNG, JPEG, GIF or WebP file); the previous transcript is used.",
    ])
    expect(sync.applied).toEqual([])
  })

  it("reports an edit the session refuses", async () => {
    const sync = setup(done, { refuseApply: true })
    await syncTranscript(sync.ports, "adopt-edits", null)
    sync.edit([{ role: "user", content: [{ type: "text", text: "summary" }] }])
    expect(await syncTranscript(sync.ports, "adopt-edits", null)).toEqual([
      "[harness] transcript.json was edited but could not be loaded (the session refused the edit: surface replace at seq 9: bad range); the previous transcript is used.",
    ])
    expect(sync.file()).toBe(renderTranscript(done))
  })
})
