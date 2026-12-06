import { EMPTY_MARK, type InboxMark, type InboxOutcome, type SessionId } from "../shared/model"
import type { InboxBridge } from "./bridge"
import type { ContextMenus, Translate } from "./types"

export interface InboxActions {
  settle(sessionId: SessionId, title: string): Promise<void>
  unsettle(sessionId: SessionId): Promise<void>
  snooze(sessionId: SessionId, until: number, timeLabel: string): Promise<void>
  wake(sessionId: SessionId): Promise<void>
}

export interface ActionDeps {
  readonly bridge: Pick<
    InboxBridge,
    "state" | "settle" | "unsettle" | "snooze" | "wake" | "restore"
  >
  readonly notify: ContextMenus["notify"]
  readonly t: Translate
}

export function createInboxActions(deps: ActionDeps): InboxActions {
  const { bridge, notify, t } = deps

  const previousMark = (sessionId: SessionId): InboxMark =>
    bridge.state.getSnapshot().snapshot?.marks[sessionId] ?? EMPTY_MARK

  const reportFailure = (result: InboxOutcome<InboxMark>): boolean => {
    if (result.status === "ok") return false
    notify(t("notice.failed", { message: result.error.message }), false)
    return true
  }

  const withUndo = async (
    sessionId: SessionId,
    change: () => Promise<InboxOutcome<InboxMark>>,
    message: string,
  ): Promise<void> => {
    const previous = previousMark(sessionId)
    if (reportFailure(await change())) return
    notify(message, true, {
      label: t("notice.undo"),
      failureLabel: t("notice.undoFailed"),
      run: async () => {
        const restored = await bridge.restore(sessionId, previous)
        if (restored.status === "error") throw new Error(restored.error.message)
      },
    })
  }

  return {
    settle: (sessionId, title) =>
      withUndo(sessionId, () => bridge.settle(sessionId), t("notice.settled", { title })),
    snooze: (sessionId, until, timeLabel) =>
      withUndo(
        sessionId,
        () => bridge.snooze(sessionId, until),
        t("notice.snoozed", { time: timeLabel }),
      ),
    async unsettle(sessionId) {
      reportFailure(await bridge.unsettle(sessionId))
    },
    async wake(sessionId) {
      reportFailure(await bridge.wake(sessionId))
    },
  }
}
