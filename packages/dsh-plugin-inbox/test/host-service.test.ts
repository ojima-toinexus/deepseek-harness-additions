import { describe, expect, it } from "vitest"
import type { MarkTable } from "../src/host/contract"
import { createInboxService } from "../src/host/service"
import type { InboxMark, InboxSnapshot } from "../src/shared/model"

function memoryTable(): MarkTable & { readonly rows: Map<string, InboxMark> } {
  const rows = new Map<string, InboxMark>()
  return {
    rows,
    get: (key) => rows.get(key),
    entries: () => rows.entries(),
    put: async (key, mark) => {
      rows.set(key, mark)
    },
    delete: async (key) => rows.delete(key),
  }
}

function setup(now = 1000) {
  const table = memoryTable()
  let time = now
  const service = createInboxService({
    marks: table,
    clock: { now: () => time },
    settings: { autoSettleDays: 7 },
    capabilities: { contentSearch: false },
  })
  return {
    table,
    service,
    advance: (ms: number) => {
      time += ms
    },
  }
}

describe("inbox service", () => {
  it("starts with no marks, the configured settings, and the initial capabilities", () => {
    const { service } = setup()
    expect(service.snapshot()).toEqual({
      marks: {},
      settings: { autoSettleDays: 7 },
      capabilities: { contentSearch: false },
    })
  })

  it("tells watchers when the capabilities change", () => {
    const { service } = setup()
    const seen: InboxSnapshot[] = []
    service.watch((snapshot) => seen.push(snapshot))
    service.setCapabilities({ contentSearch: true })
    service.setCapabilities({ contentSearch: true })
    service.setCapabilities({ contentSearch: false })
    expect(seen.map((snapshot) => snapshot.capabilities)).toEqual([
      { contentSearch: true },
      { contentSearch: false },
    ])
    expect(service.snapshot().capabilities).toEqual({ contentSearch: false })
  })

  it("stores a settle mark stamped with the Host clock", async () => {
    const { service, table } = setup(1000)
    const result = await service.apply("s1", { kind: "settle" })
    const mark = { settledAt: 1000, returnedAt: null, snoozedAt: null, snoozedUntil: null }
    expect(result).toEqual({ status: "ok", value: mark })
    expect(table.rows.get("s1")).toEqual(mark)
    expect(service.snapshot().marks).toEqual({ s1: mark })
  })

  it("removes the record when a mark becomes empty", async () => {
    const { service, table } = setup()
    await service.apply("s1", { kind: "snooze", until: 5000 })
    const empty = { settledAt: null, returnedAt: null, snoozedAt: null, snoozedUntil: null }
    await service.apply("s1", { kind: "restore", mark: empty })
    expect(table.rows.has("s1")).toBe(false)
    expect(service.snapshot().marks).toEqual({})
  })

  it("refuses an empty session id", async () => {
    const { service } = setup()
    const result = await service.apply("", { kind: "settle" })
    expect(result.status).toBe("error")
    if (result.status === "error") expect(result.error.code).toBe("invalid-session")
  })

  it("refuses a wake time in the past and keeps the mark", async () => {
    const { service, table } = setup(1000)
    const result = await service.apply("s1", { kind: "snooze", until: 500 })
    expect(result.status).toBe("error")
    expect(table.rows.has("s1")).toBe(false)
  })

  it("refuses a restored mark that is not valid", async () => {
    const { service } = setup()
    const mark = { settledAt: -1, returnedAt: null, snoozedAt: null, snoozedUntil: null }
    const result = await service.apply("s1", { kind: "restore", mark })
    expect(result.status).toBe("error")
    if (result.status === "error") expect(result.error.code).toBe("invalid-mark")
  })

  it("tells watchers about every change", async () => {
    const { service, advance } = setup(1000)
    const seen: InboxSnapshot[] = []
    const stop = service.watch((snapshot) => seen.push(snapshot))
    await service.apply("s1", { kind: "settle" })
    advance(10)
    await service.apply("s1", { kind: "unsettle" })
    stop()
    await service.apply("s2", { kind: "settle" })
    expect(seen.map((snapshot) => snapshot.marks.s1)).toEqual([
      { settledAt: 1000, returnedAt: null, snoozedAt: null, snoozedUntil: null },
      { settledAt: null, returnedAt: 1010, snoozedAt: null, snoozedUntil: null },
    ])
  })

  it("applies changes to one session in order", async () => {
    const { service } = setup(1000)
    const first = service.apply("s1", { kind: "snooze", until: 9000 })
    const second = service.apply("s1", { kind: "wake" })
    await Promise.all([first, second])
    expect(service.snapshot().marks.s1).toEqual({
      settledAt: null,
      returnedAt: 1000,
      snoozedAt: null,
      snoozedUntil: null,
    })
  })
})
