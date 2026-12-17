import { CONFIG_NAMESPACE } from "./config"
import { createDirectoryStore } from "./directory"
import { createFavoritesStore } from "./favorites"
import { createHostStore } from "./host"
import { en, ja } from "./i18n"
import { type PickerFace, WorkspacePicker } from "./Picker"
import { PICKER_CSS } from "./styles"
import type { ClientContext, WorkspacePickerConfig } from "./types"

export const inject = ["slots", "locale", "configForms", "workspaces", "uiWorkspace", "remote"]

const PLUGIN_ID = "@loutres/dsh-plugin-workspace-picker"

export const SEAT = "conversation.hero.workspace"

export const SEAT_PRIORITY = -100

export function apply(ctx: ClientContext): void {
  ctx.effect(
    () => ctx.locale.register(CONFIG_NAMESPACE, { en, ja }),
    "workspace-picker: dictionaries",
  )

  ctx.effect(() => {
    const tag = document.createElement("style")
    tag.dataset.plugin = PLUGIN_ID
    tag.dataset.pluginCss = `${PLUGIN_ID}/picker.css`
    tag.textContent = PICKER_CSS
    document.head.append(tag)
    return () => {
      tag.remove()
    }
  }, "workspace-picker: stylesheet")

  const favorites = createFavoritesStore(
    ctx.configForms.get<WorkspacePickerConfig>(CONFIG_NAMESPACE),
  )
  ctx.effect(() => favorites.connect(), "workspace-picker: favorites")

  const host = createHostStore(() => ctx.remote.$host)
  ctx.effect(() => ctx.on("connection/reset", host.refresh), "workspace-picker: host facts")

  const directory = createDirectoryStore((path, signal) =>
    ctx.uiWorkspace.listDirectory(path, signal),
  )

  const face: PickerFace = {
    favorites,
    directory,
    host,
    createWorkspace: (input) => ctx.workspaces.create(input),
  }

  ctx.effect(
    () =>
      ctx.slots.inject(SEAT, () =>
        ctx.slots.register(
          { name: SEAT, priority: SEAT_PRIORITY, locale: CONFIG_NAMESPACE, inject: () => face },
          WorkspacePicker,
        ),
      ),
    "workspace-picker: hero workspace seat",
  )
}
