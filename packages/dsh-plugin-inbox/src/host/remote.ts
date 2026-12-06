import type { Context } from "@deepseek-ai/cordis"
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol"
import type { InboxMark, InboxOutcome, InboxSnapshot, SessionId } from "../shared/model"
import { INBOX_SERVICE, type InboxRemoteApi } from "../shared/remote"

const API = Symbol("inboxRemoteApi")

export class InboxRemoteService extends TypertRemoteService implements InboxRemoteApi {
  [API]: InboxRemoteApi

  constructor(ctx: Context, api: InboxRemoteApi) {
    super(ctx, INBOX_SERVICE)
    this[API] = api
  }

  @Remote
  async snapshot(): Promise<InboxSnapshot> {
    return await this[API].snapshot()
  }

  @Remote({ mode: "stream" })
  async *watch(signal?: AbortSignal): AsyncIterable<InboxSnapshot> {
    yield* this[API].watch(signal)
  }

  @Remote
  async settle(sessionId: SessionId): Promise<InboxOutcome<InboxMark>> {
    return await this[API].settle(sessionId)
  }

  @Remote
  async unsettle(sessionId: SessionId): Promise<InboxOutcome<InboxMark>> {
    return await this[API].unsettle(sessionId)
  }

  @Remote
  async snooze(sessionId: SessionId, until: number): Promise<InboxOutcome<InboxMark>> {
    return await this[API].snooze(sessionId, until)
  }

  @Remote
  async wake(sessionId: SessionId): Promise<InboxOutcome<InboxMark>> {
    return await this[API].wake(sessionId)
  }

  @Remote
  async restore(sessionId: SessionId, mark: InboxMark): Promise<InboxOutcome<InboxMark>> {
    return await this[API].restore(sessionId, mark)
  }
}
