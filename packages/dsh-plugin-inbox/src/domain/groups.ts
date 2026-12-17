import type { SessionId } from "../shared/model"
import type { Section } from "./placement"

export interface SessionGroup {
  readonly id: string
  readonly label: string
  readonly sessionIds: readonly SessionId[]
}

export interface GroupedRow {
  readonly id: SessionId
  readonly group: string
  readonly returnedAt: number
}

export function mergeGroups(lists: readonly (readonly SessionGroup[])[]): readonly SessionGroup[] {
  const merged = new Map<string, SessionGroup>()
  for (const list of lists) {
    for (const group of list) {
      if (!merged.has(group.id)) merged.set(group.id, group)
    }
  }
  return [...merged.values()]
}

export function groupMembership(
  groups: readonly SessionGroup[],
): ReadonlyMap<SessionId, SessionGroup> {
  const membership = new Map<SessionId, SessionGroup>()
  for (const group of groups) {
    for (const id of group.sessionIds) {
      if (!membership.has(id)) membership.set(id, group)
    }
  }
  return membership
}

export function joinsGroup(section: Section): boolean {
  return section === "active" || section === "working"
}

function newestFirst(left: GroupedRow, right: GroupedRow): number {
  const difference = right.returnedAt - left.returnedAt
  if (difference !== 0) return difference
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0
}

export function arrangeGroups(
  groups: readonly SessionGroup[],
  rows: readonly GroupedRow[],
): readonly SessionGroup[] {
  return groups
    .map((group) => ({
      id: group.id,
      label: group.label,
      sessionIds: rows
        .filter((row) => row.group === group.id)
        .sort(newestFirst)
        .map((row) => row.id),
    }))
    .filter((group) => group.sessionIds.length > 0)
}

function sameIds(left: readonly SessionId[], right: readonly SessionId[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index])
}

export function sameGroups(left: readonly SessionGroup[], right: readonly SessionGroup[]): boolean {
  return (
    left.length === right.length &&
    left.every((group, index) => {
      const other = right[index]
      return (
        other !== undefined &&
        group.id === other.id &&
        group.label === other.label &&
        sameIds(group.sessionIds, other.sessionIds)
      )
    })
  )
}
