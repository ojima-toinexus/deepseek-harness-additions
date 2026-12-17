import type {
  AssistantMessage,
  ContentBlock,
  DeveloperMessage,
  FileBlock,
  ImageBlock,
  SystemMessage,
  ToolResultMessage,
  UserMessage,
} from "@deepseek-ai/dsh-llm"
import type { SurfaceNode } from "../src/core/types"

type Id = UserMessage["id"]
type CallId = ToolResultMessage["toolCallId"]

function messageId(seq: number): Id {
  return `message-${seq}` as Id
}

export function callId(id: string): CallId {
  return id as CallId
}

export function text(value: string): ContentBlock {
  return { type: "text", text: value }
}

export function call(id: string, command: string): ContentBlock {
  return { type: "tool-call", id: callId(id), name: "bash", arguments: JSON.stringify({ command }) }
}

export function image(attachmentId: string): ImageBlock {
  return {
    type: "image",
    attachment: {
      attachmentId: attachmentId as ImageBlock["attachment"]["attachmentId"],
      mediaType: "image/png",
      bytes: 10,
      width: 2,
      height: 3,
    },
  }
}

export function file(attachmentId: string): FileBlock {
  return {
    type: "file",
    attachment: {
      attachmentId: attachmentId as FileBlock["attachment"]["attachmentId"],
      name: "notes.txt",
      bytes: 5,
    },
  }
}

export function system(seq: number, value: string): SurfaceNode {
  const message: SystemMessage = {
    id: messageId(seq),
    role: "system",
    content: [text(value)],
    source: { kind: "system-prompt" },
  }
  return { seq, kind: "system", message }
}

export function developer(seq: number, ...content: ContentBlock[]): SurfaceNode {
  const message: DeveloperMessage = {
    id: messageId(seq),
    role: "developer",
    content,
    source: { kind: "user" },
  }
  return { seq, kind: "developer", message }
}

export function user(seq: number, ...content: ContentBlock[]): SurfaceNode {
  return userFrom(seq, { kind: "user" }, ...content)
}

export function sourceKind(kind: string): UserMessage["source"] {
  return { kind } as UserMessage["source"]
}

export function userFrom(
  seq: number,
  source: UserMessage["source"],
  ...content: ContentBlock[]
): SurfaceNode {
  const message: UserMessage = {
    id: messageId(seq),
    role: "user",
    content,
    source,
  }
  return { seq, kind: "user", message }
}

export function assistant(seq: number, ...content: ContentBlock[]): SurfaceNode {
  const message: AssistantMessage = {
    id: messageId(seq),
    role: "assistant",
    content,
    source: { kind: "model", provider: "deepseek", model: "deepseek-chat" },
  }
  return { seq, kind: "assistant", message }
}

export function tool(seq: number, id: string, value: string): SurfaceNode {
  const message: ToolResultMessage = {
    id: messageId(seq),
    role: "tool",
    content: [text(value)],
    source: { kind: "tool", callId: callId(id) },
    toolCallId: callId(id),
  }
  return { seq, kind: "tool", message }
}
