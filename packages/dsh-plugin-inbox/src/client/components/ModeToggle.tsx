import type { ReactNode } from "react"
import { attentionCount } from "../search"
import type { ViewMode } from "../state/mode"
import type { SelectorHook, StandardProps, Translate } from "../types"
import { InboxIcon } from "./icons"

export interface ModeToggleInjected {
  readonly hooks: { readonly mode: unknown; readonly hidden: unknown }
  readonly toggle: () => void
}

type SourceProps = Pick<StandardProps, "useSessions" | "useSessionStatus" | "useWorkspaces"> & {
  readonly useHidden: SelectorHook<ReadonlySet<string>>
}

export type ModeToggleProps = SourceProps &
  Omit<ModeToggleInjected, "hooks"> & {
    readonly children: ReactNode
    readonly wide: boolean
    readonly useMode: SelectorHook<ViewMode>
    readonly t: Translate
  }

function AttentionBadge(props: SourceProps & { t: Translate }) {
  const list = props.useSessions((state) => state)
  const statuses = props.useSessionStatus((state) => state)
  const archived = props.useWorkspaces((state) => state.archivedSessionIds)
  const hidden = props.useHidden((value) => value)
  const count = attentionCount(list, statuses, new Set(archived), hidden)
  if (count === 0) return null
  return (
    <>
      <span className="dsh-inbox-badge" aria-hidden="true" />
      <span className="dsh-inbox-hidden">
        {props.t(count === 1 ? "toggle.attention.one" : "toggle.attention.other", { n: count })}
      </span>
    </>
  )
}

export function ModeToggle(props: ModeToggleProps) {
  const { children, wide, t, toggle } = props
  const inbox = props.useMode((value) => value) === "inbox"
  return (
    <>
      <button
        type="button"
        className="dsh-inbox-toggle"
        data-rail={wide ? undefined : ""}
        aria-pressed={inbox}
        title={t("toggle.label")}
        onClick={toggle}
      >
        <InboxIcon size={wide ? 16 : 18} />
        <span className="dsh-inbox-hidden">{t("toggle.label")}</span>
        {inbox ? null : (
          <AttentionBadge
            useSessions={props.useSessions}
            useSessionStatus={props.useSessionStatus}
            useWorkspaces={props.useWorkspaces}
            useHidden={props.useHidden}
            t={t}
          />
        )}
      </button>
      {children}
    </>
  )
}
