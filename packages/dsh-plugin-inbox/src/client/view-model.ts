import {
  arrangeGroups,
  type GroupedRow,
  groupMembership,
  joinsGroup,
  type SessionGroup,
} from "../domain/groups"
import {
  type LiveStatus,
  type PendingKind,
  type Placement,
  placeSession,
  type Section,
} from "../domain/placement"
import { type ArrangeInput, arrangeSections } from "../domain/sections"
import { needsAttention, type RowStatus, rowStatus } from "../domain/status"
import type { InboxSnapshot, SessionId } from "../shared/model"
import type {
  SessionListState,
  SessionStatusSnapshot,
  SessionSummary,
  WorkspaceSnapshot,
} from "./types"

export interface InboxSource {
  readonly list: SessionListState
  readonly statuses: SessionStatusSnapshot
  readonly workspaces: WorkspaceSnapshot
  readonly snapshot: InboxSnapshot
  readonly now: number
  readonly panelActive: boolean
  readonly hidden: ReadonlySet<SessionId>
  readonly groups: readonly SessionGroup[]
}

export interface RowGroup {
  readonly id: string
  readonly label: string
}

export interface InboxRow {
  readonly id: SessionId
  readonly title: string | null
  readonly workspace: string | null
  readonly pinned: boolean
  readonly status: RowStatus
  readonly attention: boolean
  readonly selected: boolean
  readonly group: RowGroup | null
  readonly placement: Placement
}

export interface InboxGroupView {
  readonly id: string
  readonly label: string
  readonly rows: readonly InboxRow[]
  readonly attention: number
}

export interface InboxView {
  readonly sections: Readonly<Record<Section, readonly InboxRow[]>>
  readonly groups: readonly InboxGroupView[]
  readonly count: number
  readonly attention: number
}

export function rowsInOrder(view: InboxView): readonly InboxRow[] {
  const { pinned, active, working, snoozed, settled } = view.sections
  return [
    ...pinned,
    ...active,
    ...working,
    ...view.groups.flatMap((group) => group.rows),
    ...snoozed,
    ...settled,
  ]
}

export function findRow(view: InboxView, id: SessionId): InboxRow | undefined {
  return rowsInOrder(view).find((row) => row.id === id)
}

function pendingKindOf(kind: string | undefined): PendingKind | null {
  switch (kind) {
    case "approval":
    case "plan-review":
    case "question":
      return kind
    default:
      return null
  }
}

function isRunning(
  statuses: SessionStatusSnapshot,
  list: SessionListState,
  id: SessionId,
): boolean {
  return statuses.get(id)?.running ?? list.byId[id]?.running === true
}

function liveStatusOf(source: InboxSource, summary: SessionSummary): LiveStatus {
  const { list, statuses } = source
  const status = statuses.get(summary.id)
  const children = list.projectionsBySession[summary.id]?.values.subagentCatalog ?? []
  return {
    running: isRunning(statuses, list, summary.id),
    runningChildren: children.filter((child) => isRunning(statuses, list, child.id)).length,
    pending: pendingKindOf(status?.pendingInteraction?.kind),
    completionUnread: status?.completionUnread === true,
  }
}

function isListed(
  summary: SessionSummary,
  archived: ReadonlySet<SessionId>,
  hidden: ReadonlySet<SessionId>,
): boolean {
  return (
    !summary.blank &&
    summary.origin !== "subagent" &&
    !archived.has(summary.id) &&
    !hidden.has(summary.id)
  )
}

export function buildInboxView(source: InboxSource): InboxView {
  const { list, workspaces, snapshot, now, panelActive, hidden } = source
  const archived = new Set(workspaces.archivedSessionIds)
  const pinOrder = new Map(workspaces.pinnedSessionIds.map((id, index) => [id, index]))
  const membership = groupMembership(source.groups)
  const workspaceOf = new Map<SessionId, string>()
  for (const workspace of workspaces.items) {
    for (const id of workspace.sessionIds) workspaceOf.set(id, workspace.title)
  }

  const rows = new Map<SessionId, InboxRow>()
  const arrange: ArrangeInput[] = []
  const grouped: GroupedRow[] = []
  for (const id of list.ids) {
    const summary = list.byId[id]
    if (summary === undefined || !isListed(summary, archived, hidden)) continue
    const live = liveStatusOf(source, summary)
    const activity = summary.projectionValues?.inboxActivity ?? null
    const pinIndex = pinOrder.get(id) ?? null
    const placement = placeSession({
      pinned: pinIndex !== null,
      mark: snapshot.marks[id] ?? null,
      lastPromptAt: summary.updatedAt,
      activity,
      live,
      now,
      autoSettleDays: snapshot.settings.autoSettleDays,
    })
    const status = rowStatus(live, activity, placement.woke)
    const member = joinsGroup(placement.section) ? membership.get(id) : undefined
    rows.set(id, {
      id,
      title: summary.title !== undefined && summary.title !== "" ? summary.title : null,
      workspace: workspaceOf.get(id) ?? null,
      pinned: pinIndex !== null,
      status,
      attention: needsAttention(status),
      selected: !panelActive && (summary.retainedBy.mainView ?? 0) > 0,
      group: member === undefined ? null : { id: member.id, label: member.label },
      placement,
    })
    if (member === undefined) {
      arrange.push({ id, placement, lastPromptAt: summary.updatedAt, pinIndex })
    } else {
      grouped.push({ id, group: member.id, returnedAt: placement.returnedAt })
    }
  }

  const ordered = arrangeSections(arrange)
  const pick = (ids: readonly SessionId[]): readonly InboxRow[] =>
    ids.map((id) => rows.get(id)).filter((row): row is InboxRow => row !== undefined)
  return {
    sections: {
      pinned: pick(ordered.pinned),
      active: pick(ordered.active),
      working: pick(ordered.working),
      snoozed: pick(ordered.snoozed),
      settled: pick(ordered.settled),
    },
    groups: arrangeGroups(source.groups, grouped).map((group) => {
      const groupRows = pick(group.sessionIds)
      return {
        id: group.id,
        label: group.label,
        rows: groupRows,
        attention: groupRows.filter((row) => row.attention).length,
      }
    }),
    count: rows.size,
    attention: [...rows.values()].filter((row) => row.attention).length,
  }
}
