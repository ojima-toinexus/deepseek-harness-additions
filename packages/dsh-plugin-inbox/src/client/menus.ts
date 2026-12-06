import { waitsForYou } from "../domain/status"
import type { SessionId } from "../shared/model"
import type { InboxActions } from "./actions"
import type { ViewMode } from "./state/mode"
import type { MenuAction, MenuContribution, ObservableSnapshot, Translate } from "./types"
import { findRow, type InboxRow, type InboxView } from "./view-model"

export const ICON_KEYS = {
  settle: "inbox.settle",
  unsettle: "inbox.unsettle",
  snooze: "inbox.snooze",
  wake: "inbox.wake",
} as const

export interface LabeledPreset {
  readonly id: string
  readonly until: number
  readonly label: string
  readonly timeLabel: string
}

export interface MenuDeps {
  readonly mode: ObservableSnapshot<ViewMode>
  readonly view: ObservableSnapshot<InboxView | null>
  readonly actions: InboxActions
  readonly t: Translate
  readonly presets: () => readonly LabeledPreset[]
  readonly openSnoozeMenu: (sessionId: SessionId) => void
}

export interface InboxMenus {
  readonly session: MenuContribution<{
    readonly sessionId: SessionId
    readonly displayTitle: string
  }>
  readonly snooze: MenuContribution<{ readonly sessionId: SessionId }>
}

export const SESSION_MENU_ORDER = 50

export function titleOfRow(row: InboxRow, t: Translate): string {
  return row.title ?? t("untitled")
}

function sessionActions(row: InboxRow, deps: MenuDeps): readonly MenuAction[] {
  const { actions, t, openSnoozeMenu } = deps
  if (waitsForYou(row.status)) return []
  const { section } = row.placement
  const settle: MenuAction =
    section === "settled"
      ? {
          id: "unsettle",
          label: t("action.unsettle"),
          icon: { key: ICON_KEYS.unsettle },
          run: () => actions.unsettle(row.id),
        }
      : {
          id: "settle",
          label: t("action.settle"),
          icon: { key: ICON_KEYS.settle },
          run: () => actions.settle(row.id, titleOfRow(row, t)),
        }
  const snooze: MenuAction =
    section === "snoozed"
      ? {
          id: "wake",
          label: t("action.wake"),
          icon: { key: ICON_KEYS.wake },
          run: () => actions.wake(row.id),
        }
      : {
          id: "snooze",
          label: t("action.snoozeMenu"),
          icon: { key: ICON_KEYS.snooze },
          run: () => openSnoozeMenu(row.id),
        }
  return [settle, snooze]
}

export function createInboxMenus(deps: MenuDeps): InboxMenus {
  const { mode, view, actions, t, presets } = deps
  const rowOf = (sessionId: SessionId): InboxRow | undefined => {
    const current = view.getSnapshot()
    return current === null ? undefined : findRow(current, sessionId)
  }
  return {
    session: {
      id: "inbox.session",
      target: "session",
      order: SESSION_MENU_ORDER,
      observe: () => [mode, view],
      resolve: ({ sessionId }) => {
        if (mode.getSnapshot() !== "inbox") return []
        const row = rowOf(sessionId)
        return row === undefined ? [] : sessionActions(row, deps)
      },
    },
    snooze: {
      id: "inbox.snooze",
      target: "inboxSnooze",
      order: 0,
      resolve: ({ sessionId }) =>
        presets().map((preset) => ({
          id: preset.id,
          label: t("snooze.at", { label: preset.label, time: preset.timeLabel }),
          icon: { key: ICON_KEYS.snooze },
          run: () => actions.snooze(sessionId, preset.until, preset.timeLabel),
        })),
    },
  }
}
