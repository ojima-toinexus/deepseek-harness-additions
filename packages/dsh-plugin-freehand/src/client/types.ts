import type { ComponentType } from "react"
import type { BashStatus } from "../core/types"

export type Translate = (key: string, params?: Record<string, unknown>) => string

export interface ContentBlock {
  readonly type: string
  readonly text?: string
}

export interface ToolResultBlock {
  readonly kind: "tool-result"
  readonly content: readonly ContentBlock[]
  readonly isError: boolean
  readonly meta?: unknown
  readonly call: { readonly name: string; readonly argsRaw: string } | null
}

export type Disclosure = { readonly expanded: boolean; readonly toggle: () => void }

export interface ToolViewProps {
  readonly phase: "preparing" | "start" | "result"
  readonly block: object
  readonly useDisclosure: () => Disclosure
  readonly inspect?: (() => void) | undefined
  readonly [prop: string]: unknown
}

export type SelectorHook<T> = <R>(selector: (value: T) => R) => R

export interface BashViewProps extends ToolViewProps {
  readonly useFreehandText: SelectorHook<Translate>
  readonly standardView: ComponentType<ToolViewProps>
}

export interface SnapshotSource<T> {
  getSnapshot(): T
  subscribe(listener: () => void): () => void
}

export interface FreehandBashCard {
  readonly command: string
  readonly description: string | null
  readonly output: string
  readonly status: BashStatus
  readonly notes: readonly string[]
}

export interface SlotEntry {
  readonly component: unknown
  readonly options: { readonly key?: string }
}

export interface SlotRegistration {
  readonly name: string
  readonly key: string
  readonly priority: number
  readonly locale: string
  readonly inject: () => {
    standardView: ComponentType<ToolViewProps>
    hooks: { freehandText: SnapshotSource<Translate> }
  }
}

export interface SlotsService {
  inject(name: string, register: () => () => void): () => void
  register(options: SlotRegistration, component: ComponentType<BashViewProps>): () => void
  entries(name: string): readonly SlotEntry[]
}

export interface LocaleService {
  register(namespace: string, dictionaries: Record<string, Record<string, string>>): () => void
  bind(namespace: string): Translate
  getSnapshot(): { readonly revision: number }
  subscribe(listener: () => void): () => void
}

export interface ClientLogger {
  error(message: string): void
  warn(message: string): void
}

export interface ClientContext {
  effect(effect: () => () => void, label?: string): void
  inject(deps: string[], callback: (scope: unknown) => void): void
  on(event: string, listener: (key: string) => void): () => void
  readonly slots: SlotsService
  readonly locale: LocaleService
  readonly logger: ClientLogger
}
