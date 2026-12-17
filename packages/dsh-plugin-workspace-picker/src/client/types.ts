import type { ComponentType, RefObject } from "react"

export type WorkspaceId = string

export interface WorkspaceView {
  readonly workspaceId: WorkspaceId
  readonly path: string
  readonly title: string
  readonly sessionIds: readonly string[]
  readonly createdAt: string
  readonly updatedAt: string
}

export type ListPhase = "pending" | "ready"

export interface WorkspaceSnapshot {
  readonly items: readonly WorkspaceView[]
  readonly phase: ListPhase
}

export interface SessionRow {
  readonly updatedAt: number
  readonly blank: boolean
}

export interface SessionListSnapshot {
  readonly byId: Readonly<Record<string, SessionRow | undefined>>
  readonly phase: ListPhase
}

export interface DirectoryEntry {
  readonly name: string
  readonly path: string
  readonly hidden: boolean
}

export interface DirectoryListing {
  readonly path: string
  readonly home: string
  readonly crumbs: readonly DirectoryEntry[]
  readonly entries: readonly DirectoryEntry[]
  readonly truncated: boolean
}

export type ListDirectory = (path: string, signal: AbortSignal) => Promise<DirectoryListing>

export type CreateWorkspace = (input: { path: string }) => Promise<WorkspaceView>

export interface Observable<T> {
  getSnapshot(): T
  subscribe(listener: () => void): () => void
}

export interface HostFacts {
  readonly home: string | undefined
}

export interface WorkspacePickerConfig {
  favorites: string[]
}

export interface ConfigFormSnapshot<T> {
  status: "loading" | "ready" | "unavailable"
  value: T | undefined
  revision: number | undefined
  writable: boolean
}

export interface ConfigForm<T> {
  getSnapshot(): ConfigFormSnapshot<T>
  subscribe(listener: () => void): () => void
  set(field: string, value: unknown): Promise<boolean>
  unset(field: string): Promise<boolean>
}

export type Translate = (key: string, params?: Record<string, unknown>) => string

export type RemoteEndpoint = "directoryPicker/list" | "workspace/create"

export interface HeroWorkspaceOwnerProps {
  open: boolean
  anchorRef?: RefObject<HTMLElement | null>
  selectedId?: WorkspaceId | undefined
  onPick: (workspaceId: WorkspaceId) => void
  onClose: () => void
}

export interface SlotRegistration {
  name: string
  priority?: number
  locale?: string
  inject?: () => object
}

export interface SlotsService {
  inject(key: string, register: () => () => void): () => void
  register<P>(options: SlotRegistration, component: ComponentType<P>): () => void
}

export interface LocaleService {
  register(namespace: string, dicts: Record<string, Record<string, string>>): () => void
}

export interface ConfigFormsService {
  get<T>(namespace: string): ConfigForm<T>
}

export interface ClientContext {
  effect(effect: () => () => void, label?: string): void
  on(event: "connection/reset", listener: () => void): () => void
  slots: SlotsService
  locale: LocaleService
  configForms: ConfigFormsService
  workspaces: { create: CreateWorkspace }
  uiWorkspace: { listDirectory(path?: string, signal?: AbortSignal): Promise<DirectoryListing> }
  remote: { readonly $host: HostFacts }
}
