import { describe, expect, it, vi } from "vitest"
import { createInboxActions } from "../src/client/actions"
import type { InboxState } from "../src/client/bridge"
import { createStore } from "../src/client/state/store"
import type { ContextMenus } from "../src/client/types"
import type { InboxMark, InboxOutcome } from "../src/shared/model"

const OLD: InboxMark = { settledAt: null, returnedAt: 5, snoozedAt: null, snoozedUntil: null }
const NEW: InboxMark = { settledAt: 9, returnedAt: 5, snoozedAt: null, snoozedUntil: null }

function harness(result: InboxOutcome<InboxMark> = { status: "ok", value: NEW }) {
  const state = createStore<InboxState>({
    snapshot: {
      marks: { a: OLD },
      settings: { autoSettleDays: 7 },
      capabilities: { contentSearch: true },
    },
    error: null,
  })
  const bridge = {
    state,
    settle: vi.fn(async () => result),
    unsettle: vi.fn(async () => result),
    snooze: vi.fn(async () => result),
    wake: vi.fn(async () => result),
    restore: vi.fn(async (): Promise<InboxOutcome<InboxMark>> => ({ status: "ok", value: OLD })),
  }
  const notify = vi.fn<ContextMenus["notify"]>()
  const t = (key: string, params: Record<string, string | number> = {}) =>
    `${key}${Object.keys(params).length === 0 ? "" : JSON.stringify(params)}`
  return { bridge, notify, actions: createInboxActions({ bridge, notify, t }) }
}

describe("inbox actions", () => {
  it("settles and offers to undo with the earlier mark", async () => {
    const h = harness()
    await h.actions.settle("a", "Fix it")
    expect(h.bridge.settle).toHaveBeenCalledWith("a")
    const [text, success, action] = h.notify.mock.calls[0] ?? []
    expect(text).toBe('notice.settled{"title":"Fix it"}')
    expect(success).toBe(true)
    expect(action?.label).toBe("notice.undo")
    await action?.run()
    expect(h.bridge.restore).toHaveBeenCalledWith("a", OLD)
  })

  it("undoes to an empty mark for a session without one", async () => {
    const h = harness()
    await h.actions.snooze("b", 100, "9:00")
    expect(h.bridge.snooze).toHaveBeenCalledWith("b", 100)
    await h.notify.mock.calls[0]?.[2]?.run()
    expect(h.bridge.restore).toHaveBeenCalledWith("b", {
      settledAt: null,
      returnedAt: null,
      snoozedAt: null,
      snoozedUntil: null,
    })
  })

  it("throws from undo when the restore fails, so the menu reports it", async () => {
    const h = harness()
    h.bridge.restore.mockResolvedValueOnce({
      status: "error",
      error: { code: "transport", message: "x" },
    })
    await h.actions.settle("a", "t")
    await expect(h.notify.mock.calls[0]?.[2]?.run()).rejects.toThrow("x")
  })

  it("reports a failed change without an undo", async () => {
    const h = harness({ status: "error", error: { code: "transport", message: "down" } })
    await h.actions.settle("a", "t")
    expect(h.notify).toHaveBeenCalledWith('notice.failed{"message":"down"}', false)
  })

  it("unsettles and wakes quietly unless they fail", async () => {
    const h = harness()
    await h.actions.unsettle("a")
    await h.actions.wake("a")
    expect(h.bridge.unsettle).toHaveBeenCalledWith("a")
    expect(h.bridge.wake).toHaveBeenCalledWith("a")
    expect(h.notify).not.toHaveBeenCalled()
  })
})
