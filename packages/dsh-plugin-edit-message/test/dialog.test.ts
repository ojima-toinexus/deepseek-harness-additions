import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { EditDialog } from "../src/client/EditDialog"
import type { EditOutcome } from "../src/client/edit"
import type { EditableMessage } from "../src/client/message"

const MESSAGE: EditableMessage = {
  turn: 2,
  turnStartSeq: 11,
  content: [{ type: "text", text: "hello" }],
  parts: { text: "hello", images: [], hasFiles: false },
}

const t = (key: string, params?: Record<string, unknown>): string =>
  params === undefined ? key : `${key}:${String(params.count)}`

function render(overrides: Partial<EditableMessage> = {}): string {
  return renderToStaticMarkup(
    createElement(EditDialog, {
      t,
      message: { ...MESSAGE, ...overrides },
      onCancel: () => {},
      onSend: async (): Promise<EditOutcome> => ({ ok: true, sessionId: "child" }),
    }),
  )
}

describe("EditDialog", () => {
  it("shows the message text in a modal dialog", () => {
    const markup = render()
    expect(markup).toContain('role="dialog"')
    expect(markup).toContain('aria-modal="true"')
    expect(markup).toContain("dsh-em-dialog")
    expect(markup).toContain("dialog.title")
    expect(markup).toContain(">hello</textarea>")
    expect(markup).toContain("editor.cancel")
    expect(markup).toContain("editor.send")
  })

  it("keeps Send disabled for an empty message", () => {
    const markup = render({ parts: { text: "", images: [], hasFiles: false } })
    expect(markup).toContain("disabled")
  })

  it("says how many images are sent again", () => {
    const markup = render({
      parts: {
        text: "hi",
        images: [
          { attachmentId: "a", mediaType: "image/png" },
          { attachmentId: "b", mediaType: "image/png" },
        ],
        hasFiles: false,
      },
    })
    expect(markup).toContain("editor.images:2")
  })
})
