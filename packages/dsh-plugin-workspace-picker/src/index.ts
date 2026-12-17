import type { Context } from "@deepseek-ai/cordis"
import z from "@deepseek-ai/schemastery"

export const Config = z.object({
  favorites: z
    .array(z.string())
    .default([])
    .description("Paths of favorite workspaces, shown first in the new session workspace picker.")
    .volatile(),
})

interface SettingsLike {
  configure(presentation: { auto?: boolean }, owner?: unknown): () => void
}

export function apply(ctx: Context): void {
  ctx.inject(["settings"], (child) => {
    const settings = (child as Context & { settings: SettingsLike }).settings
    child.effect(
      () => settings.configure({ auto: false }, ctx.fiber),
      "workspace-picker: settings page policy",
    )
  })
}
