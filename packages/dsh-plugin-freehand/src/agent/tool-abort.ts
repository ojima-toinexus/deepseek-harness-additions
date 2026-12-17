import type { PostToolDecision, ToolExecution, ToolExecutionResult } from "@deepseek-ai/dsh-tools"
import { TOOL_ABORTED, TOOL_ABORTED_BEFORE_DISPATCH } from "@deepseek-ai/dsh-tools"
import { INTERRUPTED_RESULT } from "../core/replies"

const ABORTED_CODES = new Set<string>([TOOL_ABORTED, TOOL_ABORTED_BEFORE_DISPATCH])

export function interruptedByUser(
  exec: ToolExecution,
  result: Readonly<ToolExecutionResult>,
): boolean {
  if (exec.name !== "bash" || !result.isError) return false
  const code = result.error?.info?.code
  if (typeof code !== "string" || !ABORTED_CODES.has(code)) return false
  return cancelCauseOf(exec.signal) === "user"
}

export function withInterruptedText(decision: PostToolDecision): PostToolDecision {
  if (decision.kind !== "accept" || decision.value !== undefined) return decision
  return {
    kind: "accept",
    content: [{ type: "text", text: INTERRUPTED_RESULT }],
    ...(decision.additionalContexts === undefined
      ? {}
      : { additionalContexts: decision.additionalContexts }),
  }
}

function cancelCauseOf(signal: AbortSignal): string | null {
  const reason: unknown = signal.reason
  if (typeof reason !== "object" || reason === null) return null
  const kind = (reason as { kind?: unknown }).kind
  return typeof kind === "string" ? kind : null
}
