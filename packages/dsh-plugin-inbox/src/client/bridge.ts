import type { InboxMark, InboxOutcome, InboxSnapshot, SessionId } from "../shared/model"
import { INBOX_PACKAGE, INBOX_SERVICE } from "../shared/remote"
import { createStore } from "./state/store"
import type { ObservableSnapshot, RemoteResult, RemoteStreamHandle } from "./types"

const BASE_DELAY_MS = 1000
const MAX_DELAY_MS = 30_000

type MarkResult = Promise<RemoteResult<InboxOutcome<InboxMark>>>

export interface InboxRemote {
  watch(): RemoteStreamHandle<InboxSnapshot>
  settle(sessionId: SessionId): MarkResult
  unsettle(sessionId: SessionId): MarkResult
  snooze(sessionId: SessionId, until: number): MarkResult
  wake(sessionId: SessionId): MarkResult
  restore(sessionId: SessionId, mark: InboxMark): MarkResult
}

export interface BridgeContext {
  readonly remote: { $mount(contribution: unknown): Promise<() => Promise<void>> }
  get(name: string): unknown
}

export interface InboxState {
  readonly snapshot: InboxSnapshot | null
  readonly error: string | null
}

export interface InboxBridge {
  readonly state: ObservableSnapshot<InboxState>
  start(): void
  settle(sessionId: SessionId): Promise<InboxOutcome<InboxMark>>
  unsettle(sessionId: SessionId): Promise<InboxOutcome<InboxMark>>
  snooze(sessionId: SessionId, until: number): Promise<InboxOutcome<InboxMark>>
  wake(sessionId: SessionId): Promise<InboxOutcome<InboxMark>>
  restore(sessionId: SessionId, mark: InboxMark): Promise<InboxOutcome<InboxMark>>
  dispose(): void
}

export interface BridgeOptions {
  readonly baseDelayMs?: number
  readonly maxDelayMs?: number
}

const jsonCodec = {
  mode: "strict" as const,
  typeSymbol: `${INBOX_PACKAGE}/json`,
  create: () => ({ parse: (value: unknown) => value }),
}

function parameter(name: string) {
  return { name, wire: name, source: "json" as const, codec: jsonCodec }
}

function descriptor(
  name: string,
  parameters: readonly string[],
  extra: Record<string, unknown> = {},
) {
  return {
    id: `${INBOX_PACKAGE}#${name}`,
    service: INBOX_SERVICE,
    namespace: INBOX_SERVICE,
    method: name,
    invocation: { kind: "direct" as const },
    parameters: parameters.map(parameter),
    result: jsonCodec,
    ...extra,
  }
}

export const INBOX_CONTRIBUTION = {
  package: INBOX_PACKAGE,
  descriptors: [
    descriptor("snapshot", []),
    descriptor("watch", [], { mode: "stream", cancellation: { parameter: "signal" } }),
    descriptor("settle", ["sessionId"]),
    descriptor("unsettle", ["sessionId"]),
    descriptor("snooze", ["sessionId", "until"]),
    descriptor("wake", ["sessionId"]),
    descriptor("restore", ["sessionId", "mark"]),
  ],
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function createInboxBridge(ctx: BridgeContext, options: BridgeOptions = {}): InboxBridge {
  const baseDelayMs = options.baseDelayMs ?? BASE_DELAY_MS
  const maxDelayMs = options.maxDelayMs ?? MAX_DELAY_MS
  const state = createStore<InboxState>({ snapshot: null, error: null })
  let disposed = false
  let started = false
  let handle: RemoteStreamHandle<InboxSnapshot> | undefined
  let mounting: Promise<InboxRemote> | undefined
  let unmount: (() => Promise<void>) | undefined

  const ensureMounted = (): Promise<InboxRemote> => {
    if (mounting !== undefined) return mounting
    const pending = (async () => {
      const dispose = await ctx.remote.$mount(INBOX_CONTRIBUTION)
      if (disposed) {
        await dispose()
        throw new Error("The inbox bridge is disposed")
      }
      unmount = dispose
      const remote = ctx.get(`remote.${INBOX_SERVICE}`)
      if (remote === undefined) throw new Error("The inbox Remote is not mounted")
      return remote as InboxRemote
    })()
    mounting = pending.catch((error: unknown) => {
      mounting = undefined
      throw error
    })
    return mounting
  }

  const call = async (
    run: (remote: InboxRemote) => MarkResult,
  ): Promise<InboxOutcome<InboxMark>> => {
    try {
      const result = await run(await ensureMounted())
      if (!result.ok || result.value === undefined) {
        return {
          status: "error",
          error: { code: "transport", message: result.error?.message ?? "No result" },
        }
      }
      return result.value
    } catch (error) {
      return { status: "error", error: { code: "transport", message: messageOf(error) } }
    }
  }

  const pump = async (): Promise<void> => {
    let backoffMs = baseDelayMs
    while (!disposed) {
      let delivered = false
      try {
        const remote = await ensureMounted()
        if (disposed) return
        handle = remote.watch()
        for await (const snapshot of handle) {
          if (disposed) break
          delivered = true
          backoffMs = baseDelayMs
          state.set({ snapshot, error: null })
        }
      } catch (error) {
        if (disposed) return
        state.set({ snapshot: state.getSnapshot().snapshot, error: messageOf(error) })
      } finally {
        handle = undefined
      }
      if (disposed) return
      await delay(backoffMs)
      if (!delivered) backoffMs = Math.min(backoffMs * 2, maxDelayMs)
    }
  }

  return {
    state,
    start() {
      if (started || disposed) return
      started = true
      void pump()
    },
    settle: (sessionId) => call((remote) => remote.settle(sessionId)),
    unsettle: (sessionId) => call((remote) => remote.unsettle(sessionId)),
    snooze: (sessionId, until) => call((remote) => remote.snooze(sessionId, until)),
    wake: (sessionId) => call((remote) => remote.wake(sessionId)),
    restore: (sessionId, mark) => call((remote) => remote.restore(sessionId, mark)),
    dispose() {
      if (disposed) return
      disposed = true
      handle?.dispose()
      handle = undefined
      const pending = unmount
      unmount = undefined
      void pending?.().catch(() => undefined)
    },
  }
}
