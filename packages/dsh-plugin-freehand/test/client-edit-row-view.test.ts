import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { EditLineView, EditRowView } from "../src/client/EditRow"
import type { EditRowState } from "../src/client/edit-rows"
import { en, ja } from "../src/client/i18n"
import type { Translate } from "../src/client/types"

function translator(dictionary: Record<string, string>): Translate {
  return (key, params) =>
    (dictionary[key] ?? `missing:${key}`).replace(/\{(\w+)\}/g, (_m, name: string) =>
      String(params?.[name]),
    )
}

const NOTE = "[harness] loaded your edited transcript.json (6 -> 1 items)."

const state: EditRowState = {
  seq: 12,
  origin: "command",
  edits: [
    { before: 6, after: 1, note: NOTE, position: 0 },
    {
      before: 1,
      after: 2,
      note: "[harness] loaded your edited transcript.json (1 -> 2 items).",
      position: 1,
    },
  ],
}

describe("edit row", () => {
  it("draws one closed row per edit with the counts", () => {
    const html = renderToStaticMarkup(
      createElement(EditRowView, {
        node: { data: state },
        t: translator(en),
        openContext: () => {},
      }),
    )
    expect(html.match(/class="fh-edit-button"/g)).toHaveLength(2)
    expect(html).toContain("The model edited its context")
    expect(html).toContain("6 → 1 items")
    expect(html).toContain("1 → 2 items")
    expect(html).toContain('aria-expanded="false"')
    expect(html).not.toContain("fh-edit-note")
  })

  it("names an edit made between turns", () => {
    const html = renderToStaticMarkup(
      createElement(EditRowView, {
        node: { data: { ...state, origin: "between-turns", edits: state.edits.slice(0, 1) } },
        t: translator(ja),
        openContext: () => {},
      }),
    )
    expect(html).toContain("ターンの間に文脈が編集されました")
    expect(html).toContain("6 → 1 件")
  })

  it("shows the note and a way to the model's context when open", () => {
    const edit = state.edits[0]
    if (edit === undefined) throw new Error("expected an edit")
    const html = renderToStaticMarkup(
      createElement(EditLineView, {
        edit,
        origin: "command",
        t: translator(en),
        openContext: () => {},
        open: true,
        onToggle: () => {},
      }),
    )
    expect(html).toContain('aria-expanded="true"')
    expect(html).toContain(NOTE.replace(">", "&gt;"))
    expect(html).toContain("Show the model&#x27;s context")
  })
})
