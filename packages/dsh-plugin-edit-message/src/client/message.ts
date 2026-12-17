import { type MessageParts, messageParts } from "./content"
import type { ContentBlock } from "./types"

/** The fields of a Chat user node this plugin reads. */
export interface MessageNode {
  kind: string
  data?: { messageId?: string; content?: readonly ContentBlock[] }
  location?: {
    kind: string
    turn?: { turn?: number; start?: { seq?: number } }
    step?: { step?: number }
  }
}

/** The part of the Chat snapshot the action reads. */
export interface ChatSnapshot {
  nodes: { values(): readonly MessageNode[] }
}

/** What editing one message needs, derived from its Chat node. */
export interface EditableMessage {
  turn: number
  turnStartSeq: number
  content: readonly ContentBlock[]
  parts: MessageParts
}

/** Why the action cannot edit a message. */
export type EditUnavailable = "running" | "files" | "noAccess"

/**
 * Find the durable user message with this id.
 * @param snapshot - the Chat snapshot.
 * @param messageId - durable message identity.
 * @returns the node, or undefined when it is not loaded.
 */
export function findMessageNode(
  snapshot: ChatSnapshot,
  messageId: string,
): MessageNode | undefined {
  for (const node of snapshot.nodes.values()) {
    if (node.kind === "user" && node.data?.messageId === messageId) return node
  }
  return undefined
}

/**
 * Accept only the human prompt that opens a turn: the first step of a turn
 * whose `turn/start` is known.
 * @param node - the Chat node.
 * @returns the editable message, or undefined.
 */
export function editableMessage(node: MessageNode): EditableMessage | undefined {
  if (node.kind !== "user") return undefined
  const location = node.location
  if (location?.kind !== "step" || location.step?.step !== 1) return undefined
  const turn = location.turn?.turn
  const turnStartSeq = location.turn?.start?.seq
  if (typeof turn !== "number" || turn < 1 || typeof turnStartSeq !== "number") return undefined
  const content = node.data?.content
  if (!Array.isArray(content)) return undefined
  return { turn, turnStartSeq, content, parts: messageParts(content) }
}

/**
 * Decide why the action is unavailable.
 * @param input - fork permission, running state, and whether files are attached.
 * @returns the first blocking reason, or undefined when editing is possible.
 */
export function editUnavailable(input: {
  forkAllowed: boolean
  running: boolean
  hasFiles: boolean
}): EditUnavailable | undefined {
  if (!input.forkAllowed) return "noAccess"
  if (input.running) return "running"
  if (input.hasFiles) return "files"
  return undefined
}
