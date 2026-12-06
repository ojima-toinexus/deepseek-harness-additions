import type { Context, Volatile } from "@deepseek-ai/cordis"
import z from "@deepseek-ai/schemastery"

import { installCliff } from "./cliff-host"

/** One provider/model pair. Ids may contain `/`, so the pair is never joined. */
const ModelRef = z.object({
  provider: z.string(),
  model: z.string(),
})

/** The picker edits both fields through the live profile settings. */
export const Config = z.object({
  cliffAutoCompaction: z
    .boolean()
    .default(false)
    .description("Use Cliff Auto Compaction for all sessions.")
    .volatile(),
  favorites: z
    .array(ModelRef)
    .default([])
    .description("Favorite models, shown first in the composer model picker.")
    .volatile(),
})

interface SettingsLike {
  configure(presentation: { auto?: boolean }, owner?: unknown): () => void
}

/** Install the session hooks and keep the settings controls in the picker. */
export function apply(
  ctx: Context,
  config: { readonly cliffAutoCompaction: Volatile<boolean> },
): void {
  ctx.inject(["tokenMeter"], (scope) => installCliff(scope, () => config.cliffAutoCompaction.get()))
  ctx.inject(["settings"], (child) => {
    const settings = (child as Context & { settings: SettingsLike }).settings
    child.effect(
      () => settings.configure({ auto: false }, ctx.fiber),
      "model-picker: settings page policy",
    )
  })
}
