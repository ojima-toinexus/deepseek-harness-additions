import type { ReactNode } from "react"
import type { ActivityView } from "../shared/activity"
import type { SessionId } from "../shared/model"

export type SelectorHook<T> = <Selected>(
  selector: (value: T) => Selected,
  equal?: (a: Selected, b: Selected) => boolean,
) => Selected

export interface ObservableSnapshot<T> {
  getSnapshot(): T
  subscribe(listener: () => void): () => void
}

export interface SessionSummary {
  readonly id: SessionId
  readonly title?: string
  readonly displayTitle: string
  readonly cwd?: string
  readonly origin?: "subagent"
  readonly running: boolean
  readonly blank: boolean
  readonly updatedAt: number
  readonly retainedBy: { readonly mainView?: number }
  readonly projectionValues?: { readonly inboxActivity?: ActivityView }
}

export interface SubagentCatalogEntry {
  readonly id: SessionId
}

export interface SessionListState {
  readonly ids: readonly SessionId[]
  readonly byId: Readonly<Record<SessionId, SessionSummary>>
  readonly phase: string
  readonly projectionsBySession: Readonly<
    Record<
      SessionId,
      { readonly values: { readonly subagentCatalog?: readonly SubagentCatalogEntry[] } }
    >
  >
}

export interface PendingInteraction {
  readonly kind: string
}

export interface SessionStatus {
  readonly running: boolean | undefined
  readonly pendingInteraction: PendingInteraction | undefined
  readonly completionUnread: boolean
}

export type SessionStatusSnapshot = ReadonlyMap<SessionId, SessionStatus>

export interface WorkspaceView {
  readonly workspaceId: string
  readonly path: string
  readonly title: string
  readonly sessionIds: readonly SessionId[]
}

export interface WorkspaceSnapshot {
  readonly items: readonly WorkspaceView[]
  readonly archivedSessionIds: readonly SessionId[]
  readonly pinnedSessionIds: readonly SessionId[]
  readonly phase: string
}

export interface PanelInfo {
  readonly activePanelId: string | null
}

export interface MenuPoint {
  readonly x: number
  readonly y: number
}

export type MenuTarget =
  | {
      readonly kind: "session"
      readonly value: { readonly sessionId: SessionId; readonly displayTitle: string }
    }
  | { readonly kind: "inboxSnooze"; readonly value: { readonly sessionId: SessionId } }

export interface MenuAction {
  readonly id: string
  readonly label: string
  readonly icon?: { readonly key: string }
  readonly separatorBefore?: boolean
  readonly danger?: boolean
  readonly run: () => void | Promise<void>
}

export interface MenuContribution<Value> {
  readonly id: string
  readonly target: MenuTarget["kind"]
  readonly order: number
  observe?(target: Value): readonly ObservableSnapshot<unknown>[]
  resolve(
    target: Value,
    signal: AbortSignal,
  ): readonly MenuAction[] | Promise<readonly MenuAction[]>
}

export interface ContextMenus {
  register<Value>(contribution: MenuContribution<Value>): () => void
  open(target: MenuTarget, point: MenuPoint): void
  notify(
    text: string,
    success?: boolean,
    action?: {
      readonly label: string
      readonly run: () => void | Promise<void>
      readonly failureLabel: string
    },
  ): void
}

export interface TriggerProps {
  readonly tabIndex?: number
  readonly onContextMenu?: (event: unknown) => void
  readonly onKeyDown?: (event: unknown) => void
}

export interface ContextMenuBindings {
  getTriggerProps(target: MenuTarget | undefined, handlers?: Record<string, unknown>): TriggerProps
}

export type Translate = (key: string, params?: Record<string, string | number>) => string

export interface RemoteResult<T> {
  readonly ok: boolean
  readonly value?: T
  readonly error?: { readonly code: string; readonly message: string }
}

export interface RemoteStreamHandle<T> extends AsyncIterable<T> {
  dispose(): void
}

export interface StandardProps {
  readonly useSessions: SelectorHook<SessionListState>
  readonly useSessionStatus: SelectorHook<SessionStatusSnapshot>
  readonly useWorkspaces: SelectorHook<WorkspaceSnapshot>
  readonly usePanelInfo: SelectorHook<PanelInfo>
  readonly useContextMenu: () => ContextMenuBindings
  readonly renderFactorySlot: (name: string, props: Record<string, unknown>) => ReactNode
  readonly renderSlot: (name: string, owner: Record<string, unknown>) => ReactNode
}

export interface UiWorkspace {
  openSession(target: SessionId): void
  startSession(workspaceId?: string): void
}

export interface SessionsService {
  search(
    query: string,
    signal: AbortSignal,
  ): Promise<
    | {
        readonly ok: true
        readonly value: {
          readonly items: readonly { readonly sessionId: SessionId; readonly snippet: string }[]
        }
      }
    | { readonly ok: false; readonly error: { readonly message: string } }
  >
}
