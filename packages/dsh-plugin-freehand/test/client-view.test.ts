import { type ComponentType, createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { en } from "../src/client/i18n"
import type {
  BashViewProps,
  Disclosure,
  ToolResultBlock,
  ToolViewProps,
  Translate,
} from "../src/client/types"
import { FreehandBashView } from "../src/client/view"
import { bashMetaOf, bashText } from "../src/core/bash-meta"
import type { BashStatus } from "../src/core/types"

const STATUS_LINE =
  "[harness] turn 2 | context 10 tokens | total in 10 (cached 0) out 1 | 0.1 min elapsed"
const EDIT_NOTE = "[harness] loaded your edited transcript.json (4 -> 3 items)."

const t: Translate = (key, params) =>
  (en[key] ?? key).replace(/\{(\w+)\}/g, (_match, name: string) => String(params?.[name]))

function standardStub(seen: ToolViewProps[]): ComponentType<ToolViewProps> {
  return (props) => {
    seen.push(props)
    return createElement("div", { "data-standard": "" })
  }
}

function result(output: string, status: BashStatus, notes: string[]): ToolResultBlock {
  return {
    kind: "tool-result",
    content: [{ type: "text", text: bashText(output, status, notes) }],
    isError: false,
    meta: bashMetaOf(status, notes),
    call: {
      name: "bash",
      argsRaw: JSON.stringify({ command: "ls -la\npwd", description: "List all files" }),
    },
  }
}

function render(
  phase: BashViewProps["phase"],
  block: object,
  options: { expanded?: boolean; inspect?: () => void } = {},
) {
  const seen: ToolViewProps[] = []
  const disclosure: Disclosure = { expanded: options.expanded ?? false, toggle: () => {} }
  const conversationT: Translate = (key) => `conversation:${key}`
  const props: BashViewProps = {
    phase,
    block,
    callId: "c1",
    toolName: "bash",
    t: conversationT,
    useDisclosure: () => disclosure,
    inspect: options.inspect,
    useFreehandText: (select) => select(t),
    standardView: standardStub(seen),
  }
  return { html: renderToStaticMarkup(createElement(FreehandBashView, props)), seen, conversationT }
}

const ok: BashStatus = { kind: "exited", exitCode: 0, durationMs: 1234, cwd: "/home/me/app" }
const failed: BashStatus = { ...ok, exitCode: 2 }
const timedOut: BashStatus = { kind: "timed-out", timeoutSeconds: 5, cwd: "/home/me/app" }

describe("freehand bash view", () => {
  it("shows a freehand result as a collapsed row with its description", () => {
    const { html, seen } = render("result", result("hi", ok, [STATUS_LINE]))
    expect(seen).toEqual([])
    expect(html).toContain('data-state="done"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain(">Bash<")
    expect(html).toContain("List all files")
    expect(html).not.toContain("fh-badge")
    expect(html).not.toContain("[harness]")
  })

  it("shows the command, the output, the duration and the harness lines when open", () => {
    const { html } = render("result", result("hi\nthere", ok, [EDIT_NOTE, STATUS_LINE]), {
      expanded: true,
    })
    expect(html).toContain('aria-expanded="true"')
    expect(html).toContain(">app<")
    expect(html).toContain(">ls -la<")
    expect(html).toContain(">pwd<")
    expect(html).toContain('<div class="fh-line">hi</div><div class="fh-line">there</div>')
    expect(html).not.toContain("[exit 0")
    expect(html).toContain(">1.2s<")
    expect(html).toContain(`<span class="fh-visually-hidden">${en.notes}</span>`)
    expect(html).toContain(EDIT_NOTE.replace(">", "&gt;"))
    expect(html).toContain(`<div class="fh-note">${STATUS_LINE}</div>`)
    expect(html).toContain(">Copy<")
  })

  it("marks a failed command with its exit code", () => {
    const { html } = render("result", result("", failed, [STATUS_LINE]), { expanded: true })
    expect(html).toContain('data-state="error"')
    expect(html).toContain("exit code 2")
    expect(html).toContain(">Failed<")
    expect(html).toContain(">No output<")
    expect(html).not.toContain(">Copy<")
  })

  it("marks a timed-out command", () => {
    const { html } = render("result", result("part", timedOut, [STATUS_LINE]), { expanded: true })
    expect(html).toContain('data-state="error"')
    expect(html).toContain("timed out after 5s")
    expect(html).not.toContain("[killed after")
    expect(html).not.toContain("fh-duration")
  })

  it("marks a command that was not run", () => {
    const block = result("bash: timeout_s must be between 1 and 86400", { kind: "not-run" }, [
      STATUS_LINE,
    ])
    const { html } = render("result", block, { expanded: true })
    expect(html).toContain('data-state="error"')
    expect(html).toContain("not run")
    expect(html).toContain(">$<")
    expect(html).toContain("bash: timeout_s must be between 1 and 86400")
  })

  it("offers Inspect when the call can be inspected", () => {
    const inspect = () => {}
    expect(render("result", result("", ok, []), { expanded: true, inspect }).html).toContain(
      ">Inspect<",
    )
    expect(render("result", result("", ok, []), { expanded: true }).html).not.toContain(">Inspect<")
  })

  it("leaves running calls to DSH's bash card with the same props", () => {
    const block = { phase: "start", argsRaw: "{}" }
    const { html, seen, conversationT } = render("start", block)
    expect(html).toBe('<div data-standard=""></div>')
    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({ phase: "start", block, callId: "c1", t: conversationT })
    expect(seen[0]).not.toHaveProperty("useFreehandText")
    expect(seen[0]).not.toHaveProperty("standardView")
  })

  it("leaves results recorded before this card to DSH's bash card", () => {
    const old = { ...result("hi", ok, [STATUS_LINE]), meta: { exitCode: 0, timedOut: false } }
    const { html, seen } = render("result", old)
    expect(html).toBe('<div data-standard=""></div>')
    expect(seen[0]?.block).toBe(old)
  })

  it("leaves error results to DSH's bash card", () => {
    const { seen } = render("result", { ...result("", ok, []), isError: true })
    expect(seen).toHaveLength(1)
  })
})
