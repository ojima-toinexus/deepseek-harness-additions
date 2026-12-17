import type { Message } from "@deepseek-ai/dsh-llm"
import {
  deriveEventMessage,
  type Session,
  type SessionEvent,
  type SessionEventInput,
  type SessionSeq,
} from "@deepseek-ai/dsh-session"
import type { SurfaceNode } from "../core/types"

export type SurfaceSession = Pick<Session, "surface" | "eventAt" | "deriveEventMessage">

export interface MessagePorts {
  readonly session: SurfaceSession
  estimate(message: Message): number
}

export function surfaceNodes(session: SurfaceSession): SurfaceNode[] {
  return session.surface.nodes.map((seq) => {
    const event = session.eventAt(seq)
    if (event === undefined) throw new Error(`freehand: surface node ${seq} has no event`)
    return nodeOf(seq, session.deriveEventMessage(event) ?? emptySystemMessage(seq, event))
  })
}

export function surfaceNodeOfEvent(event: SessionEvent): SurfaceNode {
  return nodeOf(event.seq, deriveEventMessage(event) ?? emptySystemMessage(event.seq, event))
}

export function messageAt(ports: MessagePorts, seq: SessionSeq): Message {
  const event = ports.session.eventAt(seq)
  const message = event === undefined ? null : ports.session.deriveEventMessage(event)
  if (message === null) throw new Error(`freehand: surface node ${seq} has no message`)
  return message
}

export function pruneInput(ports: MessagePorts, seqs: readonly SessionSeq[]): SessionEventInput {
  const start = seqs[0]
  const end = seqs.at(-1)
  if (start === undefined || end === undefined) {
    throw new Error("freehand: a replacement needs nodes")
  }
  const shadowedTokenCount = seqs.reduce(
    (total, seq) => total + ports.estimate(messageAt(ports, seq)),
    0,
  )
  return [
    "compaction/prune",
    { shadowedRange: { start, end }, shadowedSeqs: [...seqs], shadowedTokenCount },
  ]
}

function emptySystemMessage(seq: number, event: SessionEvent): Message {
  if (event.type !== "system/message") {
    throw new Error(`freehand: surface node ${seq} has no message`)
  }
  return event.data.message
}

function nodeOf(seq: number, message: Message): SurfaceNode {
  switch (message.role) {
    case "system":
      return { seq, kind: "system", message }
    case "developer":
      return { seq, kind: "developer", message }
    case "user":
      return { seq, kind: "user", message }
    case "assistant":
      return { seq, kind: "assistant", message }
    case "tool":
      return { seq, kind: "tool", message }
  }
}
