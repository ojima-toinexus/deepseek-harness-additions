import { join } from "node:path"
import type { Context } from "@deepseek-ai/cordis"
import { dshHomePath, resolveAgentsHome } from "@deepseek-ai/dsh-home-paths"
import {
  type CreatorVariant,
  installationCheckout,
  type ProfileContextPort,
  type WebAppPort,
} from "../agent/harness"
import { nodeHost } from "../agent/host"
import { wireAgentEntry } from "../agent/plugin"
import { AgentConfig, type AgentOptions } from "../config"

export { inject, name } from "../agent/plugin"

export { AgentConfig as Config }

export async function apply(ctx: Context, config: AgentOptions): Promise<void> {
  const userInstructionPaths = [dshHomePath("AGENTS.md"), join(resolveAgentsHome(), "AGENTS.md")]
  await wireAgentEntry(
    ctx,
    config.freehand,
    nodeHost(dshHomePath("freehand"), userInstructionPaths),
    config.creator ? creatorVariant(ctx) : null,
  )
}

function creatorVariant(ctx: Context): CreatorVariant {
  return {
    checkout: installationCheckout(serviceOf<ProfileContextPort>(ctx, "profileContext")),
    webGuiUrl: () => serviceOf<WebAppPort>(ctx, "webApp")?.getAdvertisedUrl() ?? null,
  }
}

function serviceOf<T>(ctx: Context, name: string): T | undefined {
  const store = ctx as unknown as { get(service: string): unknown }
  return store.get(name) as T | undefined
}
