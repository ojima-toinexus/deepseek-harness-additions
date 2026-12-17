import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { SessionRow, type SessionRowProps } from "../src/client/components/SessionRow"
import type { InboxRow } from "../src/client/view-model"
import type { SessionId } from "../src/shared/model"

const row: InboxRow = {
  id: "s1" as SessionId,
  title: "Hello",
  workspace: "ws",
  pinned: false,
  status: { kind: "idle" },
  attention: false,
  selected: false,
  group: null,
  placement: {
    section: "active",
    returnedAt: 0,
    settledAt: null,
    snoozedUntil: null,
    woke: false,
  },
}

const captured: { name: string; props: Record<string, unknown> }[] = []

function renderFactorySlot(name: string, props: Record<string, unknown>) {
  captured.push({ name, props })
  return null
}

function render(): string {
  const props: SessionRowProps = {
    row,
    variant: "line",
    now: 1_000,
    t: (key) => key,
    handlers: {
      open: () => {},
      settle: () => {},
      unsettle: () => {},
      wake: () => {},
      openSnooze: () => {},
    },
    menuOpen: false,
    contextMenu: { getTriggerProps: () => ({}) },
    clockLabel: String,
    renderFactorySlot,
  }
  return renderToStaticMarkup(createElement(SessionRow, props))
}

describe("SessionRow", () => {
  it("takes the menu button from the Factory with the list-row size", () => {
    captured.length = 0
    render()
    const entry = captured.find((item) => item.name === "contextMenu.button")
    expect(entry?.props).toEqual({
      target: { kind: "session", value: { sessionId: "s1", displayTitle: "Hello" } },
      label: "action.more",
      size: "row",
    })
    expect(entry?.props).not.toHaveProperty("className")
  })
})
