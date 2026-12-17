import type { ImageAttachmentRef } from "@deepseek-ai/dsh-attachment"
import type { ContentBlock } from "@deepseek-ai/dsh-llm"

export interface BridgeResultPorts {
  imagePath(attachment: ImageAttachmentRef): string | undefined
}

export function bridgeResultText(
  content: readonly ContentBlock[],
  ports: BridgeResultPorts,
): string {
  return content.map((block) => blockText(block, ports)).join("\n")
}

export function cutBridgeText(text: string, maxChars: number, fullPath: string): string {
  const characters = Array.from(text)
  if (characters.length <= maxChars) return text
  const head = characters.slice(0, maxChars).join("")
  return `${head}\n…[result cut; full result: ${fullPath}]`
}

function blockText(block: ContentBlock, ports: BridgeResultPorts): string {
  switch (block.type) {
    case "text":
      return block.text
    case "image": {
      const path = ports.imagePath(block.attachment)
      return `[image: ${path ?? block.attachment.attachmentId}]`
    }
    case "file":
      return `[file: ${block.attachment.name}]`
    default:
      return `[${block.type} content]`
  }
}
