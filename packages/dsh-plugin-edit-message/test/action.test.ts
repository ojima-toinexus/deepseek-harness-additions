import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { EditAction, type EditActionProps } from "../src/client/EditAction"
import type { EditOutcome, EditRequest } from "../src/client/edit"
import type { ChatSnapshot, MessageNode } from "../src/client/message"

const edit = async (_request: EditRequest): Promise<EditOutcome> => ({
  ok: true,
  sessionId: "child",
})

function userNode(overrides: Partial<MessageNode> = {}): MessageNode {
  return {
    kind: "user",
    data: { messageId: "m1", content: [{ type: "text", text: "hi" }] },
    location: { kind: "step", turn: { turn: 3, start: { seq: 40 } }, step: { step: 1 } },
    ...overrides,
  }
}

interface Options {
  nodes?: MessageNode[]
  messageId?: string
  running?: boolean
  subagent?: unknown
  access?: boolean
}

function render(options: Options = {}): string {
  const nodes = options.nodes ?? [userNode()]
  const props: EditActionProps = {
    messageId: options.messageId ?? "m1",
    sessionId: "src",
    useChat: (selector) => selector({ nodes: { values: () => nodes } } as ChatSnapshot),
    useSession: (selector) =>
      selector({ running: options.running === true, subagent: options.subagent ?? null }),
    useAccess: () => options.access ?? true,
    t: (key) => key,
    edit,
  }
  return renderToStaticMarkup(createElement(EditAction, props))
}

describe("EditAction", () => {
  it("renders an Edit action for an editable message", () => {
    const markup = render()
    expect(markup).toContain('class="dsh-em-action"')
    expect(markup).toContain('aria-label="edit"')
    expect(markup).toContain("<svg")
    expect(markup).not.toContain("aria-disabled")
    expect(markup).not.toContain("data-unavailable")
  })

  it("dims the action and explains why it cannot edit", () => {
    const running = render({ running: true })
    expect(running).toContain('aria-disabled="true"')
    expect(running).toContain('data-unavailable=""')
    expect(running).toContain('title="edit.running"')
    expect(running).toContain("edit.running")

    expect(
      render({ nodes: [userNode({ data: { messageId: "m1", content: [{ type: "file" }] } })] }),
    ).toContain('title="edit.files"')
    expect(render({ access: false })).toContain('title="edit.noAccess"')
  })

  it("renders nothing for messages it cannot edit", () => {
    expect(render({ nodes: [userNode({ kind: "steering" })] })).toBe("")
    expect(
      render({
        nodes: [
          userNode({
            location: { kind: "step", turn: { turn: 3, start: { seq: 40 } }, step: { step: 2 } },
          }),
        ],
      }),
    ).toBe("")
    expect(render({ messageId: "missing" })).toBe("")
    expect(render({ subagent: {} })).toBe("")
  })
})
