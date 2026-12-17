import type { Message } from "@deepseek-ai/dsh-llm"
import type { SessionEvent } from "@deepseek-ai/dsh-session"
import type { SurfaceNode } from "../src/core/types"

export function eventOf(node: SurfaceNode): SessionEvent {
  switch (node.kind) {
    case "system":
      return event(node.seq, "system/message", { turn: 1, step: 1, message: node.message })
    case "developer":
      return event(node.seq, "developer/message", { turn: 1, step: 1, message: node.message })
    case "user":
      return event(node.seq, "user/message", node.message)
    case "assistant":
      return event(node.seq, "assistant/message", {
        turn: 1,
        step: 1,
        message: node.message,
        stream: [],
      })
    case "tool":
      return event(node.seq, "tool/result", { turn: 1, step: 2, message: node.message })
  }
}

export function event(seq: number, type: string, data: unknown): SessionEvent {
  return { type, seq, time: 1000 + seq, data, surfaceOp: "append" } as unknown as SessionEvent
}

export function fakeSession(nodes: readonly SurfaceNode[], extra: readonly SessionEvent[] = []) {
  const events = new Map<number, SessionEvent>()
  for (const node of nodes) events.set(node.seq, eventOf(node))
  for (const item of extra) events.set(item.seq, item)
  const messages = new Map<number, Message>(nodes.map((node) => [node.seq, node.message]))
  const own = () => [...events.values()].sort((left, right) => left.seq - right.seq)
  return {
    id: "s1",
    surface: { nodes: nodes.map((node) => node.seq), replaceGeneration: 0, contentGeneration: 0 },
    eventAt: (seq: number) => events.get(seq),
    ownEvents: own,
    deriveEventMessage: (item: SessionEvent) => messages.get(item.seq) ?? null,
  }
}
