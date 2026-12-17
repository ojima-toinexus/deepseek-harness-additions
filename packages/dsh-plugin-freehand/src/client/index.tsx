import { CONTEXT_SERVICES, type ContextScope, wireContextFeature } from "./context-feature"
import { en, ja } from "./i18n"
import { NAMESPACE } from "./namespace"
import { BASH_KEY, standardBashView } from "./standard"
import { installStyles } from "./styles"
import { translatorSource } from "./text"
import type { ClientContext } from "./types"
import { FreehandBashView } from "./view"

export const inject = ["slots", "locale"]

const TOOL_VIEW_SLOT = "tool.call.toolview"
const DSH_TOOL_NAMESPACE = "conversation"
const IN_FRONT_OF_DSH = -1
const MISSING_STANDARD =
  "freehand: DSH's bash card is not registered, so the freehand bash card is not registered"

export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NAMESPACE, { en, ja }), "freehand: dictionaries")
  ctx.effect(() => installStyles(document), "freehand: styles")
  const freehandText = translatorSource(ctx.locale, NAMESPACE)
  ctx.effect(
    () =>
      ctx.slots.inject(TOOL_VIEW_SLOT, () => {
        let registration: (() => void) | undefined
        let registering = false
        let reported = false
        const register = (): void => {
          if (registration !== undefined || registering) return
          const entries = ctx.slots.entries(TOOL_VIEW_SLOT)
          const standardView = standardBashView(entries, FreehandBashView)
          if (standardView === undefined) {
            if (!reported && entries.length > 0) {
              reported = true
              ctx.logger.error(MISSING_STANDARD)
            }
            return
          }
          registering = true
          registration = ctx.slots.register(
            {
              name: TOOL_VIEW_SLOT,
              key: BASH_KEY,
              priority: IN_FRONT_OF_DSH,
              locale: DSH_TOOL_NAMESPACE,
              inject: () => ({ standardView, hooks: { freehandText } }),
            },
            FreehandBashView,
          )
          registering = false
        }
        const stop = ctx.on("slots/changed", (key) => {
          if (key === TOOL_VIEW_SLOT) register()
        })
        register()
        return () => {
          stop()
          registration?.()
        }
      }),
    "freehand: bash card",
  )
  ctx.inject(CONTEXT_SERVICES, (scope) => wireContextFeature(scope as ContextScope))
}
