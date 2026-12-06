import type { InboxSnapshot } from "../shared/model"
import type { InboxRemoteApi } from "../shared/remote"
import { createAsyncQueue } from "./async-queue"
import type { InboxService } from "./contract"

async function* watchSnapshots(
  service: InboxService,
  signal?: AbortSignal,
): AsyncIterable<InboxSnapshot> {
  const queue = createAsyncQueue<InboxSnapshot>()
  const unsubscribe = service.watch((snapshot) => {
    queue.push(snapshot)
  })
  try {
    yield service.snapshot()
    for (;;) {
      if (signal?.aborted === true) return
      const next = await queue.take(signal)
      if (next === undefined) return
      yield next
    }
  } finally {
    unsubscribe()
    queue.close()
  }
}

export function createInboxApi(service: InboxService): InboxRemoteApi {
  return {
    snapshot: async () => service.snapshot(),
    watch: (signal) => watchSnapshots(service, signal),
    settle: (sessionId) => service.apply(sessionId, { kind: "settle" }),
    unsettle: (sessionId) => service.apply(sessionId, { kind: "unsettle" }),
    snooze: (sessionId, until) => service.apply(sessionId, { kind: "snooze", until }),
    wake: (sessionId) => service.apply(sessionId, { kind: "wake" }),
    restore: (sessionId, mark) => service.apply(sessionId, { kind: "restore", mark }),
  }
}
