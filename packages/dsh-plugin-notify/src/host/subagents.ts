import type { BusySessionsSource } from "../shared/activity"
import type { AgentLike, HostEvents, LoggerLike, SessionLike } from "./types"

/** The Host services and events the subagent watch reads. */
export interface SubagentHostContext {
  readonly sessions: { get(id: string): SessionLike | undefined }
  readonly agents: { get(id: string): AgentLike | undefined }
  readonly subagents: { rootOf(caller: AgentLike): AgentLike }
  readonly logger: LoggerLike
  on<K extends keyof HostEvents>(event: K, listener: HostEvents[K]): () => void
}

/**
 * The running subagents and the root Session of each one. It publishes the
 * set of roots that have at least one running subagent, and only when that
 * set changes.
 */
export class SubagentActivity implements BusySessionsSource {
  readonly #roots = new Map<string, string>()
  readonly #listeners = new Set<() => void>()
  #snapshot: ReadonlySet<string> = new Set()

  getSnapshot(): ReadonlySet<string> {
    return this.#snapshot
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  isBusy(rootId: string): boolean {
    return this.#snapshot.has(rootId)
  }

  /** Record that a subagent runs under a root Session. */
  run(childId: string, rootId: string): void {
    this.#roots.set(childId, rootId)
    this.#publish()
  }

  /** Forget a subagent that stopped running or was removed. */
  stop(childId: string): void {
    if (!this.#roots.delete(childId)) return
    this.#publish()
  }

  /** Forget every subagent. */
  clear(): void {
    if (this.#roots.size === 0) return
    this.#roots.clear()
    this.#publish()
  }

  #publish(): void {
    const next = new Set(this.#roots.values())
    if (sameMembers(next, this.#snapshot)) return
    this.#snapshot = next
    for (const listener of [...this.#listeners]) listener()
  }
}

/**
 * Feed the Host status events into the activity. A subagent that starts to
 * run is mapped onto the root of its tree through the subagents service; a
 * subagent that stops or is removed is forgotten. The returned disposer
 * removes the listeners and forgets every subagent.
 */
export function watchSubagents(ctx: SubagentHostContext, activity: SubagentActivity): () => void {
  const disposers = [
    ctx.on("api-session/status", (sessionId, running) => {
      if (!running) {
        activity.stop(sessionId)
        return
      }
      if (ctx.sessions.get(sessionId)?.header.origin !== "subagent") return
      const rootId = rootIdOf(ctx, sessionId)
      if (rootId === undefined) return
      activity.run(sessionId, rootId)
    }),
    ctx.on("api-session/removed", (sessionId) => activity.stop(sessionId)),
  ]
  return () => {
    for (const dispose of disposers) dispose()
    activity.clear()
  }
}

function rootIdOf(ctx: SubagentHostContext, childId: string): string | undefined {
  const agent = ctx.agents.get(childId)
  if (agent === undefined) {
    ctx.logger.warn(
      `notify: the running subagent ${childId} has no live agent, so its root is unknown`,
    )
    return undefined
  }
  try {
    return ctx.subagents.rootOf(agent).id
  } catch (error) {
    ctx.logger.warn(
      `notify: could not find the root of the subagent ${childId}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    )
    return undefined
  }
}

function sameMembers(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  if (left.size !== right.size) return false
  for (const value of left) {
    if (!right.has(value)) return false
  }
  return true
}
