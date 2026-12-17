import { type ComponentType, createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import { en, ja } from "../src/client/i18n"
import { apply, inject } from "../src/client/index"
import { standardBashView } from "../src/client/standard"
import { installStyles } from "../src/client/styles"
import { translatorSource } from "../src/client/text"
import type {
  BashViewProps,
  ClientContext,
  LocaleService,
  SlotEntry,
  SlotRegistration,
  ToolViewProps,
  Translate,
} from "../src/client/types"

function fakeLocale() {
  let revision = 1
  const listeners = new Set<() => void>()
  const bound: string[] = []
  const locale: LocaleService = {
    register: () => () => {},
    bind: (namespace) => {
      bound.push(namespace)
      return (key) => `${namespace}:${key}:${revision}`
    },
    getSnapshot: () => ({ revision }),
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  return {
    locale,
    bound,
    listeners,
    change: () => {
      revision += 1
      for (const listener of [...listeners]) listener()
    },
  }
}

const DshBashRow: ComponentType<ToolViewProps> = () => createElement("div", { "data-dsh": "" })

function harness(initialEntries?: SlotEntry[]) {
  vi.stubGlobal("document", fakeDocument().doc)
  const registrations: { options: SlotRegistration; component: ComponentType<BashViewProps> }[] = []
  const entries: SlotEntry[] = initialEntries ?? [
    { component: DshBashRow, options: { key: "bash" } },
  ]
  const dictionaries: [string, string[]][] = []
  const disposers: (() => void)[] = []
  const logged: string[] = []
  const listeners = new Map<string, Set<(key: string) => void>>()
  const locale = fakeLocale()
  const injected: string[][] = []
  const ctx: ClientContext = {
    inject: (deps) => {
      injected.push(deps)
    },
    effect: (run) => {
      disposers.push(run())
    },
    on: (event, listener) => {
      const set = listeners.get(event) ?? new Set()
      set.add(listener)
      listeners.set(event, set)
      return () => {
        set.delete(listener)
      }
    },
    slots: {
      inject: (_name, register) => register(),
      register: (options, component) => {
        registrations.push({ options, component })
        entries.unshift({ component, options: { key: options.key } })
        for (const listener of [...(listeners.get("slots/changed") ?? [])]) listener(options.name)
        return () => {}
      },
      entries: () => entries,
    },
    locale: {
      ...locale.locale,
      register: (namespace, dicts) => {
        dictionaries.push([namespace, Object.keys(dicts)])
        return () => {}
      },
    },
    logger: {
      error: (message) => logged.push(message),
      warn: (message) => logged.push(message),
    },
  }
  return {
    ctx,
    registrations,
    dictionaries,
    disposers,
    logged,
    entries,
    injected,
    emit: (event: string, key: string) => {
      for (const listener of [...(listeners.get(event) ?? [])]) listener(key)
    },
  }
}

function fakeDocument() {
  const appended: { textContent: string; dataset: Record<string, string>; removed: boolean }[] = []
  const attributes = new Map<string, string>()
  const doc = {
    createElement: () => {
      const element = {
        textContent: "",
        dataset: {} as Record<string, string>,
        removed: false,
        remove() {
          element.removed = true
        },
      }
      return element
    },
    head: { append: (element: (typeof appended)[number]) => appended.push(element) },
    documentElement: {
      setAttribute: (name: string, value: string) => attributes.set(name, value),
      removeAttribute: (name: string) => attributes.delete(name),
    },
  }
  return { doc: doc as unknown as Document, appended, attributes }
}

describe("freehand client half", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("needs the slots and the locale", () => {
    expect(inject).toEqual(["slots", "locale"])
  })

  it("translates the same keys in en and ja", () => {
    expect(Object.keys(ja).sort()).toEqual(Object.keys(en).sort())
  })

  it("registers its dictionaries and one bash view in front of DSH's bash card", () => {
    const h = harness()
    apply(h.ctx)
    expect(h.dictionaries).toEqual([["freehand", ["en", "ja"]]])
    expect(h.registrations.map(({ options }) => options)).toMatchObject([
      { name: "tool.call.toolview", key: "bash", priority: -1, locale: "conversation" },
    ])
    expect(h.logged).toEqual([])
  })

  it("adds the model's context view only where its services exist", () => {
    const h = harness()
    apply(h.ctx)
    expect(h.injected).toEqual([["remote", "sidebarRight", "sidebarRightTabs", "uiConversation"]])
  })

  it("draws calls without freehand data with DSH's bash card", () => {
    const h = harness()
    apply(h.ctx)
    const registration = h.registrations[0]
    if (registration === undefined) throw new Error("expected a registration")
    const injected = registration.options.inject()
    const { freehandText } = injected.hooks
    const props: BashViewProps = {
      standardView: injected.standardView,
      phase: "start",
      block: {},
      useDisclosure: () => ({ expanded: false, toggle: () => {} }),
      useFreehandText: (select) => select(freehandText.getSnapshot()),
    }
    expect(renderToStaticMarkup(createElement(registration.component, props))).toBe(
      '<div data-dsh=""></div>',
    )
    expect(h.logged).toEqual([])
  })

  it("registers the card once DSH's bash card appears after the slot declaration", () => {
    const h = harness([])
    apply(h.ctx)
    expect(h.registrations).toEqual([])
    expect(h.logged).toEqual([])
    h.entries.push({ component: DshBashRow, options: { key: "bash" } })
    h.emit("slots/changed", "tool.call.toolview")
    expect(h.registrations.map(({ options }) => options.key)).toEqual(["bash"])
    expect(h.logged).toEqual([])
  })

  it("reports once when the slot has entries but not DSH's bash card", () => {
    const h = harness([])
    apply(h.ctx)
    h.entries.push({ component: () => null, options: { key: "read" } })
    h.emit("slots/changed", "tool.call.toolview")
    h.emit("slots/changed", "tool.call.toolview")
    expect(h.registrations).toEqual([])
    expect(h.logged).toEqual([
      "freehand: DSH's bash card is not registered, so the freehand bash card is not registered",
    ])
  })
})

describe("DSH's bash card", () => {
  const own: ComponentType<ToolViewProps> = () => null

  it("is the first other entry for the bash key", () => {
    const entries: SlotEntry[] = [
      { component: own, options: { key: "bash" } },
      { component: own, options: { key: "read" } },
      { component: DshBashRow, options: { key: "bash" } },
    ]
    expect(standardBashView(entries, own)).toBe(DshBashRow)
  })

  it("is undefined when DSH registered none", () => {
    expect(standardBashView([{ component: own, options: { key: "bash" } }], own)).toBeUndefined()
  })
})

describe("freehand text", () => {
  it("keeps one translator until the language changes", () => {
    const locale = fakeLocale()
    const source = translatorSource(locale.locale, "freehand")
    const first: Translate = source.getSnapshot()
    expect(source.getSnapshot()).toBe(first)
    expect(first("title")).toBe("freehand:title:1")
    const seen: number[] = []
    const stop = source.subscribe(() => seen.push(1))
    locale.change()
    expect(seen).toEqual([1])
    expect(source.getSnapshot()).not.toBe(first)
    expect(source.getSnapshot()("title")).toBe("freehand:title:2")
    stop()
    expect(locale.listeners.size).toBe(0)
  })
})

describe("styles", () => {
  it("adds one style element under the plugin attribute and removes it", () => {
    const { doc, appended, attributes } = fakeDocument()
    const remove = installStyles(doc)
    expect(appended).toHaveLength(1)
    expect(appended[0]?.textContent).toContain("[data-freehand-plugin] .fh-terminal")
    expect(attributes.has("data-freehand-plugin")).toBe(true)
    remove()
    expect(appended[0]?.removed).toBe(true)
    expect(attributes.has("data-freehand-plugin")).toBe(false)
  })

  it("uses only theme tokens for colors", () => {
    const { doc, appended } = fakeDocument()
    installStyles(doc)
    const css = appended[0]?.textContent ?? ""
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,6}\b|rgb\(/)
  })

  it("styles the context view and the edit rows under the plugin attribute", () => {
    const { doc, appended } = fakeDocument()
    installStyles(doc)
    const css = appended[0]?.textContent ?? ""
    for (const name of ["fh-edit-button", "fh-header-button", "fh-ctx-item", "fh-ctx-tint-tools"]) {
      expect(css).toContain(`[data-freehand-plugin] .${name}`)
    }
    expect(css).toContain("var(--dsw-alias-chart-tools)")
  })
})
