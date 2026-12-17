import type { Context } from "@deepseek-ai/cordis"
import type {} from "@deepseek-ai/dsh-agent-preset-registry"
import { dshHomePath } from "@deepseek-ai/dsh-home-paths"
import { startCleanup } from "./cleanup"
import { Config, type FreehandConfig } from "./config"
import { type ContextHostServices, wireContextView } from "./host/context-host"
import { FreehandContextRemote } from "./host/context-remote"
import { creatorPresetDefinition, presetDefinition } from "./preset"

export const name = "freehand"

export const inject = ["agentPresets"]

export { Config }

const CONTEXT_VIEW_SERVICES = ["sessionProjections", "sessionQuery", "tokenMeter"]

export function apply(ctx: Context, config: FreehandConfig): void {
  const options = { profileContext: ctx.get("profileContext") !== undefined }
  ctx.effect(() => ctx.agentPresets.register(presetDefinition(config, options)), "freehand.preset")
  ctx.effect(
    () => ctx.agentPresets.register(creatorPresetDefinition(config, options)),
    "freehand.creator-preset",
  )
  if (config.cleanup.enabled) startCleanup(ctx, config.cleanup, dshHomePath("freehand"))
  ctx.inject(CONTEXT_VIEW_SERVICES, async (scope) => {
    await wireContextView(
      scope as unknown as ContextHostServices,
      dshHomePath("freehand"),
      (api) => new FreehandContextRemote(scope, api),
    )
  })
}
