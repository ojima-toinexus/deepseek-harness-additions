import type { InboxMark, InboxOutcome, InboxSnapshot, SessionId } from "./model"

export const INBOX_SERVICE = "inbox"

export const INBOX_PACKAGE = "@loutres/dsh-plugin-inbox"

export interface InboxRemoteApi {
  snapshot(): Promise<InboxSnapshot>
  watch(signal?: AbortSignal): AsyncIterable<InboxSnapshot>
  settle(sessionId: SessionId): Promise<InboxOutcome<InboxMark>>
  unsettle(sessionId: SessionId): Promise<InboxOutcome<InboxMark>>
  snooze(sessionId: SessionId, until: number): Promise<InboxOutcome<InboxMark>>
  wake(sessionId: SessionId): Promise<InboxOutcome<InboxMark>>
  restore(sessionId: SessionId, mark: InboxMark): Promise<InboxOutcome<InboxMark>>
}

export type InboxRemoteMethod = keyof InboxRemoteApi
