import type { SessionId } from "../shared/model"
import type { Placement, Section } from "./placement"

export interface ArrangeInput {
  readonly id: SessionId
  readonly placement: Placement
  readonly lastPromptAt: number
  readonly pinIndex: number | null
}

export type ArrangedSections = Readonly<Record<Section, readonly SessionId[]>>

type Key = (row: ArrangeInput) => number

const ASCENDING = 1
const DESCENDING = -1

const ORDER: Readonly<Record<Section, { readonly key: Key; readonly direction: number }>> = {
  pinned: { key: (row) => row.pinIndex ?? Number.MAX_SAFE_INTEGER, direction: ASCENDING },
  active: { key: (row) => row.placement.returnedAt, direction: DESCENDING },
  working: { key: (row) => row.lastPromptAt, direction: DESCENDING },
  snoozed: {
    key: (row) => row.placement.snoozedUntil ?? Number.MAX_SAFE_INTEGER,
    direction: ASCENDING,
  },
  settled: { key: (row) => row.placement.settledAt ?? 0, direction: DESCENDING },
}

function sorted(rows: readonly ArrangeInput[], section: Section): readonly SessionId[] {
  const { key, direction } = ORDER[section]
  return rows
    .filter((row) => row.placement.section === section)
    .sort((left, right) => {
      const difference = (key(left) - key(right)) * direction
      if (difference !== 0) return difference
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0
    })
    .map((row) => row.id)
}

export function arrangeSections(rows: readonly ArrangeInput[]): ArrangedSections {
  return {
    pinned: sorted(rows, "pinned"),
    active: sorted(rows, "active"),
    working: sorted(rows, "working"),
    snoozed: sorted(rows, "snoozed"),
    settled: sorted(rows, "settled"),
  }
}
