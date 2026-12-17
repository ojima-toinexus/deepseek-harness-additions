export type FailureKey =
  | "bridge-log"
  | "bridge-model"
  | "bridge-open"
  | "sandbox-mode"
  | "status-line"
  | "transcript-sync-after"
  | "transcript-sync-before"
  | "transcript-sync-idle"

export class FailureNotices {
  private readonly seen = new Map<FailureKey, string>()

  isNew(key: FailureKey, message: string): boolean {
    if (this.seen.get(key) === message) return false
    this.seen.set(key, message)
    return true
  }

  has(key: FailureKey): boolean {
    return this.seen.has(key)
  }

  recovered(key: FailureKey): void {
    this.seen.delete(key)
  }
}
