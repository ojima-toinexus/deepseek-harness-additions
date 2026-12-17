import { snoozePresets } from "../domain/snooze"
import type { SessionId } from "../shared/model"
import { createInboxActions } from "./actions"
import { type BridgeContext, createInboxBridge } from "./bridge"
import { InboxBrowser, type InboxBrowserInjected } from "./components/InboxBrowser"
import { MENU_ICONS } from "./components/MenuIcon"
import { ModeToggle, type ModeToggleInjected } from "./components/ModeToggle"
import type { RowHandlers } from "./components/SessionRow"
import { clockLabel } from "./format"
import { en, ja } from "./i18n"
import { createInboxMenus, type LabeledPreset, titleOfRow } from "./menus"
import { createClock } from "./state/clock"
import { createGroups, GROUPS_SERVICE } from "./state/groups"
import { createModeStore } from "./state/mode"
import { createShelfStore } from "./state/shelves"
import { browserStorage, createStore } from "./state/store"
import { createVisibility, VISIBILITY_SERVICE } from "./state/visibility"
import { INBOX_CSS } from "./styles"
import type {
  ContextMenus,
  MenuTarget,
  ObservableSnapshot,
  SessionsService,
  Translate,
  UiWorkspace,
} from "./types"
import type { InboxView } from "./view-model"

export const inject = [
  "slots",
  "locale",
  "remote",
  "uiWorkspace",
  "sessions",
  "contextMenus",
  "uiSession.sessionStatus",
]

export const NAMESPACE = "inbox"

const PLUGIN_ID = "@loutres/dsh-plugin-inbox"
const CLOCK_STEP_MS = 30_000
const TOGGLE_ORDER = -100
const BROWSER_PRIORITY = -1

type Registration = () => void

interface ClientContext extends BridgeContext {
  effect(setup: () => () => void, label?: string): void
  provide(name: string, value: unknown): void
  slots: {
    inject(name: string, install: () => Registration | Iterable<Registration>): Registration
    register(options: Record<string, unknown>, component: unknown): Registration
  }
  locale: {
    register(namespace: string, dicts: Record<string, Record<string, string>>): Registration
    bind(namespace: string): Translate
    getLocale(): { readonly active: string }
  }
  uiWorkspace: UiWorkspace
  sessions: SessionsService
  contextMenus: ContextMenus & { readonly active: ObservableSnapshot<MenuTarget | null> }
}

function rowElement(sessionId: SessionId): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-inbox-row="${CSS.escape(sessionId)}"]`)
}

export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NAMESPACE, { en, ja }), "inbox: dictionaries")
  ctx.effect(() => {
    const tag = document.createElement("style")
    tag.dataset.plugin = PLUGIN_ID
    tag.dataset.pluginCss = `${PLUGIN_ID}/inbox.css`
    tag.textContent = INBOX_CSS
    document.head.append(tag)
    return () => {
      tag.remove()
    }
  }, "inbox: stylesheet")

  const visibility = createVisibility()
  ctx.provide(VISIBILITY_SERVICE, visibility.service)
  const groups = createGroups()
  ctx.provide(GROUPS_SERVICE, groups.service)

  const t = ctx.locale.bind(NAMESPACE)
  const bridge = createInboxBridge(ctx)
  ctx.effect(() => {
    bridge.start()
    return () => bridge.dispose()
  }, "inbox: Host marks")

  const mode = createModeStore(browserStorage())
  const shelves = createShelfStore(browserStorage())
  const clock = createClock(CLOCK_STEP_MS, () => Date.now())
  const viewStore = createStore<InboxView | null>(null)
  const actions = createInboxActions({
    bridge,
    notify: (text, success, action) => ctx.contextMenus.notify(text, success, action),
    t,
  })
  const formatClock = (at: number): string =>
    clockLabel(at, Date.now(), ctx.locale.getLocale().active)
  const presets = (): readonly LabeledPreset[] =>
    snoozePresets(new Date()).map((preset) => ({
      id: preset.id,
      until: preset.until,
      label: t(`snooze.${preset.id}`),
      timeLabel: formatClock(preset.until),
    }))
  const openSnoozeAt = (sessionId: SessionId, anchor: HTMLElement): void => {
    const rect = anchor.getBoundingClientRect()
    ctx.contextMenus.open(
      { kind: "inboxSnooze", value: { sessionId } },
      { x: rect.left, y: rect.bottom },
    )
  }
  const openSnoozeMenu = (sessionId: SessionId): void => {
    const element = rowElement(sessionId)
    if (element !== null) openSnoozeAt(sessionId, element)
  }

  const handlers: RowHandlers = {
    open(row) {
      ctx.uiWorkspace.openSession(row.id)
      if (row.placement.woke) void actions.wake(row.id)
    },
    settle(row) {
      void actions.settle(row.id, titleOfRow(row, t))
    },
    unsettle(row) {
      void actions.unsettle(row.id)
    },
    wake(row) {
      void actions.wake(row.id)
    },
    openSnooze(row, anchor) {
      openSnoozeAt(row.id, anchor)
    },
  }

  const menus = createInboxMenus({ mode, view: viewStore, actions, t, presets, openSnoozeMenu })
  ctx.effect(() => ctx.contextMenus.register(menus.session), "inbox: session menu")
  ctx.effect(() => ctx.contextMenus.register(menus.snooze), "inbox: snooze menu")
  ctx.effect(
    () =>
      ctx.slots.inject("contextMenu.icon", function* () {
        for (const [key, Icon] of Object.entries(MENU_ICONS)) {
          yield ctx.slots.register({ name: "contextMenu.icon", key }, Icon)
        }
      }),
    "inbox: menu icons",
  )

  const toggleInjected = (): ModeToggleInjected => ({
    hooks: { mode, hidden: visibility.hidden },
    toggle: () => mode.toggle(),
  })
  ctx.effect(
    () =>
      ctx.slots.inject("sidebar.session.action", () =>
        ctx.slots.register(
          {
            name: "sidebar.session.action",
            id: "inbox.toggle",
            order: TOGGLE_ORDER,
            locale: NAMESPACE,
            inject: toggleInjected,
          },
          ModeToggle,
        ),
      ),
    "inbox: view toggle",
  )

  const browserInjected = (): InboxBrowserInjected => ({
    hooks: {
      inbox: bridge.state,
      clock,
      shelves,
      menuTarget: ctx.contextMenus.active,
      hidden: visibility.hidden,
      groups: groups.groups,
    },
    viewStore,
    handlers,
    toggleShelf: (shelf) => shelves.toggle(shelf),
    toggleGroup: (group) => shelves.toggleGroup(group),
    showMoreSettled: () => shelves.showMoreSettled(),
    searchContent: async (query, signal) => {
      const result = await ctx.sessions.search(query, signal)
      if (!result.ok) throw new Error(result.error.message)
      return result.value.items
    },
    clockLabel: formatClock,
  })
  ctx.effect(() => {
    let registration: Registration | undefined
    const sync = (): void => {
      registration?.()
      registration = undefined
      viewStore.set(null)
      if (mode.getSnapshot() !== "inbox") return
      registration = ctx.slots.inject("sidebar.workspaces", () =>
        ctx.slots.register(
          {
            name: "sidebar.workspaces",
            priority: BROWSER_PRIORITY,
            locale: NAMESPACE,
            inject: browserInjected,
          },
          InboxBrowser,
        ),
      )
    }
    sync()
    const stop = mode.subscribe(sync)
    return () => {
      stop()
      registration?.()
      viewStore.set(null)
    }
  }, "inbox: browser")
}
