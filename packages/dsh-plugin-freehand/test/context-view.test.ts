import type { ContentBlock, UserMessage } from "@deepseek-ai/dsh-llm"
import { describe, expect, it } from "vitest"
import { contextView, PREVIEW_MAX_CHARS } from "../src/core/context-view"
import type { SurfaceNode } from "../src/core/types"
import { assistant, call, developer, image, system, text, tool, user } from "./nodes"

function priced(nodes: SurfaceNode[], tokens: number[], edited: number[] = []) {
  return nodes.map((node, index) => ({
    node,
    tokens: tokens[index] ?? 0,
    edited: edited.includes(node.seq),
  }))
}

function noticeFrom(seq: number, kind: string, value: string): SurfaceNode {
  const base = user(seq, text(value))
  const message = { ...base.message, source: { kind, form: "notice" } } as unknown as UserMessage
  return { seq, kind: "user", message }
}

describe("context view", () => {
  it("lists every surface node in order with its role, source, preview and price", () => {
    const nodes = [
      system(0, "You are Freehand."),
      noticeFrom(1, "freehand-context", "<environment>\n  cwd: /work\n</environment>"),
      user(2, text("list the files"), image("a1")),
      assistant(3, text("Listing."), call("c1", "ls -la")),
      tool(4, "c1", "a\nb\n[exit 0, 0.1s]"),
      assistant(5, text("Two files.")),
    ]
    const view = contextView({
      nodes: priced(nodes, [100, 50, 20, 10, 15, 5], [2]),
      contextWindow: 1000,
      transcriptPath: "/home/u/.dsh/freehand/s1/transcript.json",
    })
    expect(view).toEqual({
      items: [
        {
          id: 0,
          role: "system",
          source: "system-prompt",
          toolCalls: 0,
          preview: "You are Freehand.",
          images: 0,
          tokens: 100,
          edited: false,
        },
        {
          id: 1,
          role: "user",
          source: "freehand-context",
          toolCalls: 0,
          preview: "<environment> cwd: /work </environment>",
          images: 0,
          tokens: 50,
          edited: false,
        },
        {
          id: 2,
          role: "user",
          source: "user",
          toolCalls: 0,
          preview: "list the files",
          images: 1,
          tokens: 20,
          edited: true,
        },
        {
          id: 3,
          role: "assistant",
          source: "deepseek/deepseek-chat",
          toolCalls: 1,
          preview: "Listing. $ ls -la",
          images: 0,
          tokens: 10,
          edited: false,
        },
        {
          id: 4,
          role: "tool",
          source: "bash",
          toolCalls: 0,
          preview: "a b [exit 0, 0.1s]",
          images: 0,
          tokens: 15,
          edited: false,
        },
        {
          id: 5,
          role: "assistant",
          source: "deepseek/deepseek-chat",
          toolCalls: 0,
          preview: "Two files.",
          images: 0,
          tokens: 5,
          edited: false,
        },
      ],
      totalTokens: 200,
      contextWindow: 1000,
      transcriptPath: "/home/u/.dsh/freehand/s1/transcript.json",
    })
  })

  it("cuts a long preview", () => {
    const long = "x".repeat(PREVIEW_MAX_CHARS + 50)
    const view = contextView({
      nodes: priced([user(1, text(long))], [9]),
      contextWindow: null,
      transcriptPath: "/t.json",
    })
    expect(view.items[0]?.preview).toBe(`${"x".repeat(PREVIEW_MAX_CHARS - 1)}…`)
  })

  it("names the tool of a call that is not bash and shows its arguments", () => {
    const lookup: ContentBlock = {
      type: "tool-call",
      id: "c2" as never,
      name: "read",
      arguments: '{"path":"/a"}',
    }
    const view = contextView({
      nodes: priced([assistant(1, lookup), tool(2, "c2", "data")], [1, 1]),
      contextWindow: null,
      transcriptPath: "/t.json",
    })
    expect(view.items.map((item) => [item.source, item.preview])).toEqual([
      ["deepseek/deepseek-chat", 'read {"path":"/a"}'],
      ["read", "data"],
    ])
  })

  it("shows developer items with their source", () => {
    const view = contextView({
      nodes: priced([developer(1, text("rules"))], [3]),
      contextWindow: null,
      transcriptPath: "/t.json",
    })
    expect(view.items[0]).toMatchObject({ role: "developer", source: "user", preview: "rules" })
  })

  it("fails for a tool result whose call is not in the context", () => {
    expect(() =>
      contextView({
        nodes: priced([tool(2, "gone", "x")], [1]),
        contextWindow: null,
        transcriptPath: "/t",
      }),
    ).toThrow("tool result 2 answers call gone, which is not in the context")
  })
})
