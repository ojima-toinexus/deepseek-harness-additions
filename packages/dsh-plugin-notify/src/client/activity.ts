import { type ActivityFrame, waitsForSubagents } from "../shared/activity"
import type { NoticeKind, NotifyConfig } from "../shared/types"
import type { Observable } from "./types"

/**
 * What the page knows about running subagents. It waits until the first
 * snapshot arrives, and again after the stream stops until the next one.
 */
export type SubagentActivityState =
  | { readonly status: "waiting" }
  | { readonly status: "ready"; readonly busy: ReadonlySet<string> }

export interface RemoteStreamHandle<T> extends AsyncIterable<T> {
  dispose(): void
}

/** The activity Remote method the browser half calls. */
export interface ActivityRemote {
  watch(): RemoteStreamHandle<ActivityFrame>
}

/** How long to wait before the stream is opened again. */
export interface RetryDelays {
  readonly baseDelayMs: number
  readonly maxDelayMs: number
}

export const ACTIVITY_RETRY: RetryDelays = { baseDelayMs: 1000, maxDelayMs: 30_000 }

export interface ActivityBridgeDeps {
  readonly remote: ActivityRemote
  readonly retry: RetryDelays
  readonly onError?: (error: unknown) => void
}

export interface ActivityBridge {
  readonly state: Observable<SubagentActivityState>
  /** Follow the Host stream. Returns a disposer that closes it. */
  start(): () => void
}

const WAITING: SubagentActivityState = { status: "waiting" }

/**
 * Whether the page holds a notice for the subagents of its Session. While the
 * page still waits for a snapshot it knows nothing about subagents, so it
 * holds nothing.
 */
export function holdsForSubagents(
  config: Pick<NotifyConfig, "skipCompletionWhileSubagentsRun">,
  state: SubagentActivityState,
  sessionId: string,
  kind: NoticeKind,
): boolean {
  switch (state.status) {
    case "waiting":
      return false
    case "ready":
      return waitsForSubagents(config, state.busy, sessionId, kind)
  }
}

/** Follow the Host activity stream and open it again after it stops. */
export function createActivityBridge(deps: ActivityBridgeDeps): ActivityBridge {
  return new SubagentActivityBridge(deps)
}

interface Run {
  stopped: boolean
  handle: RemoteStreamHandle<ActivityFrame> | undefined
  timer: ReturnType<typeof setTimeout> | undefined
  wake: (() => void) | undefined
}

class SubagentActivityBridge implements ActivityBridge {
  readonly #remote: ActivityRemote
  readonly #retry: RetryDelays
  readonly #onError: ((error: unknown) => void) | undefined
  readonly #listeners = new Set<() => void>()
  readonly state: Observable<SubagentActivityState>
  #value: SubagentActivityState = WAITING
  #run: Run | undefined

  constructor(deps: ActivityBridgeDeps) {
    this.#remote = deps.remote
    this.#retry = deps.retry
    this.#onError = deps.onError
    this.state = {
      getSnapshot: () => this.#value,
      subscribe: (listener) => {
        this.#listeners.add(listener)
        return () => {
          this.#listeners.delete(listener)
        }
      },
    }
  }

  start(): () => void {
    const run = this.#run ?? this.#begin()
    return () => this.#stop(run)
  }

  #begin(): Run {
    const run: Run = { stopped: false, handle: undefined, timer: undefined, wake: undefined }
    this.#run = run
    void this.#pump(run)
    return run
  }

  async #pump(run: Run): Promise<void> {
    let delayMs = this.#retry.baseDelayMs
    while (!run.stopped) {
      const delivered = await this.#follow(run)
      if (run.stopped) return
      this.#set(WAITING)
      if (delivered) delayMs = this.#retry.baseDelayMs
      await sleep(run, delayMs)
      if (!delivered) delayMs = Math.min(delayMs * 2, this.#retry.maxDelayMs)
    }
  }

  async #follow(run: Run): Promise<boolean> {
    let delivered = false
    try {
      run.handle = this.#remote.watch()
      for await (const frame of run.handle) {
        if (run.stopped) break
        delivered = true
        this.#set({ status: "ready", busy: new Set(frame.busy) })
      }
    } catch (error) {
      if (!run.stopped) this.#onError?.(error)
    } finally {
      run.handle = undefined
    }
    return delivered
  }

  #stop(run: Run): void {
    if (run.stopped) return
    run.stopped = true
    run.handle?.dispose()
    run.handle = undefined
    if (run.timer !== undefined) clearTimeout(run.timer)
    run.timer = undefined
    run.wake?.()
    run.wake = undefined
    if (this.#run === run) this.#run = undefined
    this.#set(WAITING)
  }

  #set(value: SubagentActivityState): void {
    if (this.#value === value) return
    this.#value = value
    for (const listener of [...this.#listeners]) listener()
  }
}

function sleep(run: Run, ms: number): Promise<void> {
  return new Promise((resolve) => {
    run.wake = resolve
    run.timer = setTimeout(() => {
      run.timer = undefined
      run.wake = undefined
      resolve()
    }, ms)
  })
}
