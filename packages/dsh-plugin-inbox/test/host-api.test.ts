import { describe, expect, it } from "vitest"
import { createInboxApi } from "../src/host/api"
import type { InboxService } from "../src/host/contract"
import type { InboxSnapshot, MarkAction } from "../src/shared/model"

function fakeService(initial: InboxSnapshot) {
  const listeners = new Set<(snapshot: InboxSnapshot) => void>()
  const calls: { sessionId: string; action: MarkAction }[] = []
  const service: InboxService = {
    snapshot: () => initial,
    watch: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    apply: async (sessionId, action) => {
      calls.push({ sessionId, action })
      return {
        status: "ok",
        value: { settledAt: 1, returnedAt: null, snoozedAt: null, snoozedUntil: null },
      }
    },
    setCapabilities: () => {},
  }
  return {
    service,
    calls,
    emit: (snapshot: InboxSnapshot) => {
      for (const listener of listeners) listener(snapshot)
    },
    listeners,
  }
}

const SNAPSHOT: InboxSnapshot = {
  marks: {},
  settings: { autoSettleDays: 7 },
  capabilities: { contentSearch: true },
}

describe("inbox api", () => {
  it("maps each verb to one mark action", async () => {
    const fake = fakeService(SNAPSHOT)
    const api = createInboxApi(fake.service)
    const mark = { settledAt: null, returnedAt: 3, snoozedAt: null, snoozedUntil: null }
    await api.settle("a")
    await api.unsettle("a")
    await api.snooze("a", 99)
    await api.wake("a")
    await api.restore("a", mark)
    expect(fake.calls).toEqual([
      { sessionId: "a", action: { kind: "settle" } },
      { sessionId: "a", action: { kind: "unsettle" } },
      { sessionId: "a", action: { kind: "snooze", until: 99 } },
      { sessionId: "a", action: { kind: "wake" } },
      { sessionId: "a", action: { kind: "restore", mark } },
    ])
  })

  it("streams the current snapshot, then every change, until aborted", async () => {
    const fake = fakeService(SNAPSHOT)
    const api = createInboxApi(fake.service)
    const controller = new AbortController()
    const iterator = api.watch(controller.signal)[Symbol.asyncIterator]()
    expect((await iterator.next()).value).toEqual(SNAPSHOT)
    const next = iterator.next()
    const changed: InboxSnapshot = { ...SNAPSHOT, settings: { autoSettleDays: 3 } }
    fake.emit(changed)
    expect((await next).value).toEqual(changed)
    const pending = iterator.next()
    controller.abort()
    expect((await pending).done).toBe(true)
    expect(fake.listeners.size).toBe(0)
  })
})
