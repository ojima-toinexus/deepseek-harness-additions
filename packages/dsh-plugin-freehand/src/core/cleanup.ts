export interface CleanupOutputFile {
  readonly path: string
  readonly size: number
  readonly modified: number
}

export interface CleanupSession {
  readonly id: string
  readonly directory: string
  readonly bytes: number
  readonly outputFiles: readonly CleanupOutputFile[]
}

export interface CleanupStateFile {
  readonly id: string
  readonly path: string
  readonly size: number
}

export interface CleanupInput {
  readonly sessions: readonly CleanupSession[]
  readonly stateFiles: readonly CleanupStateFile[]
  readonly stored: ReadonlySet<string>
  readonly live: ReadonlySet<string>
  readonly now: number
  readonly outputMaxAgeDays: number
  readonly maxOutputBytes: number
}

export interface CleanupPlan {
  readonly removeDirectories: readonly string[]
  readonly removeStateFiles: readonly string[]
  readonly removeOutputFiles: readonly string[]
  readonly freedBytes: number
}

const DAY_MS = 24 * 60 * 60 * 1000

export function cleanupPlan(input: CleanupInput): CleanupPlan {
  const cutoff = input.now - input.outputMaxAgeDays * DAY_MS
  const kept = (id: string) => input.stored.has(id) || input.live.has(id)
  const removeDirectories: string[] = []
  const removeStateFiles: string[] = []
  const removeOutputFiles: string[] = []
  let freedBytes = 0
  for (const session of input.sessions) {
    if (kept(session.id)) continue
    removeDirectories.push(session.directory)
    freedBytes += session.bytes
  }
  for (const stateFile of input.stateFiles) {
    if (kept(stateFile.id)) continue
    removeStateFiles.push(stateFile.path)
    freedBytes += stateFile.size
  }
  const keptOutputs: CleanupOutputFile[] = []
  for (const session of input.sessions) {
    if (!kept(session.id) || input.live.has(session.id)) continue
    for (const file of session.outputFiles) {
      if (file.modified < cutoff) {
        removeOutputFiles.push(file.path)
        freedBytes += file.size
      } else {
        keptOutputs.push(file)
      }
    }
  }
  let total = keptOutputs.reduce((sum, file) => sum + file.size, 0)
  if (total > input.maxOutputBytes) {
    for (const file of [...keptOutputs].sort((left, right) => left.modified - right.modified)) {
      if (total <= input.maxOutputBytes) break
      removeOutputFiles.push(file.path)
      freedBytes += file.size
      total -= file.size
    }
  }
  return { removeDirectories, removeStateFiles, removeOutputFiles, freedBytes }
}

export function hasCleanupWork(plan: CleanupPlan): boolean {
  return (
    plan.removeDirectories.length > 0 ||
    plan.removeStateFiles.length > 0 ||
    plan.removeOutputFiles.length > 0
  )
}

export function cleanupSummary(plan: CleanupPlan): string {
  const parts = [
    counted(plan.removeDirectories.length, "session folder"),
    counted(plan.removeStateFiles.length, "state file"),
    counted(plan.removeOutputFiles.length, "output file"),
  ].filter((part): part is string => part !== null)
  return `${parts.join(", ")} (${formatBytes(plan.freedBytes)})`
}

function counted(value: number, noun: string): string | null {
  if (value === 0) return null
  return `${value} ${noun}${value === 1 ? "" : "s"}`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ["KiB", "MiB", "GiB", "TiB"]
  let value = bytes / 1024
  let index = 0
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024
    index += 1
  }
  return `${value.toFixed(1)} ${units[index]}`
}
