import type {
  FileBlock,
  ImageBlock,
  MessageRoleMap,
  TextBlock,
  TokenUsage,
} from "@deepseek-ai/dsh-llm"

export type NodeKind = keyof MessageRoleMap

export type SurfaceNode = {
  [Kind in NodeKind]: {
    readonly seq: number
    readonly kind: Kind
    readonly message: MessageRoleMap[Kind]
  }
}[NodeKind]

export type ItemRole = "user" | "assistant" | "tool" | "developer"

export interface TextItemBlock {
  type: "text"
  text: string
}

export interface ReasoningItemBlock {
  type: "reasoning"
  text: string
}

export interface ImageRefItemBlock {
  type: "image"
  ref: string
}

export interface ImagePathItemBlock {
  type: "image"
  path: string
}

export interface FileRefItemBlock {
  type: "file"
  ref: string
}

export interface ToolCallItemBlock {
  type: "tool-call"
  id: string
  name: string
  arguments: string
}

export interface ToolAdditionItemBlock {
  type: "tool-addition"
  toolName: string
}

export interface ToolRemovalItemBlock {
  type: "tool-removal"
  toolName: string
}

export type WrittenBlock =
  | TextItemBlock
  | ReasoningItemBlock
  | ImageRefItemBlock
  | FileRefItemBlock
  | ToolCallItemBlock
  | ToolAdditionItemBlock
  | ToolRemovalItemBlock

export type EditedBlock = WrittenBlock | ImagePathItemBlock

export type TranscriptItem<Block = WrittenBlock> =
  | { id: number; role: "user"; from?: string; content: Block[] }
  | { id: number; role: "assistant" | "developer"; content: Block[] }
  | { id: number; role: "tool"; toolCallId: string; content: Block[] }

export interface TranscriptDocument {
  items: TranscriptItem[]
}

export type EditedItem =
  | { id: number | null; role: "user"; from?: string; content: EditedBlock[] }
  | { id: number | null; role: "assistant" | "developer"; content: EditedBlock[] }
  | { id: number | null; role: "tool"; toolCallId: string; content: EditedBlock[] }

export type TranscriptParseResult =
  | { ok: true; items: EditedItem[] }
  | { ok: false; reason: string }

export interface ImageFromPath {
  type: "image-from-path"
  path: string
}

export type PlannedBlock = TextBlock | ImageBlock | FileBlock | ImageFromPath

export type ResolvedBlock = TextBlock | ImageBlock | FileBlock

export type EditOperation =
  | {
      kind: "replace-tool-result"
      seq: number
      content: PlannedBlock[]
    }
  | {
      kind: "replace-user"
      startSeq: number
      endSeq: number
      shadowedSeqs: number[]
      content: PlannedBlock[]
    }
  | {
      kind: "append-user"
      content: PlannedBlock[]
    }

export type ResolvedOperation =
  | {
      kind: "replace-tool-result"
      seq: number
      content: ResolvedBlock[]
    }
  | {
      kind: "replace-user"
      startSeq: number
      endSeq: number
      shadowedSeqs: number[]
      content: ResolvedBlock[]
    }
  | {
      kind: "append-user"
      content: ResolvedBlock[]
    }

export interface ResolvedEdit {
  operations: ResolvedOperation[]
  counts: ItemCounts
}

export interface ItemCounts {
  before: number
  after: number
}

export interface EditPlan {
  operations: EditOperation[]
  counts: ItemCounts
}

export type EditPlanResult = { ok: true; plan: EditPlan } | { ok: false; reason: string }

export interface ModelPrice {
  input: number
  cacheRead: number
  cacheWrite: number
  output: number
}

export type PriceTable = Readonly<Record<string, ModelPrice>>

export interface ModelRoute {
  provider: string
  model: string
}

export interface RouteTokens {
  inputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  outputTokens: number
}

export interface RouteUsage {
  provider: string
  model: string
  bands: Record<string, RouteTokens>
}

export interface UsageState {
  modelCalls: number
  lastContextTokens: number
  lastRoute: ModelRoute | null
  startedAt: number | null
  byRoute: Record<string, RouteUsage>
}

export type UsageEvent =
  | { kind: "turn-start"; time: number }
  | { kind: "model-call"; route: ModelRoute; usage: TokenUsage | null }

export interface MeterTotals {
  modelCalls: number
  inputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  outputTokens: number
  lastContextTokens: number
  costUsd: number | null
}

export interface StatusLineInput {
  turn: number
  contextTokens: number
  contextWindow: number | null
  totalInputTokens: number
  cachedTokens: number
  outputTokens: number
  costUsd: number | null
  elapsedMs: number
}

export type BashOutcome =
  | { kind: "exited"; exitCode: number; durationMs: number }
  | { kind: "timed-out"; timeoutSeconds: number }

export type BashStatus =
  | { kind: "exited"; exitCode: number; durationMs: number; cwd: string }
  | { kind: "timed-out"; timeoutSeconds: number; cwd: string }
  | { kind: "not-run" }

export const BASH_TOOL_NAME = "bash"

export const BASH_META_KIND = "freehand-bash"

export const BASH_META_VERSION = 1

export type BashMeta = {
  kind: typeof BASH_META_KIND
  version: typeof BASH_META_VERSION
  status: BashStatus
  notes: string[]
}

export interface ShownOutputInput {
  output: string
  maxChars: number
  fullOutputPath: string | null
}

export interface BashArguments {
  command: string
  timeoutSeconds: number
}

export type BashArgumentsResult =
  | { ok: true; arguments: BashArguments }
  | { ok: false; error: string }

export interface PromptInput {
  transcriptPath: string
  interactive: boolean
  progressUpdates: boolean
  workingDirectory: string
  creator: boolean
}

export interface HarnessFacts {
  checkout: string | null
  webGuiUrl: string | null
}

export type SandboxMode = "read-only" | "workspace-write" | "danger-full-access"

export interface EnvironmentFacts {
  cwd: string
  os: string
  machine: string
  shell: string
  commandShell: string
  date: string
  gitRoot: string | null
}

export interface InstructionFile {
  path: string
  text: string
}

export interface SkillListing {
  name: string
  description: string
  path: string | undefined
  modelInvocable: boolean
}

export interface SkillEntry {
  name: string
  description: string
  path: string
}

export interface ContextBlockInput {
  environment: EnvironmentFacts
  sandbox: SandboxMode
  userInstructions: InstructionFile[]
  projectInstructions: InstructionFile[]
  skills: SkillEntry[]
  bridgeNote: string | null
  harness: HarnessFacts | null
  maxChars: number
}

export type ImageMediaType = "image/png" | "image/jpeg" | "image/gif" | "image/webp"

export interface WrittenState {
  readonly sha256: string
  readonly seqs: readonly number[]
}

export interface SessionPaths {
  directory: string
  transcript: string
  state: string
  output(callId: string): string
}
