import type { ImageBlock } from "@deepseek-ai/dsh-llm"
import { planEdit } from "../core/planner"
import { imagePaths, resolvePlan } from "../core/resolve"
import { completeNodes, splitSurface, visibleCount } from "../core/sync"
import {
  editLoadedNote,
  editRejectedNote,
  parseTranscript,
  renderTranscript,
} from "../core/transcript"
import type { ResolvedEdit, SurfaceNode, WrittenState } from "../core/types"
import type { ImageImport, ImageSupport } from "./images"
import type { OwnFileRead } from "./own-files"
import type { WrittenStateLoad } from "./written-state"

export interface TranscriptPorts {
  read(): Promise<OwnFileRead>
  write(text: string): Promise<void>
  hash(text: string): string
  loadState(): Promise<WrittenStateLoad>
  saveState(state: WrittenState): Promise<void>
  importImage(path: string): Promise<ImageImport>
  imageSupport(): Promise<ImageSupport>
  nodes(): SurfaceNode[]
  apply(edit: ResolvedEdit): void
}

export type SyncMode = "adopt-edits" | "keep-edits"

type ChangedFile = Exclude<OwnFileRead, { kind: "missing" }>

type LoadedEdit = { ok: true; edit: ResolvedEdit; tail: number } | { ok: false; reason: string }

export async function syncTranscript(
  ports: TranscriptPorts,
  mode: SyncMode,
  runningCallId: string | null,
): Promise<string[]> {
  const loaded = await ports.loadState()
  if (loaded.kind === "refused") throw new Error(`freehand: ${loaded.reason}`)
  const state = loaded.kind === "ok" ? loaded.state : null
  const file = await ports.read()
  const notes: string[] = []
  if (loaded.kind === "invalid") {
    notes.push(
      `[harness] the transcript state could not be read (${loaded.reason}); transcript.json was written again.`,
    )
  }
  const changed = state === null ? null : changedFile(ports, state, file)
  if (state !== null && changed !== null) {
    if (mode === "keep-edits") return notes
    notes.push(await adoptEdit(ports, state, changed))
  }
  const completion = completeNodes(ports.nodes(), runningCallId)
  const text = renderTranscript(completion.nodes)
  await ports.write(text)
  await ports.saveState({
    sha256: ports.hash(text),
    seqs: completion.nodes.map((node) => node.seq),
  })
  return notes
}

function changedFile(
  ports: TranscriptPorts,
  state: WrittenState,
  file: OwnFileRead,
): ChangedFile | null {
  switch (file.kind) {
    case "missing":
      return null
    case "refused":
      return file
    case "text":
      return ports.hash(file.text) === state.sha256 ? null : file
  }
}

async function adoptEdit(
  ports: TranscriptPorts,
  state: WrittenState,
  file: ChangedFile,
): Promise<string> {
  if (file.kind === "refused") return editRejectedNote(`${file.reason}; it was not read`)
  const loaded = await loadEdit(ports, state, file.text)
  if (!loaded.ok) return editRejectedNote(loaded.reason)
  try {
    ports.apply(loaded.edit)
  } catch (error) {
    return editRejectedNote(`the session refused the edit: ${(error as Error).message}`)
  }
  return editLoadedNote(loaded.edit.counts, loaded.tail)
}

async function loadEdit(
  ports: TranscriptPorts,
  state: WrittenState,
  text: string,
): Promise<LoadedEdit> {
  const parsed = parseTranscript(text)
  if (!parsed.ok) return parsed
  const split = splitSurface(ports.nodes(), state.seqs)
  if (!split.ok) return split
  const planned = planEdit(split.written, parsed.items)
  if (!planned.ok) return planned
  const images = new Map<string, ImageBlock>()
  const paths = imagePaths(planned.plan)
  if (paths.length > 0) {
    const support = await ports.imageSupport()
    if (!support.ok) return support
  }
  for (const path of paths) {
    const imported = await ports.importImage(path)
    if (!imported.ok) return imported
    images.set(path, imported.image)
  }
  return { ok: true, edit: resolvePlan(planned.plan, images), tail: visibleCount(split.tail) }
}
