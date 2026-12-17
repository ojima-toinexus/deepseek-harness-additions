import type { NoticeKind, NotifyConfig } from "./types"

/** The Remote service that streams the subagent activity to the page. */
export const ACTIVITY_SERVICE = "notifyActivity"

/** One frame of the activity stream: the top-level Sessions with a running subagent. */
export interface ActivityFrame {
  readonly busy: readonly string[]
}

/** A live set of top-level Session ids that have at least one running subagent. */
export interface BusySessionsSource {
  getSnapshot(): ReadonlySet<string>
  subscribe(listener: () => void): () => void
}

/**
 * Whether a notice waits for the subagents of its Session. Only a finished
 * turn waits, and only while the setting is on and a subagent still runs.
 */
export function waitsForSubagents(
  config: Pick<NotifyConfig, "skipCompletionWhileSubagentsRun">,
  busy: ReadonlySet<string>,
  sessionId: string,
  kind: NoticeKind,
): boolean {
  return kind === "completion" && config.skipCompletionWhileSubagentsRun && busy.has(sessionId)
}
