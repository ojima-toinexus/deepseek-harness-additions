import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react"
import type { SessionGroup } from "../../domain/groups"
import type { InboxState } from "../bridge"
import { type ContentHit, contentQuery, type SearchResult, searchRows } from "../search"
import type { Shelf, ShelfState } from "../state/shelves"
import type { Store } from "../state/store"
import type { MenuTarget, SelectorHook, StandardProps, Translate } from "../types"
import { buildInboxView, type InboxGroupView, type InboxRow, type InboxView } from "../view-model"
import { ChevronIcon, CloseIcon, SearchIcon } from "./icons"
import { type RowHandlers, SessionRow } from "./SessionRow"

const SEARCH_LIMIT = 20
const SEARCH_DELAY_MS = 250

export interface InboxBrowserInjected {
  readonly hooks: {
    readonly inbox: unknown
    readonly clock: unknown
    readonly shelves: unknown
    readonly menuTarget: unknown
    readonly hidden: unknown
    readonly groups: unknown
  }
  readonly viewStore: Store<InboxView | null>
  readonly handlers: RowHandlers
  readonly toggleShelf: (shelf: Shelf) => void
  readonly toggleGroup: (group: string) => void
  readonly showMoreSettled: () => void
  readonly searchContent: (query: string, signal: AbortSignal) => Promise<readonly ContentHit[]>
  readonly clockLabel: (at: number) => string
}

export type InboxBrowserProps = StandardProps &
  Omit<InboxBrowserInjected, "hooks"> & {
    readonly wide: boolean
    readonly expandSidebar: () => void
    readonly useSectionScroller: () => { bindScrollerRef: (element: HTMLElement | null) => void }
    readonly useInbox: SelectorHook<InboxState>
    readonly useClock: SelectorHook<number>
    readonly useShelves: SelectorHook<ShelfState>
    readonly useMenuTarget: SelectorHook<MenuTarget | null>
    readonly useHidden: SelectorHook<ReadonlySet<string>>
    readonly useGroups: SelectorHook<readonly SessionGroup[]>
    readonly t: Translate
  }

type ContentSearch =
  | { readonly state: "idle" | "off" | "pending"; readonly hits: readonly ContentHit[] }
  | { readonly state: "ready"; readonly hits: readonly ContentHit[] }
  | { readonly state: "failed"; readonly hits: readonly ContentHit[]; readonly message: string }

const IDLE_SEARCH: ContentSearch = { state: "idle", hits: [] }
const OFF_SEARCH: ContentSearch = { state: "off", hits: [] }

function menuSessionOf(target: MenuTarget | null): string | null {
  return target !== null && target.kind === "session" ? target.value.sessionId : null
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function useContentSearch(
  query: string,
  enabled: boolean,
  search: InboxBrowserInjected["searchContent"],
): ContentSearch {
  const [result, setResult] = useState<ContentSearch>(IDLE_SEARCH)
  useEffect(() => {
    const request = contentQuery(query, enabled)
    if (request === null) {
      setResult(enabled ? IDLE_SEARCH : OFF_SEARCH)
      return
    }
    setResult({ state: "pending", hits: [] })
    const controller = new AbortController()
    const timer = setTimeout(() => {
      search(request, controller.signal).then(
        (hits) => {
          if (!controller.signal.aborted) setResult({ state: "ready", hits })
        },
        (error: unknown) => {
          if (!controller.signal.aborted) {
            setResult({ state: "failed", hits: [], message: messageOf(error) })
          }
        },
      )
    }, SEARCH_DELAY_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, enabled, search])
  return result
}

export function InboxBrowser(props: InboxBrowserProps) {
  const { wide, t, viewStore, handlers } = props
  const list = props.useSessions((state) => state)
  const statuses = props.useSessionStatus((state) => state)
  const workspaces = props.useWorkspaces((state) => state)
  const panelActive = props.usePanelInfo((info) => info.activePanelId !== null)
  const inbox = props.useInbox((state) => state)
  const now = props.useClock((value) => value)
  const shelves = props.useShelves((state) => state)
  const menuSession = props.useMenuTarget(menuSessionOf)
  const hidden = props.useHidden((value) => value)
  const groups = props.useGroups((value) => value)
  const contextMenu = props.useContextMenu()
  const { bindScrollerRef } = props.useSectionScroller()
  const [query, setQuery] = useState("")
  const searchInput = useRef<HTMLInputElement>(null)
  const [focusSearch, setFocusSearch] = useState(false)

  const snapshot = inbox.snapshot
  const view = useMemo(
    () =>
      snapshot === null
        ? null
        : buildInboxView({
            list,
            statuses,
            workspaces,
            snapshot,
            now,
            panelActive,
            hidden,
            groups,
          }),
    [list, statuses, workspaces, snapshot, now, panelActive, hidden, groups],
  )

  useEffect(() => {
    viewStore.set(view)
  }, [view, viewStore])

  useEffect(() => {
    if (!wide || !focusSearch) return
    searchInput.current?.focus({ preventScroll: true })
    setFocusSearch(false)
  }, [wide, focusSearch])

  const content = useContentSearch(
    query,
    snapshot?.capabilities.contentSearch === true,
    props.searchContent,
  )
  const searching = query.trim() !== ""
  const results = useMemo(
    () => (view === null || !searching ? [] : searchRows(view, query, content.hits, SEARCH_LIMIT)),
    [view, searching, query, content.hits],
  )

  if (!wide) {
    return (
      <div className="dsh-inbox" data-rail="">
        <div className="dsh-inbox-header">
          <button
            type="button"
            className="dsh-inbox-rail-button"
            aria-label={t("search.open")}
            title={t("search.open")}
            onClick={() => {
              setFocusSearch(true)
              props.expandSidebar()
            }}
          >
            <SearchIcon size={18} />
          </button>
        </div>
      </div>
    )
  }

  const rowProps = {
    now,
    t,
    handlers,
    contextMenu,
    clockLabel: props.clockLabel,
    renderFactorySlot: props.renderFactorySlot,
  }
  const card = (row: InboxRow): ReactNode => (
    <SessionRow
      key={row.id}
      row={row}
      variant="card"
      menuOpen={menuSession === row.id}
      {...rowProps}
    />
  )
  const line = (row: InboxRow): ReactNode => (
    <SessionRow
      key={row.id}
      row={row}
      variant="line"
      menuOpen={menuSession === row.id}
      {...rowProps}
    />
  )
  const openResult = (result: SearchResult): void => {
    setQuery("")
    handlers.open(result.row)
  }
  const resultDetail = (result: SearchResult): string =>
    [
      result.row.group?.label ?? t(`section.${result.row.placement.section}`),
      result.row.workspace,
      result.snippet,
    ]
      .filter((part): part is string => part !== null && part !== "")
      .join(" · ")

  return (
    <div className="dsh-inbox" data-searching={searching ? "" : undefined}>
      <div className="dsh-inbox-header" data-sidebar-workspace-header="">
        <div className="dsh-inbox-search">
          <SearchIcon size={14} />
          <input
            ref={searchInput}
            type="search"
            value={query}
            placeholder={t("search.placeholder")}
            aria-label={t("search.aria")}
            onChange={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setQuery("")
              if (event.key === "Enter" && results[0] !== undefined) openResult(results[0])
            }}
          />
          {searching ? (
            <button
              type="button"
              className="dsh-inbox-icon-button"
              aria-label={t("search.clear")}
              onClick={() => {
                setQuery("")
                searchInput.current?.focus()
              }}
            >
              <CloseIcon size={12} />
            </button>
          ) : null}
        </div>
      </div>
      <div
        ref={bindScrollerRef}
        className="dsh-inbox-list"
        data-sidebar-list-area=""
        role="tree"
        aria-label={t("list.aria")}
      >
        {inbox.error !== null && snapshot === null ? (
          <div className="dsh-inbox-error" role="alert">
            {t("loading.error", { message: inbox.error })}
          </div>
        ) : null}
        {view === null ? (
          inbox.error === null ? (
            <div className="dsh-inbox-empty" role="status">
              {t("loading")}
            </div>
          ) : null
        ) : searching ? (
          <>
            {results.map((result) => (
              <SessionRow
                key={result.row.id}
                row={result.row}
                variant="line"
                menuOpen={menuSession === result.row.id}
                detail={resultDetail(result)}
                {...rowProps}
                handlers={{ ...handlers, open: () => openResult(result) }}
              />
            ))}
            {content.state === "pending" ? (
              <div className="dsh-inbox-empty" role="status">
                {t("search.pending")}
              </div>
            ) : content.state === "failed" ? (
              <div className="dsh-inbox-error" role="alert">
                {t("search.failed", { message: content.message })}
              </div>
            ) : null}
            {content.state !== "pending" && content.state !== "failed" && results.length === 0 ? (
              <div className="dsh-inbox-empty" role="status">
                {t("search.empty")}
              </div>
            ) : null}
            {content.state === "off" ? (
              <div className="dsh-inbox-empty" role="note">
                {t("search.titleOnly")}
              </div>
            ) : null}
          </>
        ) : (
          <Sections
            view={view}
            shelves={shelves}
            t={t}
            card={card}
            line={line}
            toggleShelf={props.toggleShelf}
            toggleGroup={props.toggleGroup}
            showMoreSettled={props.showMoreSettled}
          />
        )}
      </div>
    </div>
  )
}

function Group(props: { label: ReactNode; labelId: string; children: ReactNode }) {
  return (
    <fieldset aria-labelledby={props.labelId} className="dsh-inbox-group">
      {props.label}
      {props.children}
    </fieldset>
  )
}

function ShelfGroup(props: {
  title: string
  rows: readonly InboxRow[]
  limit: number
  open: boolean
  attention: number
  t: Translate
  render: (row: InboxRow) => ReactNode
  onToggle: () => void
  footer?: ReactNode
}) {
  const labelId = useId()
  if (props.rows.length === 0) return null
  return (
    <Group
      labelId={labelId}
      label={
        <button
          id={labelId}
          type="button"
          className="dsh-inbox-shelf"
          aria-expanded={props.open}
          onClick={props.onToggle}
        >
          <span className="dsh-inbox-chevron" aria-hidden="true">
            <ChevronIcon size={12} />
          </span>
          <span className="dsh-inbox-shelf-title">{props.title}</span>
          {props.attention > 0 ? (
            <span className="dsh-inbox-shelf-attention">
              <span className="dsh-inbox-shelf-dot" aria-hidden="true" />
              <span aria-hidden="true">{props.attention}</span>
              <span className="dsh-inbox-hidden">
                {props.t(props.attention === 1 ? "shelf.attention.one" : "shelf.attention.other", {
                  n: props.attention,
                })}
              </span>
            </span>
          ) : null}
          <span className="dsh-inbox-shelf-count">{props.rows.length}</span>
        </button>
      }
    >
      {props.open ? props.rows.slice(0, props.limit).map(props.render) : null}
      {props.open ? props.footer : null}
    </Group>
  )
}

function Sections(props: {
  view: InboxView
  shelves: ShelfState
  t: Translate
  card: (row: InboxRow) => ReactNode
  line: (row: InboxRow) => ReactNode
  toggleShelf: (shelf: Shelf) => void
  toggleGroup: (group: string) => void
  showMoreSettled: () => void
}) {
  const { view, shelves, t, card, line } = props
  const { pinned, active, working, snoozed, settled } = view.sections
  const pinnedId = useId()
  const activeId = useId()
  const hasPinned = pinned.length > 0
  const groupShelf = (group: InboxGroupView): ReactNode => (
    <ShelfGroup
      key={group.id}
      title={group.label}
      rows={group.rows}
      limit={group.rows.length}
      open={shelves.groups[group.id] === true}
      attention={group.attention}
      t={t}
      render={card}
      onToggle={() => props.toggleGroup(group.id)}
    />
  )
  return (
    <>
      {hasPinned ? (
        <Group
          labelId={pinnedId}
          label={
            <div id={pinnedId} className="dsh-inbox-label">
              {t("section.pinned")}
            </div>
          }
        >
          {pinned.map(card)}
        </Group>
      ) : null}
      <Group
        labelId={activeId}
        label={
          <div id={activeId} className={hasPinned ? "dsh-inbox-label" : "dsh-inbox-hidden"}>
            {t("section.active")}
          </div>
        }
      >
        {active.length === 0 ? (
          <div className="dsh-inbox-empty">{t("empty.active")}</div>
        ) : (
          active.map(card)
        )}
      </Group>
      <ShelfGroup
        title={t("section.working")}
        rows={working}
        limit={working.length}
        open={shelves.open.working}
        attention={0}
        t={t}
        render={card}
        onToggle={() => props.toggleShelf("working")}
      />
      {view.groups.map(groupShelf)}
      <ShelfGroup
        title={t("section.snoozed")}
        rows={snoozed}
        limit={snoozed.length}
        open={shelves.open.snoozed}
        attention={0}
        t={t}
        render={line}
        onToggle={() => props.toggleShelf("snoozed")}
      />
      <ShelfGroup
        title={t("section.settled")}
        rows={settled}
        limit={shelves.settledLimit}
        open={shelves.open.settled}
        attention={0}
        t={t}
        render={line}
        onToggle={() => props.toggleShelf("settled")}
        footer={
          settled.length > shelves.settledLimit ? (
            <button
              type="button"
              className="dsh-inbox-text-button dsh-inbox-more"
              onClick={props.showMoreSettled}
            >
              {t("showMore")}
            </button>
          ) : null
        }
      />
    </>
  )
}
