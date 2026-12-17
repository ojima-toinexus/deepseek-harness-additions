import { createUserMessage } from "@deepseek-ai/dsh-llm"
import type { PostToolDecision, ToolExecution, ToolExecutionResult } from "@deepseek-ai/dsh-tools"
import { TOOL_ABORTED, TOOL_ABORTED_BEFORE_DISPATCH } from "@deepseek-ai/dsh-tools"
import { describe, expect, it } from "vitest"
import { interruptedByUser, withInterruptedText } from "../src/agent/tool-abort"
import { INTERRUPTED_RESULT } from "../src/core/replies"

function call(name = "bash", reason: unknown = { kind: "user" }): ToolExecution {
  return { name, signal: AbortSignal.abort(reason) } as unknown as ToolExecution
}

function aborted(code: string = TOOL_ABORTED): Readonly<ToolExecutionResult> {
  return {
    content: [{ type: "text", text: "Error: tool call aborted" }],
    isError: true,
    error: { message: "tool call aborted", info: { name: "AbortError", code } },
  }
}

const accepted: PostToolDecision = { kind: "accept" }

describe("a command the person interrupted", () => {
  it("is a bash call the person cancelled", () => {
    expect(interruptedByUser(call(), aborted())).toBe(true)
    expect(
      interruptedByUser(call("bash", { kind: "user" }), aborted(TOOL_ABORTED_BEFORE_DISPATCH)),
    ).toBe(true)
  })

  it("is not another tool, another error, or another cancel cause", () => {
    expect(interruptedByUser(call("web_fetch"), aborted())).toBe(false)
    expect(interruptedByUser(call("bash", { kind: "parent" }), aborted())).toBe(false)
    expect(interruptedByUser(call("bash", { kind: "disposed" }), aborted())).toBe(false)
    expect(
      interruptedByUser(
        { name: "bash", signal: AbortSignal.abort() } as unknown as ToolExecution,
        aborted(),
      ),
    ).toBe(false)
    expect(
      interruptedByUser(call(), {
        content: [{ type: "text", text: "Error: boom" }],
        isError: true,
        error: { message: "boom", info: { name: "Error", code: "UNKNOWN" } },
      }),
    ).toBe(false)
    expect(interruptedByUser(call(), { content: [], isError: false, value: null })).toBe(false)
  })

  it("puts Freehand's text in the result of the interrupted call", () => {
    expect(withInterruptedText(accepted)).toEqual({
      kind: "accept",
      content: [{ type: "text", text: INTERRUPTED_RESULT }],
    })
  })

  it("keeps the extra context and leaves another decision alone", () => {
    const message = createUserMessage({ content: [], source: { kind: "user" } })
    expect(withInterruptedText({ kind: "accept", additionalContexts: [message] })).toEqual({
      kind: "accept",
      content: [{ type: "text", text: INTERRUPTED_RESULT }],
      additionalContexts: [message],
    })
    const blocked: PostToolDecision = { kind: "block", feedback: [{ type: "text", text: "no" }] }
    expect(withInterruptedText(blocked)).toEqual(blocked)
  })
})
