import { createElement } from "react"
import type { RemoteSettingsValues, SettingsClientContext, Translate } from "../types"
import { TrustedDestinationsController } from "./controller"
import { TrustedDestinationsPage } from "./TrustedDestinationsPage"

export const SETTINGS_NAMESPACE = "remote"

const SECTION_ORDER = 66

export function registerSettingsSection(ctx: SettingsClientContext, t: Translate): void {
  const controller = new TrustedDestinationsController(
    ctx.configForms.get<RemoteSettingsValues>(SETTINGS_NAMESPACE),
  )
  ctx.effect(() => () => controller.dispose(), "remote: settings state")
  const renderPage = () => createElement(TrustedDestinationsPage, { controller, t })
  ctx.effect(
    () =>
      ctx.configForms.whileServed([SETTINGS_NAMESPACE], () =>
        ctx.slots.inject("settings.section", () =>
          ctx.slots.register(
            {
              name: "settings.section",
              id: SETTINGS_NAMESPACE,
              order: SECTION_ORDER,
              label: () => t("settings.nav"),
              locale: SETTINGS_NAMESPACE,
            },
            renderPage,
          ),
        ),
      ),
    "remote: settings section",
  )
}
