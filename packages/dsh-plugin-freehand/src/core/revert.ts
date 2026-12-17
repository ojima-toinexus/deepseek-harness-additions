const ERROR_MAX_CHARS = 1500

export interface RevertReport {
  readonly undone: number
  readonly notUndone: readonly string[]
  readonly error: string
}

export function revertNote(report: RevertReport): string {
  const stuck = report.notUndone
  if (stuck.length === 0 && report.undone > 0) {
    return `[harness] the API rejected your edited transcript (HTTP 400); the last accepted transcript was restored. Error: ${errorText(report.error)}`
  }
  const undone =
    report.undone === 0
      ? "nothing could be undone"
      : `${report.undone} content ${report.undone === 1 ? "change was" : "changes were"} undone`
  const rest = stuckText(report, stuck)
  return `[harness] the API rejected your edited transcript (HTTP 400); ${undone}${rest}. Only a fork from a message before the edit restores the session. Error: ${errorText(report.error)}`
}

export function revertFailureNote(reason: string, error: string): string {
  return `[harness] the API rejected your edited transcript (HTTP 400), and the edit could not be undone (${reason}); only a fork from a message before the edit restores the session. Error: ${errorText(error)}`
}

export function keptEdits(count: number): string {
  return count === 1
    ? "an earlier edit of this turn was kept"
    : `${count} earlier edits of this turn were kept`
}

function stuckText(report: RevertReport, stuck: readonly string[]): string {
  if (stuck.length === 0) return ""
  const listed = stuck.join("; ")
  return report.undone === 0 ? `: ${listed}` : `, but these edits cannot be undone: ${listed}`
}

function errorText(error: string): string {
  return error.slice(0, ERROR_MAX_CHARS)
}
