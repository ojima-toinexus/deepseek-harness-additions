import type { Agent } from "@deepseek-ai/dsh-agent"
import type { ImageAttachmentRef } from "@deepseek-ai/dsh-attachment"
import type { ContentBlock } from "@deepseek-ai/dsh-llm"
import type { ScopeKey } from "@deepseek-ai/dsh-scope"
import type { PtcDispatchLog } from "@deepseek-ai/dsh-tool-registry-ptc"
import type { ToolRunContext } from "@deepseek-ai/dsh-tools"
import type { BridgeOptions } from "../config"
import { bridgeNote } from "../core/bridge-note"
import { sessionPaths } from "../core/files"
import { installBridgeScript } from "./bridge-cli"
import {
  type BridgePipeline,
  type BridgeTools,
  bridgeTools,
  createBridgeCall,
} from "./bridge-dispatch"
import { type BridgeCloseReport, startBridgeServer } from "./bridge-server"
import { mintTicket } from "./bridge-ticket"
import type { OwnFiles } from "./own-files"
import type { ToolBindings } from "./registry"

export interface BridgePorts {
  readonly root: string
  readonly own: OwnFiles
  readonly bindings: ToolBindings
  readonly pipeline: BridgePipeline
  readonly config: BridgeOptions
  now(): number
  imagePath(attachment: ImageAttachmentRef): string | undefined
  logContent(agent: Agent, dispatch: PtcDispatchLog): Promise<ContentBlock[]>
  withInitiator<T>(agent: Agent, operation: () => T): T
  warn(message: string): void
}

export interface BridgeCallHandle {
  readonly env: Record<string, string>
  close(deadline: number): Promise<BridgeCloseReport>
}

export interface Bridge {
  note(scope: ScopeKey | undefined): string | null
  open(agent: Agent, exec: ToolRunContext): Promise<BridgeCallHandle>
}

export async function createBridge(ports: BridgePorts): Promise<Bridge> {
  const script = await installBridgeScript(ports.own, ports.root)
  const parentPath = process.env.PATH
  const path =
    parentPath === undefined || parentPath === ""
      ? script.directory
      : `${script.directory}:${parentPath}`
  const reachable: BridgeTools = bridgeTools(ports.bindings, ports.config.deny)
  return {
    note: (scope) => {
      if (reachable.all(scope).length === 0) return null
      return bridgeNote(reachable.mcpServers(scope))
    },
    open: async (agent, exec) => {
      const ticket = mintTicket()
      const paths = sessionPaths(ports.root, agent.session.id)
      const call = createBridgeCall({
        pipeline: ports.pipeline,
        tools: reachable,
        session: agent.session,
        agent,
        exec,
        logContent: (dispatch) => ports.logContent(agent, dispatch),
        imagePath: (attachment) => ports.imagePath(attachment),
        writeOutput: async (index, text) => {
          const outputPath = paths.output(`${exec.callId}-bridge-${index}`)
          await ports.own.write(outputPath, text)
          return outputPath
        },
        maxTextChars: ports.config.maxTextChars,
        warn: (message) => ports.warn(message),
      })
      const server = await startBridgeServer({
        ticket,
        maxRequestBytes: ports.config.maxRequestBytes,
        maxQueue: ports.config.maxQueuePerCall,
        maxConnections: ports.config.maxConnections,
        requestTimeoutMs: ports.config.requestTimeoutMs,
        now: ports.now,
        handle: (request, signal) => ports.withInitiator(agent, () => call(request, signal)),
      })
      return {
        env: {
          FREEHAND_TOOLS_URL: server.url,
          FREEHAND_TOOLS_TICKET: ticket,
          PATH: path,
        },
        close: (deadline) => server.close(deadline),
      }
    },
  }
}
