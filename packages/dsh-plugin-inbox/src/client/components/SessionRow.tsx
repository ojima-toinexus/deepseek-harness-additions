import type { KeyboardEvent, ReactNode } from "react"
import { waitsForYou } from "../../domain/status"
import { relativeLabel, statusLabel } from "../format"
import type { ContextMenuBindings, MenuTarget, Translate } from "../types"
import type { InboxRow } from "../view-model"
import { AlarmIcon, CheckIcon, PinIcon, SunIcon, UndoIcon } from "./icons"
import { StatusLabel } from "./StatusLabel"

export interface RowHandlers {
  open(row: InboxRow): void
  settle(row: InboxRow): void
  unsettle(row: InboxRow): void
  wake(row: InboxRow): void
  openSnooze(row: InboxRow, anchor: HTMLElement): void
}

export interface SessionRowProps {
  readonly row: InboxRow
  readonly variant: "card" | "line"
  readonly now: number
  readonly t: Translate
  readonly handlers: RowHandlers
  readonly menuOpen: boolean
  readonly contextMenu: ContextMenuBindings
  readonly clockLabel: (at: number) => string
  readonly renderFactorySlot: (name: string, props: Record<string, unknown>) => ReactNode
  readonly detail?: string
}

function Quick(props: {
  label: string
  onPress: (anchor: HTMLElement) => void
  children: ReactNode
  text?: boolean
  primary?: boolean
  popup?: boolean
}) {
  return (
    <button
      type="button"
      className={
        props.text === true
          ? "dsh-inbox-text-button dsh-inbox-quick"
          : "dsh-inbox-icon-button dsh-inbox-quick"
      }
      data-primary={props.primary === true ? "" : undefined}
      aria-haspopup={props.popup === true ? "menu" : undefined}
      aria-label={props.label}
      title={props.label}
      onClick={(event) => {
        event.stopPropagation()
        props.onPress(event.currentTarget)
      }}
    >
      {props.children}
    </button>
  )
}

function restingTime(
  row: InboxRow,
  now: number,
  t: Translate,
  clockLabel: (at: number) => string,
): string {
  const { placement } = row
  if (placement.section === "snoozed" && placement.snoozedUntil !== null) {
    return clockLabel(placement.snoozedUntil)
  }
  if (placement.section === "settled" && placement.settledAt !== null) {
    return relativeLabel(placement.settledAt, now, t)
  }
  return relativeLabel(placement.returnedAt, now, t)
}

function QuickActions(props: SessionRowProps & { target: MenuTarget; title: string }) {
  const { row, variant, t, handlers, target, title } = props
  const { section } = row.placement
  const waiting = waitsForYou(row.status)
  const snooze = waiting ? null : section === "snoozed" ? (
    <Quick label={t("action.wake")} onPress={() => handlers.wake(row)}>
      <SunIcon size={14} />
    </Quick>
  ) : (
    <Quick label={t("action.snooze")} popup onPress={(anchor) => handlers.openSnooze(row, anchor)}>
      <AlarmIcon size={14} />
    </Quick>
  )
  const settle = waiting ? null : section === "settled" ? (
    <Quick label={t("action.unsettle")} primary onPress={() => handlers.unsettle(row)}>
      <UndoIcon size={14} />
    </Quick>
  ) : (
    <Quick
      label={t("action.settle")}
      text={variant === "card"}
      primary
      onPress={() => handlers.settle(row)}
    >
      <CheckIcon size={13} />
      {variant === "card" ? (
        <span className="dsh-inbox-quick-text">{t("action.settle")}</span>
      ) : null}
    </Quick>
  )
  return (
    <span className="dsh-inbox-actions">
      {snooze}
      {settle}
      {props.renderFactorySlot("contextMenu.button", {
        target,
        label: t("action.more", { title }),
        className: "dsh-inbox-icon-button",
      })}
    </span>
  )
}

export function SessionRow(props: SessionRowProps) {
  const { row, variant, now, t, handlers, menuOpen, contextMenu, clockLabel, detail } = props
  const title = row.title ?? t("untitled")
  const target: MenuTarget = {
    kind: "session",
    value: { sessionId: row.id, displayTitle: row.title ?? "" },
  }
  const status = statusLabel(row.status, now, t)
  const accessibleName = [title, row.workspace, status, detail]
    .filter((part): part is string => part !== null && part !== undefined && part !== "")
    .join(", ")

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget) return
    if (event.key !== "Enter" && event.key !== " ") return
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    handlers.open(row)
  }
  const trigger = contextMenu.getTriggerProps(target, { onKeyDown }) as {
    readonly onContextMenu?: (event: unknown) => void
    readonly onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void
  }

  const resting = (
    <span className="dsh-inbox-resting">
      {status === null ? (
        restingTime(row, now, t, clockLabel)
      ) : (
        <StatusLabel status={row.status} now={now} t={t} />
      )}
    </span>
  )
  const titleNode = (
    <span className={row.title === null ? "dsh-inbox-title dsh-inbox-untitled" : "dsh-inbox-title"}>
      {title}
    </span>
  )
  const actions = <QuickActions {...props} target={target} title={title} />

  return (
    <div
      role="treeitem"
      tabIndex={0}
      aria-selected={row.selected}
      aria-label={accessibleName}
      onContextMenu={trigger.onContextMenu}
      onKeyDown={trigger.onKeyDown ?? onKeyDown}
      className={
        variant === "card" ? "dsh-inbox-row dsh-inbox-card" : "dsh-inbox-row dsh-inbox-line"
      }
      data-inbox-row={row.id}
      data-selected={row.selected ? "" : undefined}
      data-attention={row.attention ? "" : undefined}
      data-menu-open={menuOpen ? "" : undefined}
      data-detail={detail === undefined ? undefined : ""}
      onClick={() => handlers.open(row)}
    >
      {variant === "card" ? (
        <>
          <div className="dsh-inbox-meta">
            {row.pinned ? (
              <span
                className="dsh-inbox-pin"
                role="img"
                aria-label={t("pinned")}
                title={t("pinned")}
              >
                <PinIcon size={12} />
              </span>
            ) : null}
            <span className="dsh-inbox-workspace">{row.workspace ?? ""}</span>
            {resting}
            {actions}
          </div>
          <div className="dsh-inbox-main">{titleNode}</div>
        </>
      ) : (
        <>
          <div className="dsh-inbox-main">
            {titleNode}
            {resting}
            {actions}
          </div>
          {detail === undefined ? null : <div className="dsh-inbox-snippet">{detail}</div>}
        </>
      )}
    </div>
  )
}
