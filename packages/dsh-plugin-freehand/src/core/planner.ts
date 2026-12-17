import type { FileBlock, ImageBlock } from "@deepseek-ai/dsh-llm"
import { writtenItem } from "./transcript"
import type {
  EditedBlock,
  EditedItem,
  EditOperation,
  EditPlan,
  EditPlanResult,
  PlannedBlock,
  SurfaceNode,
  TranscriptItem,
} from "./types"

class EditRejection extends Error {}

interface Entry {
  node: SurfaceNode
  item: TranscriptItem
  index: number
  surfaceIndex: number
}

interface Kept {
  entry: Entry
  edited: EditedItem
}

interface Added {
  item: EditedItem
  position: number
}

interface Gap {
  removed: Entry[]
  added: Added[]
  before: Kept | null
  after: Kept | null
  last: boolean
}

interface Layout {
  kept: Kept[]
  gaps: Gap[]
}

interface UserRange {
  start: number
  end: number
  item: EditedItem
  label: string
}

interface Attachments {
  images: ReadonlyMap<string, ImageBlock>
  files: ReadonlyMap<string, FileBlock>
}

class Problems {
  readonly list: string[] = []

  attempt<T>(work: () => T): T | null {
    try {
      return work()
    } catch (error) {
      if (!(error instanceof EditRejection)) throw error
      this.list.push(error.message)
      return null
    }
  }

  get any(): boolean {
    return this.list.length > 0
  }

  rejection(): EditPlanResult {
    return { ok: false, reason: this.list.join("; ") }
  }
}

export function planEdit(
  nodes: readonly SurfaceNode[],
  edited: readonly EditedItem[],
): EditPlanResult {
  const problems = new Problems()
  const entries = visibleEntries(nodes)
  const layout = matchItems(entries, edited, problems)
  if (problems.any) return problems.rejection()
  const attachments = collectAttachments(nodes)
  for (const gap of layout.gaps) {
    for (const added of gap.added) problems.attempt(() => checkNewItem(added))
  }
  for (const kept of layout.kept) problems.attempt(() => checkKeptItem(kept))
  for (const gap of layout.gaps) {
    for (const entry of gap.removed) problems.attempt(() => checkRemovable(entry))
  }
  const replacements: { order: number; operation: EditOperation }[] = []
  for (const range of userRanges(nodes, layout, problems)) {
    const shadowed = problems.attempt(() => checkRange(nodes, entries, range))
    const content = problems.attempt(() => contentOf(range.item, range.label, attachments))
    if (shadowed === null || content === null) continue
    replacements.push({
      order: range.start,
      operation: {
        kind: "replace-user",
        startSeq: shadowed[0]?.seq as number,
        endSeq: shadowed.at(-1)?.seq as number,
        shadowedSeqs: shadowed.map((node) => node.seq),
        content,
      },
    })
  }
  for (const kept of layout.kept) {
    if (kept.edited.role !== "tool" || sameJson(kept.edited.content, kept.entry.item.content)) {
      continue
    }
    const content = problems.attempt(() => contentOf(kept.edited, labelOf(kept), attachments))
    if (content === null) continue
    replacements.push({
      order: kept.entry.index,
      operation: { kind: "replace-tool-result", seq: kept.entry.node.seq, content },
    })
  }
  const appends: EditOperation[] = []
  for (const added of appendedItems(layout)) {
    const content = problems.attempt(() => contentOf(added.item, labelOf(added), attachments))
    if (content !== null) appends.push({ kind: "append-user", content })
  }
  if (problems.any) return problems.rejection()
  replacements.sort((left, right) => left.order - right.order)
  const plan: EditPlan = {
    operations: [...replacements.map((replacement) => replacement.operation), ...appends],
    counts: { before: entries.length, after: edited.length },
  }
  return { ok: true, plan }
}

function visibleEntries(nodes: readonly SurfaceNode[]): Entry[] {
  const entries: Entry[] = []
  nodes.forEach((node, surfaceIndex) => {
    const item = writtenItem(node)
    if (item !== null) entries.push({ node, item, index: entries.length, surfaceIndex })
  })
  return entries
}

function matchItems(
  entries: readonly Entry[],
  edited: readonly EditedItem[],
  problems: Problems,
): Layout {
  const byId = new Map(entries.map((entry) => [entry.item.id, entry]))
  const seen = new Set<number>()
  const kept: Kept[] = []
  const gaps: Gap[] = []
  let added: Added[] = []
  let next = 0
  edited.forEach((item, offset) => {
    if (item.id === null) {
      added.push({ item, position: offset + 1 })
      return
    }
    const entry = byId.get(item.id)
    if (entry === undefined) {
      problems.list.push(`item ${item.id} is not in the transcript; a new item has no id`)
      return
    }
    if (seen.has(item.id)) {
      problems.list.push(`item ${item.id} appears more than once`)
      return
    }
    seen.add(item.id)
    if (entry.index < next) {
      problems.list.push(`item ${item.id} is out of order; keep the items in their original order`)
      return
    }
    if (entry.item.role !== item.role) {
      problems.list.push(`item ${item.id} must keep its role ${entry.item.role}`)
      return
    }
    const current: Kept = { entry, edited: item }
    gaps.push({
      removed: entries.slice(next, entry.index),
      added,
      before: kept.at(-1) ?? null,
      after: current,
      last: false,
    })
    kept.push(current)
    added = []
    next = entry.index + 1
  })
  gaps.push({
    removed: entries.slice(next),
    added,
    before: kept.at(-1) ?? null,
    after: null,
    last: true,
  })
  return { kept, gaps }
}

function checkNewItem(added: Added): void {
  const label = labelOf(added)
  if (added.item.role !== "user") throw new EditRejection(`${label} must have role user`)
  if (added.item.from !== undefined) {
    throw new EditRejection(`${label} must not have a "from" field`)
  }
  if (!added.item.content.every((block) => block.type === "text" || block.type === "image")) {
    throw new EditRejection(`${label} can only hold text and image blocks`)
  }
}

function checkKeptItem(kept: Kept): void {
  const { entry, edited } = kept
  const label = labelOf(kept)
  if (entry.item.role === "user" && edited.role === "user" && edited.from !== entry.item.from) {
    throw new EditRejection(
      entry.item.from === undefined
        ? `${label} must not have a "from" field`
        : `${label} must keep its "from" field "${entry.item.from}"`,
    )
  }
  if (entry.item.role === "assistant" && !sameJson(edited, entry.item)) {
    throw new EditRejection(`${label} is an assistant item; keep it as it is or remove it`)
  }
  if (entry.item.role === "developer" && !sameJson(edited, entry.item)) {
    throw new EditRejection(`${label} is a developer item; keep it as it is`)
  }
  if (entry.item.role === "tool" && edited.role === "tool") {
    if (edited.toolCallId !== entry.item.toolCallId) {
      throw new EditRejection(`${label} must keep its toolCallId ${entry.item.toolCallId}`)
    }
  }
}

function checkRemovable(entry: Entry): void {
  if (entry.item.role === "developer") {
    throw new EditRejection(`item ${entry.item.id} is a developer item; keep it as it is`)
  }
}

function userRanges(
  nodes: readonly SurfaceNode[],
  layout: Layout,
  problems: Problems,
): UserRange[] {
  const absorbed = new Map<Kept, Entry[]>()
  const ranges: UserRange[] = []
  for (const gap of layout.gaps) {
    if (gap.removed.length === 0) {
      const first = gap.added[0]
      if (first !== undefined && !gap.last) {
        problems.list.push(
          `${labelOf(first)} is between kept items; a new item can only take the place of removed items or go at the end`,
        )
      }
      continue
    }
    if (gap.added.length > 1) {
      const positions = joinWords(gap.added.map((added) => String(added.position)))
      problems.list.push(
        `the new items at positions ${positions} take the place of ${runLabel(gap.removed)}; use one new item there`,
      )
      continue
    }
    const replacement = gap.added[0]
    if (replacement !== undefined) {
      ranges.push({
        start: gap.removed[0]?.index as number,
        end: gap.removed.at(-1)?.index as number,
        item: replacement.item,
        label: labelOf(replacement),
      })
      continue
    }
    const anchor = [gap.before, gap.after].find((kept) => kept?.entry.item.role === "user")
    if (anchor === undefined || anchor === null) {
      problems.list.push(unplacedRun(gap.removed))
      for (const problem of pairProblems(
        nodes,
        gap.removed.map((entry) => entry.node.seq),
      )) {
        problems.list.push(problem)
      }
      continue
    }
    absorbed.set(anchor, [...(absorbed.get(anchor) ?? []), ...gap.removed])
  }
  for (const kept of layout.kept) {
    if (kept.entry.item.role !== "user") continue
    const extra = absorbed.get(kept)
    if (extra === undefined && sameJson(kept.edited.content, kept.entry.item.content)) continue
    const indexes = [kept.entry.index, ...(extra ?? []).map((entry) => entry.index)]
    ranges.push({
      start: Math.min(...indexes),
      end: Math.max(...indexes),
      item: kept.edited,
      label: labelOf(kept),
    })
  }
  return ranges.sort((left, right) => left.start - right.start)
}

function appendedItems(layout: Layout): Added[] {
  const tail = layout.gaps.at(-1)
  return tail === undefined || tail.removed.length > 0 ? [] : tail.added
}

function checkRange(
  nodes: readonly SurfaceNode[],
  entries: readonly Entry[],
  range: UserRange,
): SurfaceNode[] {
  const first = entries[range.start] as Entry
  const last = entries[range.end] as Entry
  const shadowed = nodes.slice(first.surfaceIndex, last.surfaceIndex + 1)
  const problems = pairProblems(
    nodes,
    shadowed.map((node) => node.seq),
  )
  const [problem] = problems
  if (problem !== undefined) throw new EditRejection(problem)
  return shadowed
}

function pairProblems(nodes: readonly SurfaceNode[], seqs: readonly number[]): string[] {
  const inside = new Set(seqs)
  const problems: string[] = []
  for (const node of nodes) {
    if (!inside.has(node.seq)) continue
    if (node.kind === "assistant") {
      for (const block of node.message.content) {
        if (block.type !== "tool-call") continue
        const id = String(block.id)
        const result = resultSeq(nodes, id)
        if (result === null) {
          problems.push(
            `item ${node.seq} holds the tool call ${id}, which has no result in the file; keep it`,
          )
        } else if (!inside.has(result)) {
          problems.push(callWithoutResult(id, node.seq, result))
        }
      }
    }
    if (node.kind === "tool") {
      const call = callSeq(nodes, String(node.message.toolCallId))
      if (!inside.has(call))
        problems.push(resultWithoutCall(String(node.message.toolCallId), call, node.seq))
    }
  }
  return problems
}

function resultSeq(nodes: readonly SurfaceNode[], id: string): number | null {
  const node = nodes.find((candidate) => {
    return candidate.kind === "tool" && String(candidate.message.toolCallId) === id
  })
  return node === undefined ? null : node.seq
}

function callSeq(nodes: readonly SurfaceNode[], id: string): number {
  const node = nodes.find((candidate) => {
    return (
      candidate.kind === "assistant" &&
      candidate.message.content.some(
        (block) => block.type === "tool-call" && String(block.id) === id,
      )
    )
  })
  if (node === undefined)
    throw new Error(`the surface holds a result of tool call ${id} without its call`)
  return node.seq
}

function callWithoutResult(id: string, call: number, result: number): string {
  return `item ${call} holds the tool call ${id}, and its result item ${result} stays in your list: remove item ${result} too, or keep item ${call}`
}

function resultWithoutCall(id: string, call: number, result: number): string {
  return `item ${result} is the result of the tool call ${id} in item ${call}, which stays in your list: remove item ${call} too, or keep item ${result}`
}

function collectAttachments(nodes: readonly SurfaceNode[]): Attachments {
  const images = new Map<string, ImageBlock>()
  const files = new Map<string, FileBlock>()
  for (const node of nodes) {
    for (const block of node.message.content) {
      if (block.type === "image" && !images.has(String(block.attachment.attachmentId))) {
        images.set(String(block.attachment.attachmentId), block)
      }
      if (block.type === "file" && !files.has(String(block.attachment.attachmentId))) {
        files.set(String(block.attachment.attachmentId), block)
      }
    }
  }
  return { images, files }
}

function contentOf(item: EditedItem, label: string, attachments: Attachments): PlannedBlock[] {
  if (item.content.length === 0) throw new EditRejection(`${label} must not be empty`)
  return item.content.map((block) => {
    if (block.type === "image" && "path" in block) return imageFromPath(block.path, label)
    return knownBlock(block, label, attachments)
  })
}

function knownBlock(block: EditedBlock, label: string, attachments: Attachments): PlannedBlock {
  switch (block.type) {
    case "text":
      return { type: "text", text: block.text }
    case "image": {
      const ref = "ref" in block ? block.ref : ""
      const image = attachments.images.get(ref)
      if (image === undefined) {
        throw new EditRejection(
          `${label}: image ref "${ref}" is not known; give a new image by its "path"`,
        )
      }
      return image
    }
    case "file": {
      const known = attachments.files.get(block.ref)
      if (known === undefined)
        throw new EditRejection(`${label}: file ref "${block.ref}" is not known`)
      return known
    }
    default:
      throw new EditRejection(`${label} can only hold text, image and file blocks`)
  }
}

function imageFromPath(path: string, label: string): PlannedBlock {
  if (!path.startsWith("/")) {
    throw new EditRejection(`${label}: image path "${path}" must be absolute`)
  }
  return { type: "image-from-path", path }
}

function labelOf(subject: Added | Kept): string {
  return "position" in subject
    ? `the new item at position ${subject.position}`
    : `item ${subject.entry.item.id}`
}

function runLabel(run: readonly Entry[]): string {
  const first = run[0]?.item.id
  const last = run.at(-1)?.item.id
  return first === last ? `item ${first}` : `items ${first}-${last}`
}

function unplacedRun(run: readonly Entry[]): string {
  const label = runLabel(run)
  return run.length === 1
    ? `the removed ${label} needs a kept user item next to it or one new user item in its place`
    : `the removed ${label} need a kept user item next to them or one new user item in their place`
}

function joinWords(words: readonly string[]): string {
  return words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`
}

function sameJson(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) => sameJson(value, right[index]))
    )
  }
  if (typeof left !== "object" || typeof right !== "object" || left === null || right === null) {
    return false
  }
  const leftRecord = left as Record<string, unknown>
  const rightRecord = right as Record<string, unknown>
  const keys = Object.keys(leftRecord)
  return (
    keys.length === Object.keys(rightRecord).length &&
    keys.every(
      (key) => Object.hasOwn(rightRecord, key) && sameJson(leftRecord[key], rightRecord[key]),
    )
  )
}
