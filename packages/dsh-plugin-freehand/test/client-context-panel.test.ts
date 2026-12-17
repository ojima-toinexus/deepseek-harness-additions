import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { ContextPanelBody, nextPanelState, type PanelState } from "../src/client/ContextPanel"
import { en, ja } from "../src/client/i18n"
import type { Translate } from "../src/client/types"
import type { ContextView } from "../src/core/context-view"

function translator(dictionary: Record<string, string>): Translate {
  return (key, params) =>
    (dictionary[key] ?? `missing:${key}`).replace(/\{(\w+)\}/g, (_m, name: string) =>
      String(params?.[name]),
    )
}

const VIEW: ContextView = {
  items: [
    {
      id: 0,
      role: "system",
      source: "system-prompt",
      toolCalls: 0,
      preview: "You are Freehand.",
      images: 0,
      tokens: 300,
      edited: false,
    },
    {
      id: 14,
      role: "user",
      source: "freehand-edit",
      toolCalls: 0,
      preview: "Summary of the work so far.",
      images: 1,
      tokens: 200,
      edited: true,
    },
    {
      id: 15,
      role: "assistant",
      source: "deepseek/deepseek-chat",
      toolCalls: 1,
      preview: "$ ls",
      images: 0,
      tokens: 100,
      edited: false,
    },
    {
      id: 16,
      role: "tool",
      source: "bash",
      toolCalls: 0,
      preview: "",
      images: 0,
      tokens: 400,
      edited: false,
    },
  ],
  totalTokens: 1000,
  contextWindow: 128000,
  transcriptPath: "/home/u/.dsh/freehand/s1/transcript.json",
}

function render(state: PanelState, dictionary = en) {
  return renderToStaticMarkup(
    createElement(ContextPanelBody, {
      state,
      t: translator(dictionary),
      copied: false,
      onCopy: () => {},
      onRetry: () => {},
    }),
  )
}

describe("context panel", () => {
  it("says it is reading", () => {
    expect(render({ kind: "loading" })).toContain('role="status"')
  })

  it("shows a failed read with a way to try again", () => {
    const html = render({ kind: "failed", message: "no such session", view: null })
    expect(html).toContain('role="alert"')
    expect(html).toContain("Could not read the model&#x27;s context: no such session")
    expect(html).toContain("Try again")
  })

  it("lists the items with their kind, id, source, mark and share", () => {
    const html = render({ kind: "ready", view: VIEW })
    expect(html).toContain("4 items · about 1K of 128K tokens")
    expect(html.match(/<li class="fh-ctx-item"/g)).toHaveLength(4)
    expect(html).toContain("#14")
    expect(html).toContain("freehand-edit")
    expect(html).toContain("edited")
    expect(html).toContain("40%")
    expect(html).toContain("[1 images]")
    expect(html).toContain("(no text)")
    expect(html).not.toContain(">system-prompt<")
    expect(html).toContain("/home/u/.dsh/freehand/s1/transcript.json")
  })

  it("draws one bar segment and one legend row per token group", () => {
    const html = render({ kind: "ready", view: VIEW })
    expect(html.match(/class="fh-ctx-segment/g)).toHaveLength(3)
    expect(html).toContain('style="width:30%"')
    expect(html).toContain("Commands and output")
  })

  it("keeps the last view on screen when a later read fails", () => {
    const html = render({ kind: "failed", message: "gone", view: VIEW })
    expect(html).toContain("#16")
    expect(html).toContain("gone")
  })

  it("says when there is nothing yet", () => {
    const html = render(
      { kind: "ready", view: { ...VIEW, items: [], totalTokens: 0, contextWindow: null } },
      ja,
    )
    expect(html).toContain("モデルの文脈はまだ空です。")
  })
})

describe("panel state", () => {
  it("shows a read view", () => {
    expect(nextPanelState({ kind: "loading" }, { ok: true, view: VIEW })).toEqual({
      kind: "ready",
      view: VIEW,
    })
  })

  it("keeps the last view beside a failure", () => {
    expect(nextPanelState({ kind: "ready", view: VIEW }, { ok: false, message: "x" })).toEqual({
      kind: "failed",
      message: "x",
      view: VIEW,
    })
    expect(nextPanelState({ kind: "loading" }, { ok: false, message: "x" })).toEqual({
      kind: "failed",
      message: "x",
      view: null,
    })
    expect(
      nextPanelState({ kind: "failed", message: "x", view: VIEW }, { ok: false, message: "y" }),
    ).toEqual({ kind: "failed", message: "y", view: VIEW })
  })
})
