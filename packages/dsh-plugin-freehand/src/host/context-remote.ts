import type { Context } from "@deepseek-ai/cordis"
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol"
import { CONTEXT_SERVICE, type ContextView } from "../core/context-view"
import type { ContextViewApi } from "./context-host"

const API = Symbol("freehandContextApi")

export class FreehandContextRemote extends TypertRemoteService implements ContextViewApi {
  [API]: ContextViewApi

  constructor(ctx: Context, api: ContextViewApi) {
    super(ctx, CONTEXT_SERVICE)
    this[API] = api
  }

  @Remote
  async view(sessionId: string): Promise<ContextView> {
    return await this[API].view(sessionId)
  }
}
