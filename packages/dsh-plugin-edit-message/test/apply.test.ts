import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  ACTION_ID,
  ACTION_ORDER,
  apply,
  inject,
  NAMESPACE,
  USER_ACTIONS_SLOT,
} from "../src/client/index"
import type { ClientContext } from "../src/client/types"

interface StyleTag {
  dataset: Record<string, string>
  textContent: string
  removed: boolean
  remove(): void
}

let styleTags: StyleTag[] = []

beforeEach(() => {
  styleTags = []
  vi.stubGlobal("document", {
    createElement: () => {
      const tag: StyleTag = {
        dataset: {},
        textContent: "",
        removed: false,
        remove() {
          tag.removed = true
        },
      }
      return tag
    },
    head: {
      append: (tag: StyleTag) => {
        styleTags.push(tag)
      },
    },
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function createHarness() {
  const effects: (() => void)[] = []
  const registrations: { options: Record<string, unknown>; component: unknown }[] = []
  const injected: string[] = []
  const locales: string[] = []

  const ctx = {
    effect: (effect: () => (() => void) | undefined) => {
      const dispose = effect()
      if (typeof dispose === "function") effects.push(dispose)
    },
    slots: {
      inject: (key: string, register: () => () => void) => {
        injected.push(key)
        return register()
      },
      register: (options: Record<string, unknown>, component: unknown) => {
        registrations.push({ options, component })
        return () => {
          registrations.splice(
            registrations.findIndex((entry) => entry.options === options),
            1,
          )
        }
      },
    },
    locale: {
      register: (namespace: string) => {
        locales.push(namespace)
        return () => {
          locales.splice(locales.indexOf(namespace), 1)
        }
      },
      bind: () => (key: string) => key,
    },
    sessions: {},
    uiWorkspace: {},
  }

  return {
    ctx: ctx as unknown as ClientContext,
    registrations,
    injected,
    locales,
    dispose() {
      for (const dispose of effects.reverse()) dispose()
    },
  }
}

describe("edit-message client half", () => {
  it("waits for the services the edit uses", () => {
    expect(inject).toEqual(
      expect.arrayContaining(["slots", "locale", "sessions", "uiWorkspace", "workspaces"]),
    )
  })

  it("registers the Edit action in the user message action list", () => {
    const harness = createHarness()
    apply(harness.ctx)

    expect(harness.injected).toEqual([USER_ACTIONS_SLOT])
    expect(harness.registrations).toHaveLength(1)
    const [entry] = harness.registrations
    expect(entry?.options).toEqual({
      name: "conversation.chat.user-actions",
      id: ACTION_ID,
      order: ACTION_ORDER,
      locale: NAMESPACE,
      inject: expect.any(Function),
    })
    expect(typeof entry?.component).toBe("function")
  })

  it("registers its dictionary and stylesheet and removes everything on teardown", () => {
    const harness = createHarness()
    apply(harness.ctx)

    expect(harness.locales).toEqual([NAMESPACE])
    expect(styleTags).toHaveLength(1)
    expect(styleTags[0]?.dataset.plugin).toBe("@loutres/dsh-plugin-edit-message")
    expect(styleTags[0]?.textContent).toContain(".dsh-em-action")

    harness.dispose()

    expect(styleTags[0]?.removed).toBe(true)
    expect(harness.locales).toEqual([])
    expect(harness.registrations).toEqual([])
  })
})
