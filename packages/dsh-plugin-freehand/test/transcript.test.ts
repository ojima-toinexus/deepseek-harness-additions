import { describe, expect, it } from "vitest"
import {
  editLoadedNote,
  editRejectedNote,
  parseTranscript,
  renderTranscript,
  transcriptDocument,
} from "../src/core/transcript"
import type { SurfaceNode } from "../src/core/types"
import {
  assistant,
  call,
  developer,
  file,
  image,
  sourceKind,
  system,
  text,
  tool,
  user,
  userFrom,
} from "./nodes"

const nodes: SurfaceNode[] = [
  system(0, "You are a coding agent."),
  developer(1, { type: "tool-addition", toolName: "bash" }),
  user(2, text("Fix the build."), image("sha256:aa"), file("sha256:ff")),
  assistant(3, { type: "reasoning", text: "Look first." }, text("Looking."), call("call_1", "ls")),
  tool(4, "call_1", "README.md"),
]

describe("transcript document", () => {
  it("writes every node but the system prompt as an item keyed by its seq", () => {
    expect(transcriptDocument(nodes)).toEqual({
      items: [
        { id: 1, role: "developer", content: [{ type: "tool-addition", toolName: "bash" }] },
        {
          id: 2,
          role: "user",
          content: [
            { type: "text", text: "Fix the build." },
            { type: "image", ref: "sha256:aa" },
            { type: "file", ref: "sha256:ff" },
          ],
        },
        {
          id: 3,
          role: "assistant",
          content: [
            { type: "reasoning", text: "Look first." },
            { type: "text", text: "Looking." },
            { type: "tool-call", id: "call_1", name: "bash", arguments: '{"command":"ls"}' },
          ],
        },
        {
          id: 4,
          role: "tool",
          toolCallId: "call_1",
          content: [{ type: "text", text: "README.md" }],
        },
      ],
    })
  })

  it("leaves out system nodes after the first one too", () => {
    expect(transcriptDocument([user(1, text("a")), system(2, "b")]).items).toHaveLength(1)
  })

  it("writes a tool removal block of a developer item", () => {
    const item = transcriptDocument([developer(5, { type: "tool-removal", toolName: "bash" })])
      .items[0]
    expect(item?.content).toEqual([{ type: "tool-removal", toolName: "bash" }])
  })

  it("renders the document as JSON with an indent of one space and a final newline", () => {
    const rendered = renderTranscript([user(7, text("hi"))])
    expect(rendered).toBe(
      '{\n "items": [\n  {\n   "id": 7,\n   "role": "user",\n   "content": [\n    {\n     "type": "text",\n     "text": "hi"\n    }\n   ]\n  }\n ]\n}\n',
    )
  })

  it("shows where a user item came from when the person did not send it", () => {
    const scheduled = userFrom(5, sourceKind("schedule"), text("Transfer 20 USDT"))
    expect(transcriptDocument([user(1, text("hi")), scheduled])).toEqual({
      items: [
        { id: 1, role: "user", content: [{ type: "text", text: "hi" }] },
        {
          id: 5,
          role: "user",
          from: "schedule",
          content: [{ type: "text", text: "Transfer 20 USDT" }],
        },
      ],
    })
  })

  it("keeps the from field when it reads back what it writes", () => {
    const nodes: SurfaceNode[] = [
      userFrom(5, { kind: "freehand-context", form: "instructions" }, text("<context />")),
    ]
    expect(parseTranscript(renderTranscript(nodes))).toEqual({
      ok: true,
      items: transcriptDocument(nodes).items,
    })
  })

  it("fails on a content block it does not know", () => {
    const odd = user(1, { type: "sticker", name: "x" } as never)
    expect(() => transcriptDocument([odd])).toThrow("transcript.json cannot hold a sticker block")
  })
})

describe("parsing an edited transcript", () => {
  it("reads items with and without ids", () => {
    const result = parseTranscript(
      JSON.stringify({
        items: [
          { id: 2, role: "user", content: [{ type: "text", text: "Fix it." }] },
          { role: "user", content: [{ type: "image", path: "/tmp/a.png" }] },
          {
            id: 4,
            role: "tool",
            toolCallId: "call_1",
            content: [{ type: "text", text: "short" }],
          },
        ],
      }),
    )
    expect(result).toEqual({
      ok: true,
      items: [
        { id: 2, role: "user", content: [{ type: "text", text: "Fix it." }] },
        { id: null, role: "user", content: [{ type: "image", path: "/tmp/a.png" }] },
        {
          id: 4,
          role: "tool",
          toolCallId: "call_1",
          content: [{ type: "text", text: "short" }],
        },
      ],
    })
  })

  it("reads back what it writes", () => {
    const result = parseTranscript(renderTranscript(nodes))
    expect(result).toEqual({ ok: true, items: transcriptDocument(nodes).items })
  })

  it("reads the from field of a user item", () => {
    const result = parseTranscript('[{"id": 2, "role": "user", "from": "schedule", "content": []}]')
    expect(result).toEqual({
      ok: true,
      items: [{ id: 2, role: "user", from: "schedule", content: [] }],
    })
  })

  it("accepts a bare list of items like Freehand", () => {
    const result = parseTranscript('[{"id": 1, "role": "user", "content": []}]')
    expect(result).toEqual({ ok: true, items: [{ id: 1, role: "user", content: [] }] })
  })

  it("accepts an id written as a string of digits", () => {
    const result = parseTranscript('[{"id": "12", "role": "user", "content": []}]')
    expect(result).toEqual({ ok: true, items: [{ id: 12, role: "user", content: [] }] })
  })

  it("reports every problem of every item in one message", () => {
    const result = parseTranscript(
      '[{"id": "x", "role": "user", "content": []}, {"role": "system", "content": []}]',
    )
    expect(result).toEqual({
      ok: false,
      reason:
        "item 1: id must be a whole number; item 2: role must be user, assistant, tool or developer",
    })
  })

  it.each([
    ["{", /^not valid JSON: /],
    ['{"items": 3}', 'expected {"items": [ {...}, ... ]}'],
    ["[1]", 'expected {"items": [ {...}, ... ]}'],
    ['{"items": [], "extra": 1}', 'expected {"items": [ {...}, ... ]}'],
    ['[{"id": 2.5, "role": "user", "content": []}]', "item 1: id must be a whole number"],
    ['[{"id": "x", "role": "user", "content": []}]', "item 1: id must be a whole number"],
    [
      '[{"role": "system", "content": []}]',
      "item 1: role must be user, assistant, tool or developer",
    ],
    ['[{"role": "user"}]', "item 1: content must be a list of blocks"],
    ['[{"role": "user", "content": [], "note": 1}]', 'item 1: unknown field "note"'],
    ['[{"role": "user", "from": 3, "content": []}]', 'item 1: "from" must be a string'],
    ['[{"role": "assistant", "from": "schedule", "content": []}]', 'item 1: unknown field "from"'],
    ['[{"role": "tool", "content": []}]', "item 1: a tool item needs a toolCallId string"],
    ['[{"role": "user", "toolCallId": "c", "content": []}]', 'item 1: unknown field "toolCallId"'],
    [
      '[{"role": "user", "content": ["hi"]}]',
      "item 1, block 1: a block must be an object with a type",
    ],
    [
      '[{"role": "user", "content": [{"type": "text"}]}]',
      'item 1, block 1: a text block is {"type": "text", "text": "..."}',
    ],
    [
      '[{"role": "user", "content": [{"type": "image"}]}]',
      'item 1, block 1: an image block is {"type": "image", "path": "/absolute/file.png"} or keeps its "ref"',
    ],
    [
      '[{"role": "user", "content": [{"type": "image", "ref": "a", "path": "/b"}]}]',
      'item 1, block 1: an image block is {"type": "image", "path": "/absolute/file.png"} or keeps its "ref"',
    ],
    [
      '[{"role": "user", "content": [{"type": "file"}]}]',
      'item 1, block 1: a file block keeps its "ref"',
    ],
    [
      '[{"role": "user", "content": [{"type": "tool-call", "id": "c"}]}]',
      "item 1, block 1: a tool-call block needs id, name and arguments strings",
    ],
    [
      '[{"role": "user", "content": [{"type": "reasoning"}]}]',
      'item 1, block 1: a reasoning block is {"type": "reasoning", "text": "..."}',
    ],
    [
      '[{"role": "user", "content": [{"type": "tool-addition"}]}]',
      "item 1, block 1: a tool-addition block needs a toolName string",
    ],
    [
      '[{"role": "user", "content": [{"type": "sticker"}]}]',
      'item 1, block 1: unknown block type "sticker"',
    ],
  ])("rejects %s", (raw, reason) => {
    const result = parseTranscript(raw)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      if (typeof reason === "string") expect(result.reason).toBe(reason)
      else expect(result.reason).toMatch(reason)
    }
  })
})

describe("notes", () => {
  it("tells the model its edit was loaded", () => {
    expect(editLoadedNote({ before: 12, after: 7 }, 0)).toBe(
      "[harness] loaded your edited transcript.json (12 -> 7 items).",
    )
  })

  it("says how many items of the current turn were kept after the edit", () => {
    expect(editLoadedNote({ before: 12, after: 1 }, 3)).toBe(
      "[harness] loaded your edited transcript.json (12 -> 1 items; the 3 items of the current turn were appended after them).",
    )
  })

  it("tells the model why its edit was not loaded", () => {
    expect(editRejectedNote("item 3 is not in the transcript")).toBe(
      "[harness] transcript.json was edited but could not be loaded (item 3 is not in the transcript); the previous transcript is used.",
    )
  })
})
