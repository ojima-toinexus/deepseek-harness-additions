import type { NoticeKind } from "./types"

export const MUTE_SERVICE = "notifyMute"

const NOTICE_KINDS: readonly NoticeKind[] = ["approval", "question", "plan-review", "completion"]

export interface SessionIdsSource {
  getSnapshot(): ReadonlySet<string>
}

export interface MuteRule {
  readonly sessions: SessionIdsSource
  readonly kinds: readonly NoticeKind[]
}

export interface NotifyMute {
  mute(rule: MuteRule): () => void
}

export interface MuteRegistry {
  readonly service: NotifyMute
  allows(sessionId: string, kind: NoticeKind): boolean
}

function validate(rule: MuteRule): void {
  if (rule.kinds.length === 0) throw new Error("A mute rule needs at least one notice kind")
  for (const kind of rule.kinds) {
    if (!NOTICE_KINDS.includes(kind)) throw new Error(`Unknown notice kind "${kind}"`)
  }
}

export function createMuteRegistry(): MuteRegistry {
  const rules = new Set<MuteRule>()

  return {
    service: {
      mute(rule) {
        validate(rule)
        const entry: MuteRule = { sessions: rule.sessions, kinds: [...rule.kinds] }
        rules.add(entry)
        return () => {
          rules.delete(entry)
        }
      },
    },
    allows(sessionId, kind) {
      for (const rule of rules) {
        if (rule.kinds.includes(kind) && rule.sessions.getSnapshot().has(sessionId)) return false
      }
      return true
    },
  }
}
