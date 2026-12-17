export type SessionId = string

export interface InboxMark {
  readonly settledAt: number | null
  readonly returnedAt: number | null
  readonly snoozedAt: number | null
  readonly snoozedUntil: number | null
}

export const EMPTY_MARK: InboxMark = {
  settledAt: null,
  returnedAt: null,
  snoozedAt: null,
  snoozedUntil: null,
}

export interface InboxSettings {
  readonly autoSettleDays: number
}

export interface InboxCapabilities {
  readonly contentSearch: boolean
}

export interface InboxSnapshot {
  readonly marks: Readonly<Record<SessionId, InboxMark>>
  readonly settings: InboxSettings
  readonly capabilities: InboxCapabilities
}

export type MarkAction =
  | { readonly kind: "settle" }
  | { readonly kind: "unsettle" }
  | { readonly kind: "snooze"; readonly until: number }
  | { readonly kind: "wake" }
  | { readonly kind: "restore"; readonly mark: InboxMark }

export type InboxFailureCode = "invalid-session" | "invalid-time" | "invalid-mark" | "transport"

export interface InboxFailure {
  readonly code: InboxFailureCode
  readonly message: string
}

export type InboxOutcome<T> =
  | { readonly status: "ok"; readonly value: T }
  | { readonly status: "error"; readonly error: InboxFailure }

export function ok<T>(value: T): InboxOutcome<T> {
  return { status: "ok", value }
}

export function failure<T>(code: InboxFailureCode, message: string): InboxOutcome<T> {
  return { status: "error", error: { code, message } }
}
