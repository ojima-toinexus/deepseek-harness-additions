import type { Message } from "@deepseek-ai/dsh-llm"
import { type Session, type SessionEvent, SessionSeq } from "@deepseek-ai/dsh-session"
import { surfaceNodeOfEvent, surfaceNodes } from "../agent/surface"
import { type ContextView, contextView, type PricedNode } from "../core/context-view"

export interface NodePrice {
  readonly seq: number
  readonly tokens: number
}

export interface ContextReaderPorts {
  readonly sessions: { get(sessionId: string): Session | undefined }
  surfaceEvents(sessionId: string): Promise<readonly SessionEvent[]>
  storedContextWindow(sessionId: string): Promise<number | null>
  prices(session: Session): readonly NodePrice[]
  estimate(message: Message): number
  contextWindow(session: Session): number | null
  transcriptPath(sessionId: string): string
}

export async function readContextView(
  ports: ContextReaderPorts,
  sessionId: string,
): Promise<ContextView> {
  const session = ports.sessions.get(sessionId)
  if (session !== undefined) {
    return contextView({
      nodes: pricedNodes(ports, session),
      contextWindow: ports.contextWindow(session),
      transcriptPath: ports.transcriptPath(sessionId),
    })
  }
  return contextView({
    nodes: await storedNodes(ports, sessionId),
    contextWindow: await ports.storedContextWindow(sessionId),
    transcriptPath: ports.transcriptPath(sessionId),
  })
}

function pricedNodes(ports: ContextReaderPorts, session: Session): PricedNode[] {
  const prices = new Map(ports.prices(session).map((price) => [price.seq, price.tokens]))
  return surfaceNodes(session).map((node) => {
    const tokens = prices.get(node.seq)
    if (tokens === undefined) {
      throw new Error(`freehand: the token meter has no price for surface node ${node.seq}`)
    }
    return {
      node,
      tokens,
      edited: session.eventAt(SessionSeq(node.seq))?.surfaceOp !== "append",
    }
  })
}

async function storedNodes(ports: ContextReaderPorts, sessionId: string): Promise<PricedNode[]> {
  const events = await ports.surfaceEvents(sessionId)
  return events.map((event) => {
    const node = surfaceNodeOfEvent(event)
    return {
      node,
      tokens: ports.estimate(node.message),
      edited: event.surfaceOp !== "append",
    }
  })
}
