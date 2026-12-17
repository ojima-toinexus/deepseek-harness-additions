import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { ContextButton } from "../src/client/ContextButton"
import { ContextTabTitle } from "../src/client/ContextTabTitle"
import {
  type ContextScope,
  TAB_ID,
  TAB_KIND,
  wireContextFeature,
} from "../src/client/context-feature"
import { EDIT_NODE_KIND, editRowDefinition } from "../src/client/edit-rows"
import { en } from "../src/client/i18n"
import type { Translate } from "../src/client/types"

const t: Translate = (key) => en[key] ?? `missing:${key}`

function fakeScope() {
  const registrations: { options: Record<string, unknown>; component: unknown }[] = []
  const tabs: Record<string, unknown>[] = []
  const definitions: unknown[] = []
  const opened: string[] = []
  const disposers: (() => void)[] = []
  const scope: ContextScope = {
    effect: (run) => {
      disposers.push(run())
    },
    get: () => undefined,
    slots: {
      inject: (_name, register) => register(),
      register: (options, component) => {
        registrations.push({ options: options as unknown as Record<string, unknown>, component })
        return () => {}
      },
    },
    locale: { bind: () => t },
    remote: { $mount: async () => async () => {} },
    sidebarRight: {
      openTab: (kind) => {
        opened.push(kind)
      },
    },
    sidebarRightTabs: {
      register: (definition) => {
        tabs.push(definition as unknown as Record<string, unknown>)
        return () => {}
      },
    },
    uiConversation: {
      events: {
        register: (definition) => {
          definitions.push(definition)
          return () => {}
        },
      },
    },
  }
  return { scope, registrations, tabs, definitions, opened, disposers }
}

describe("context feature wiring", () => {
  it("registers the tab type, its body and title, the header button and the edit rows", () => {
    const f = fakeScope()
    wireContextFeature(f.scope)
    expect(f.tabs).toHaveLength(1)
    const [tab] = f.tabs
    if (tab === undefined) throw new Error("expected a tab type")
    expect(tab).toMatchObject({ id: TAB_ID, kind: TAB_KIND })
    expect((tab.title as () => string)()).toBe("Model's context")
    expect(f.definitions).toEqual([editRowDefinition])
    expect(
      f.registrations.map(({ options }) => [
        options.name,
        options.key ?? options.id,
        options.locale,
      ]),
    ).toEqual([
      ["sidebar.right.pane.tab", TAB_ID, "freehand"],
      ["sidebar.right.pane.tab.title", TAB_ID, "freehand"],
      ["conversation.session.header.utilities", "freehand-context", "freehand"],
      ["conversation.chat.node", EDIT_NODE_KIND, "freehand"],
    ])
  })

  it("opens the tab from the header button and from an edit row", () => {
    const f = fakeScope()
    wireContextFeature(f.scope)
    for (const { options } of f.registrations.slice(2)) {
      const injected = (options.inject as () => Record<string, () => void>)()
      const open = injected.open ?? injected.openContext
      open?.()
    }
    expect(f.opened).toEqual([TAB_KIND, TAB_KIND])
  })

  it("closes the remote reader with the scope", () => {
    const f = fakeScope()
    wireContextFeature(f.scope)
    expect(() => {
      for (const dispose of f.disposers) dispose()
    }).not.toThrow()
  })
})

describe("header button", () => {
  it("shows only in a freehand session", () => {
    const render = (preset: unknown) =>
      renderToStaticMarkup(
        createElement(ContextButton, {
          useProjection: (key: string) => (key === "agentPreset" ? preset : undefined),
          t,
          open: () => {},
        }),
      )
    expect(render("freehand")).toContain('aria-label="Show the model&#x27;s context"')
    expect(render("freehand")).toContain("<button")
    expect(render("freehand-creator")).toContain("<button")
    expect(render("default")).toBe("")
    expect(render(undefined)).toBe("")
  })
})

describe("tab title", () => {
  it("names the tab in the current language", () => {
    expect(renderToStaticMarkup(createElement(ContextTabTitle, { t }))).toContain(
      "Model&#x27;s context",
    )
  })
})
