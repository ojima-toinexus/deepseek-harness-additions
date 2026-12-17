import { EditAction } from "./EditAction"
import { type EditRequest, runEdit } from "./edit"
import { en, ja } from "./i18n"
import { EDIT_CSS } from "./styles"
import type { ClientContext } from "./types"

/** Cordis services required by the browser half. */
export const inject = ["slots", "locale", "sessions", "uiWorkspace", "workspaces"]

const PLUGIN_ID = "@loutres/dsh-plugin-edit-message"

/** Locale namespace for this plugin's own copy. */
export const NAMESPACE = "edit-message"

/** The session-scoped list slot for actions on one durable user message. */
export const USER_ACTIONS_SLOT = "conversation.chat.user-actions"

/** This plugin's entry id in the action list. */
export const ACTION_ID = "edit-message"

/** Position of the Edit action among the other message actions. */
export const ACTION_ORDER = 10

/**
 * Browser half: add an Edit action to every durable user message. The action
 * opens a dialog with the message text. Sending an edit forks the Session
 * before that turn, sends the edited text there, opens the fork, and archives
 * the original.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NAMESPACE, { en, ja }), "edit-message: dictionaries")

  ctx.effect(() => {
    const tag = document.createElement("style")
    tag.dataset.plugin = PLUGIN_ID
    tag.dataset.pluginCss = `${PLUGIN_ID}/edit.css`
    tag.textContent = EDIT_CSS
    document.head.append(tag)
    return () => {
      tag.remove()
    }
  }, "edit-message: stylesheet")

  const deps = {
    sessions: ctx.sessions,
    uiWorkspace: ctx.uiWorkspace,
    ...(ctx.workspaces === undefined ? {} : { workspaces: ctx.workspaces }),
    warn: (message: string, error?: unknown) => console.warn(message, error),
  }
  const edit = (request: EditRequest) => runEdit(deps, request)

  ctx.effect(
    () =>
      ctx.slots.inject(USER_ACTIONS_SLOT, () =>
        ctx.slots.register(
          {
            name: USER_ACTIONS_SLOT,
            id: ACTION_ID,
            order: ACTION_ORDER,
            locale: NAMESPACE,
            inject: () => ({ edit }),
          },
          EditAction,
        ),
      ),
    "edit-message: user message action",
  )
}
