import { applyMarkAction, isEmptyMark } from "../domain/marks"
import {
  EMPTY_MARK,
  failure,
  type InboxCapabilities,
  type InboxMark,
  type InboxOutcome,
  type InboxSnapshot,
  type MarkAction,
  type SessionId,
} from "../shared/model"
import { markSchema } from "../shared/schema"
import type { InboxService, InboxServiceDeps, SnapshotListener } from "./contract"
import { KeyedQueue } from "./queue"

export function createInboxService(deps: InboxServiceDeps): InboxService {
  const { marks, clock, settings } = deps
  const listeners = new Set<SnapshotListener>()
  const queue = new KeyedQueue()
  let capabilities: InboxCapabilities = deps.capabilities

  const snapshot = (): InboxSnapshot => ({
    marks: Object.fromEntries(marks.entries()),
    settings,
    capabilities,
  })

  const publish = (): void => {
    const next = snapshot()
    for (const listener of listeners) listener(next)
  }

  const store = async (sessionId: SessionId, mark: InboxMark): Promise<void> => {
    if (isEmptyMark(mark)) {
      await marks.delete(sessionId)
    } else {
      await marks.put(sessionId, mark)
    }
    publish()
  }

  const change = async (
    sessionId: SessionId,
    action: MarkAction,
  ): Promise<InboxOutcome<InboxMark>> => {
    if (action.kind === "restore" && !markSchema.safeParse(action.mark).success) {
      return failure("invalid-mark", "The mark to restore is not valid.")
    }
    const current = marks.get(sessionId) ?? EMPTY_MARK
    const result = applyMarkAction(current, action, clock.now())
    if (result.status === "error") return result
    await store(sessionId, result.value)
    return result
  }

  return {
    snapshot,
    watch(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    apply(sessionId, action) {
      if (sessionId.length === 0) {
        return Promise.resolve(failure("invalid-session", "A session id is required."))
      }
      return queue.run(sessionId, () => change(sessionId, action))
    },
    setCapabilities(next) {
      if (next.contentSearch === capabilities.contentSearch) return
      capabilities = next
      publish()
    },
  }
}
