import type {
  CleanupOutputFile,
  CleanupPlan,
  CleanupSession,
  CleanupStateFile,
} from "../core/cleanup"
import { cleanupPlan } from "../core/cleanup"
import { isSessionName } from "../core/files"
import type { OwnFiles } from "./own-files"

export interface CleanupLimits {
  readonly outputMaxAgeDays: number
  readonly maxOutputBytes: number
}

export interface CleanupDeps {
  readonly files: Pick<OwnFiles, "list" | "remove">
  now(): number
  storedSessionIds(): Promise<ReadonlySet<string>>
  liveSessionIds(): ReadonlySet<string>
}

const STATE_SUFFIX = ".state.json"

export async function sweepFreehandHome(
  deps: CleanupDeps,
  root: string,
  limits: CleanupLimits,
): Promise<CleanupPlan> {
  const stored = await deps.storedSessionIds()
  const live = deps.liveSessionIds()
  const sessions: CleanupSession[] = []
  const stateFiles: CleanupStateFile[] = []
  for (const entry of await deps.files.list(root)) {
    if (entry.kind === "directory" && isSessionName(entry.name)) {
      sessions.push(await readSession(deps.files, entry.path, entry.name))
      continue
    }
    if (entry.kind !== "file") continue
    const id = stateIdOf(entry.name)
    if (id !== null) stateFiles.push({ id, path: entry.path, size: entry.size })
  }
  const plan = cleanupPlan({
    sessions,
    stateFiles,
    stored,
    live,
    now: deps.now(),
    outputMaxAgeDays: limits.outputMaxAgeDays,
    maxOutputBytes: limits.maxOutputBytes,
  })
  for (const path of plan.removeDirectories) await deps.files.remove(path)
  for (const path of plan.removeStateFiles) await deps.files.remove(path)
  for (const path of plan.removeOutputFiles) await deps.files.remove(path)
  return plan
}

async function readSession(
  files: Pick<OwnFiles, "list">,
  directory: string,
  id: string,
): Promise<CleanupSession> {
  let bytes = 0
  const outputFiles: CleanupOutputFile[] = []
  for (const entry of await files.list(directory)) {
    if (entry.kind === "file") {
      bytes += entry.size
      continue
    }
    if (entry.kind !== "directory" || entry.name !== "output") continue
    for (const file of await files.list(entry.path)) {
      if (file.kind !== "file") continue
      bytes += file.size
      outputFiles.push({ path: file.path, size: file.size, modified: file.modified })
    }
  }
  return { id, directory, bytes, outputFiles }
}

function stateIdOf(name: string): string | null {
  if (!name.endsWith(STATE_SUFFIX)) return null
  const id = name.slice(0, -STATE_SUFFIX.length)
  return isSessionName(id) ? id : null
}
