import type {
  InboxCapabilities,
  InboxMark,
  InboxOutcome,
  InboxSettings,
  InboxSnapshot,
  MarkAction,
  SessionId,
} from "../shared/model"

export interface Clock {
  now(): number
}

export interface MarkTable {
  get(key: string): InboxMark | undefined
  entries(): IterableIterator<[string, InboxMark]>
  put(key: string, mark: InboxMark): Promise<void>
  delete(key: string): Promise<boolean>
}

export type SnapshotListener = (snapshot: InboxSnapshot) => void

export interface InboxService {
  snapshot(): InboxSnapshot
  watch(listener: SnapshotListener): () => void
  apply(sessionId: SessionId, action: MarkAction): Promise<InboxOutcome<InboxMark>>
  setCapabilities(capabilities: InboxCapabilities): void
}

export interface InboxServiceDeps {
  readonly marks: MarkTable
  readonly clock: Clock
  readonly settings: InboxSettings
  readonly capabilities: InboxCapabilities
}
