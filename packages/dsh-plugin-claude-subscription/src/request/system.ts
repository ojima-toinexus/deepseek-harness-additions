import type { SystemMessage } from "@deepseek-ai/dsh-llm"
import { FailureCode, NativeFailure } from "../errors"

const SECTION_SEPARATOR = "\n\n"
const REMINDER_CLOSE = "</system-reminder>"
const ESCAPED_REMINDER_CLOSE = "<\\/system-reminder>"

export function systemText(message: SystemMessage): string {
  return message.content
    .map((block) => {
      if (block.type !== "text") {
        throw new NativeFailure(
          "System messages must contain text only",
          FailureCode.invalidRequest,
        )
      }
      return block.text.trim()
    })
    .filter((text) => text !== "")
    .join(SECTION_SEPARATOR)
}

export function systemReminder(text: string): string {
  return `<system-reminder>\n${text.replaceAll(REMINDER_CLOSE, ESCAPED_REMINDER_CLOSE)}\n${REMINDER_CLOSE}`
}
