import type { ComponentType } from "react"
import { ContextButton } from "./ContextButton"
import { ContextPanel } from "./ContextPanel"
import { ContextTabTitle } from "./ContextTabTitle"
import { createContextReader, type RemoteMount } from "./context-reader"
import { EditRowView } from "./EditRow"
import { EDIT_NODE_KIND, editRowDefinition } from "./edit-rows"
import { NAMESPACE } from "./namespace"
import type { Translate } from "./types"

export const TAB_ID = "@loutres/dsh-plugin-freehand/context"

export const TAB_KIND = "freehand-context"

export const CONTEXT_SERVICES = ["remote", "sidebarRight", "sidebarRightTabs", "uiConversation"]

const HEADER_ID = "freehand-context"

const HEADER_ORDER = -6

export interface ContextSlotOptions {
  readonly name: string
  readonly key?: string
  readonly id?: string
  readonly order?: number
  readonly locale: string
  readonly inject?: () => object
}

export interface ContextScope {
  effect(run: () => () => void, label?: string): void
  get(name: string): unknown
  readonly slots: {
    inject(name: string, register: () => () => void): () => void
    register<P>(options: ContextSlotOptions, component: ComponentType<P>): () => void
  }
  readonly locale: { bind(namespace: string): Translate }
  readonly remote: RemoteMount
  readonly sidebarRight: { openTab(kind: string): void }
  readonly sidebarRightTabs: {
    register(definition: { id: string; kind: string; title: () => string }): () => void
  }
  readonly uiConversation: {
    readonly events: { register(definition: typeof editRowDefinition): () => void }
  }
}

export function wireContextFeature(scope: ContextScope): void {
  const t = scope.locale.bind(NAMESPACE)
  const reader = createContextReader(scope.remote, (name) => scope.get(name))
  const open = (): void => scope.sidebarRight.openTab(TAB_KIND)
  scope.effect(() => () => reader.dispose(), "freehand: context reader")
  scope.effect(
    () =>
      scope.sidebarRightTabs.register({
        id: TAB_ID,
        kind: TAB_KIND,
        title: () => t("context.tab"),
      }),
    "freehand: context tab type",
  )
  slot(
    scope,
    { name: "sidebar.right.pane.tab", key: TAB_ID, inject: () => ({ read: reader.read }) },
    ContextPanel,
  )
  slot(scope, { name: "sidebar.right.pane.tab.title", key: TAB_ID }, ContextTabTitle)
  slot(
    scope,
    {
      name: "conversation.session.header.utilities",
      id: HEADER_ID,
      order: HEADER_ORDER,
      inject: () => ({ open }),
    },
    ContextButton,
  )
  scope.effect(() => scope.uiConversation.events.register(editRowDefinition), "freehand: edit rows")
  slot(
    scope,
    { name: "conversation.chat.node", key: EDIT_NODE_KIND, inject: () => ({ openContext: open }) },
    EditRowView,
  )
}

function slot<P>(
  scope: ContextScope,
  options: Omit<ContextSlotOptions, "locale">,
  component: ComponentType<P>,
): void {
  scope.effect(
    () =>
      scope.slots.inject(options.name, () =>
        scope.slots.register({ ...options, locale: NAMESPACE }, component),
      ),
    `freehand: ${options.name}`,
  )
}
