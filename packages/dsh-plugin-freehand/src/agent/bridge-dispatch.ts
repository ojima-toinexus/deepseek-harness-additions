import type { Agent } from "@deepseek-ai/dsh-agent"
import type { ImageAttachmentRef } from "@deepseek-ai/dsh-attachment"
import { brandString } from "@deepseek-ai/dsh-brand"
import type { ContentBlock, ToolCallId } from "@deepseek-ai/dsh-llm"
import type { ScopeKey } from "@deepseek-ai/dsh-scope"
import type { PtcDispatchLog } from "@deepseek-ai/dsh-tool-registry-ptc"
import type {
  ToolDefinition,
  ToolExecutionInput,
  ToolExecutionResult,
  ToolRunContext,
} from "@deepseek-ai/dsh-tools"
import type { ToolExecutionPipeline } from "@deepseek-ai/dsh-tools/pipeline"
import { mcpServersOf } from "../core/bridge-note"
import { isToolReachable } from "../core/bridge-patterns"
import type { BridgeReply, BridgeRequest } from "../core/bridge-protocol"
import { bridgeResultText, cutBridgeText } from "../core/bridge-result"
import type { ToolBindings } from "./registry"

const UNKNOWN_TOOL = "not reachable through the tools bridge"

export type BridgePipeline = Pick<ToolExecutionPipeline, "prepare" | "dispatch" | "complete">

export interface BridgeTools {
  all(scope: ScopeKey | undefined): readonly ToolDefinition[]
  resolve(name: string, scope: ScopeKey | undefined): ToolDefinition | undefined
  mcpServers(scope: ScopeKey | undefined): readonly string[]
}

export interface BridgeCallPorts {
  readonly pipeline: BridgePipeline
  readonly tools: BridgeTools
  readonly session: Agent["session"]
  readonly agent: Agent
  readonly exec: ToolRunContext
  logContent(dispatch: PtcDispatchLog): Promise<ContentBlock[]>
  imagePath(attachment: ImageAttachmentRef): string | undefined
  writeOutput(index: number, text: string): Promise<string>
  readonly maxTextChars: number
  warn(message: string): void
}

export type BridgeCall = (request: BridgeRequest, signal: AbortSignal) => Promise<BridgeReply>

export function bridgeTools(bindings: ToolBindings, deny: readonly string[]): BridgeTools {
  const reachable = (scope: ScopeKey | undefined): readonly ToolDefinition[] =>
    bindings.bindings(scope).filter((definition) => isToolReachable(definition.name, deny))
  return {
    all: (scope) =>
      [...reachable(scope)].sort((left, right) => left.name.localeCompare(right.name)),
    resolve: (name, scope) =>
      isToolReachable(name, deny) ? bindings.binding(name, scope) : undefined,
    mcpServers: (scope) => mcpServersOf(reachable(scope).map((definition) => definition.name)),
  }
}

export function createBridgeCall(ports: BridgeCallPorts): BridgeCall {
  let sequence = 0
  const scope: ScopeKey = ports.agent
  return async (request, signal) => {
    switch (request.op) {
      case "list":
        return textReply(ports, "list", 0, listText(ports.tools.all(scope)))
      case "schema": {
        const definition = ports.tools.resolve(request.name as string, scope)
        if (definition === undefined) return unknownTool(request.name as string)
        return textReply(ports, definition.name, 0, schemaText(definition))
      }
      case "call":
        return callReply(ports, request.name as string, request.body, scope, signal, () => {
          sequence += 1
          return sequence
        })
    }
  }
}

function unknownTool(name: string): BridgeReply {
  return { ok: false, code: 2, text: `${UNKNOWN_TOOL}: ${name}` }
}

function listText(definitions: readonly ToolDefinition[]): string {
  return definitions
    .map((definition) => {
      const first = definition.description.split("\n")[0]?.trim() ?? ""
      return first === "" ? definition.name : `${definition.name}  ${first}`
    })
    .join("\n")
}

function schemaText(definition: ToolDefinition): string {
  return `${definition.name}\n${definition.description}\n\n${JSON.stringify(definition.parameters, null, 2)}`
}

async function callReply(
  ports: BridgeCallPorts,
  name: string,
  body: string,
  scope: ScopeKey,
  signal: AbortSignal,
  nextSequence: () => number,
): Promise<BridgeReply> {
  if (ports.tools.resolve(name, scope) === undefined) return unknownTool(name)
  const value = parseArguments(body)
  if (value === undefined) {
    return { ok: false, code: 2, text: `the arguments of ${name} must be one JSON value` }
  }
  const index = nextSequence()
  const subCallId = brandString<ToolCallId>(`${String(ports.exec.callId)}:bridge:${index}`)
  ports.session.append("tool/ptc-dispatch-start", {
    rootCallId: ports.exec.rootCallId,
    parentCallId: ports.exec.callId,
    subCallId,
    name,
    arguments: value,
  })
  let result: ToolExecutionResult
  try {
    result = await runPipeline(ports.pipeline, {
      callId: subCallId,
      rootCallId: ports.exec.rootCallId,
      name,
      arguments: value,
      agent: ports.agent,
      parent: { token: ports.exec.token, host: ports.exec.host },
      signal,
    })
  } catch (error) {
    ports.warn(`the tools pipeline failed for ${name}: ${messageOf(error)}`)
    result = failureResult(error)
  }
  const logged = await loggedContent(ports, {
    exec: ports.exec,
    agent: ports.agent,
    subCallId,
    name,
    isError: result.isError,
    content: result.content,
  })
  ports.session.append("tool/ptc-dispatch", {
    rootCallId: ports.exec.rootCallId,
    parentCallId: ports.exec.callId,
    subCallId,
    name,
    arguments: value,
    isError: result.isError,
    content: logged,
    ...(result.meta === undefined ? {} : { meta: result.meta }),
    ...(result.error?.info === undefined ? {} : { error: result.error.info }),
  })
  for (const context of result.additionalContexts ?? []) ports.exec.deferContext(context)
  if (result.concludesTurn === true) ports.exec.concludeTurn()
  const text = bridgeResultText(result.content, { imagePath: ports.imagePath })
  return textReply(ports, name, index, text, result.isError ? 1 : undefined)
}

async function runPipeline(
  pipeline: BridgePipeline,
  input: ToolExecutionInput,
): Promise<ToolExecutionResult> {
  const prepared = await pipeline.prepare(input)
  const outcome = prepared.kind === "dispatch" ? await pipeline.dispatch(prepared.exec) : prepared
  return pipeline.complete(prepared.exec, outcome)
}

async function loggedContent(
  ports: BridgeCallPorts,
  dispatch: PtcDispatchLog,
): Promise<ContentBlock[]> {
  try {
    return await ports.logContent(dispatch)
  } catch (error) {
    const message = messageOf(error)
    ports.warn(`tools/ptc-dispatch-log failed for ${dispatch.name}: ${message}`)
    return [
      {
        type: "text",
        text: `the tool result was not saved to the session log: tools/ptc-dispatch-log failed: ${message}`,
      },
    ]
  }
}

async function textReply(
  ports: BridgeCallPorts,
  label: string,
  index: number,
  text: string,
  code: 1 | undefined = undefined,
): Promise<BridgeReply> {
  const reply = (value: string): BridgeReply =>
    code === undefined ? { ok: true, text: value } : { ok: false, code, text: value }
  if (Array.from(text).length <= ports.maxTextChars) return reply(text)
  let path: string
  try {
    path = await ports.writeOutput(index, text)
  } catch (error) {
    const message = messageOf(error)
    ports.warn(`the long result of ${label} could not be saved: ${message}`)
    return {
      ok: false,
      code: 1,
      text: `the result is too long and could not be saved: ${message}`,
    }
  }
  return reply(cutBridgeText(text, ports.maxTextChars, path))
}

function parseArguments(body: string): unknown {
  if (body.trim() === "") return undefined
  try {
    return JSON.parse(body)
  } catch {
    return undefined
  }
}

function failureResult(error: unknown): ToolExecutionResult {
  const message = messageOf(error)
  return {
    isError: true,
    error: { message },
    content: [{ type: "text", text: `Error: ${message}` }],
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
