import type { ComponentType } from "react"
import type { RemotePromptAnswer, RemotePromptEvent, RemotePromptRequest } from "../shared/types"

export type Translate = (key: string, params?: Record<string, unknown>) => string

export interface SlotRegistration {
  readonly name: string
  readonly id?: string
  readonly key?: string
  readonly order?: number
  readonly label?: string | (() => string)
  readonly locale?: string
}

export interface SlotsService {
  inject(key: string, register: () => () => void): () => void
  // biome-ignore lint/suspicious/noExplicitAny: the slot runtime supplies the props
  register(options: SlotRegistration, component: ComponentType<any>): () => void
}

export interface RemoteSettingsValues {
  readonly trustedDestinations?: unknown
}

export type SettingsPathOp =
  | { readonly op: "set"; readonly path: readonly string[]; readonly value: unknown }
  | { readonly op: "unset"; readonly path: readonly string[] }

export interface ConfigFormSnapshot<T> {
  readonly status: "loading" | "ready" | "unavailable"
  readonly value: T | undefined
  readonly revision: number | undefined
  readonly writable: boolean
}

export interface ConfigForm<T> {
  getSnapshot(): ConfigFormSnapshot<T>
  subscribe(listener: () => void): () => void
  mutate(ops: readonly SettingsPathOp[], expectedRevision?: number): Promise<boolean>
}

export interface ConfigFormsService {
  get<T>(namespace: string): ConfigForm<T>
  whileServed(
    namespaces: readonly string[],
    register: (served: ReadonlySet<string>) => () => void,
  ): () => void
}

export interface SettingsClientContext {
  effect(effect: () => (() => void) | undefined, label?: string): void
  readonly slots: SlotsService
  readonly configForms: ConfigFormsService
}

export interface LocaleService {
  register(namespace: string, dicts: Record<string, Record<string, string>>): () => void
  bind(namespace: string): Translate
}

export interface RemoteAnswerResult {
  ok: boolean
  value?: { accepted: boolean }
  error?: { message?: string }
}

export interface RemoteStreamHandle extends AsyncIterable<RemotePromptEvent> {
  dispose(): void
}

export interface PromptRemote {
  prompts(): RemoteStreamHandle
  answer(requestId: string, answer: RemotePromptAnswer): Promise<RemoteAnswerResult>
}

export interface RemoteService {
  $mount(contribution: unknown): Promise<() => Promise<void>>
  remotePrompt: PromptRemote
}

/** The slice of the browser Cordis context this plugin uses. */
export interface ClientContext {
  effect(effect: () => (() => void) | Promise<void> | undefined, label?: string): void
  /** Unguarded Cordis lookup, used for the namespace this plugin mounts itself. */
  get(name: string): unknown
  slots: SlotsService
  locale: LocaleService
  remote: RemoteService
  inject(deps: string[], callback: (scope: SettingsClientContext) => void): void
}

/** The lazy argument reader the Harness gives a tool card. */
export interface ToolArgs {
  text(key: string): string | undefined
  value(key: string): unknown
  keys(): readonly string[]
  complete(key: string): boolean
}

export interface ContentBlock {
  type: string
  text?: string
}

export interface ToolCallBlock {
  args: ToolArgs
  content?: readonly ContentBlock[]
  isError?: boolean
  meta?: unknown
  /** Present on a start-phase block. */
  argsRaw?: string
  call?: { name: string; argsRaw: string } | null
}

export interface ToolCallProps {
  phase: "preparing" | "start" | "result"
  block: ToolCallBlock | Record<string, never>
  callId: string
  toolName: string
  cwd?: string
}

export interface PromptBridge {
  get(callId: string): RemotePromptRequest | undefined
  subscribe(listener: () => void): () => void
  answer(prompt: RemotePromptRequest, answer: RemotePromptAnswer): Promise<void>
  dispose(): void
}
