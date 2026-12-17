import z from "@deepseek-ai/schemastery"
import { MAX_TIMEOUT_SECONDS, MIN_TIMEOUT_SECONDS } from "./core/bash-output"
import type { ModelPrice } from "./core/types"

const price = (field: string) =>
  z.number().min(0).required().description(`USD per million ${field} tokens.`)

export const BridgeConfig = z.object({
  enabled: z
    .boolean()
    .default(true)
    .description("Let bash reach other tools through the freehand-tools command."),
  deny: z
    .array(z.string())
    .default(["bash", "pwsh", "run_code"])
    .description(
      "Tool name patterns the bridge never offers. A * stands for any part of the name. These tools cannot work through the bridge, so they are refused.",
    ),
  maxRequestBytes: z
    .natural()
    .min(1024)
    .default(1000000)
    .description("Larger arguments JSON is refused."),
  maxTextChars: z
    .natural()
    .min(1024)
    .default(400000)
    .description("A longer result is saved to a file and its path is printed."),
  maxQueuePerCall: z
    .natural()
    .default(8)
    .description("Bridged calls that may wait behind the running one in the same bash command."),
  maxConnections: z
    .natural()
    .min(1)
    .default(16)
    .description("Loopback connections the bridge keeps open at once. More are refused."),
  requestTimeoutMs: z
    .natural()
    .min(1000)
    .default(30000)
    .description("Milliseconds a connection may stay idle before a request is complete."),
})

export interface BridgeOptions {
  readonly enabled: boolean
  readonly deny: readonly string[]
  readonly maxRequestBytes: number
  readonly maxTextChars: number
  readonly maxQueuePerCall: number
  readonly maxConnections: number
  readonly requestTimeoutMs: number
}

export const CleanupConfig = z.object({
  enabled: z
    .boolean()
    .default(true)
    .description("Remove old files under the freehand home at startup and on a timer."),
  outputMaxAgeDays: z
    .natural()
    .min(1)
    .default(30)
    .description("Output files older than this many days are removed, as Freehand's gc does."),
  maxOutputBytes: z
    .natural()
    .min(1)
    .default(2000000000)
    .description(
      "When the output files of existing sessions use more than this, the oldest go first.",
    ),
  intervalMinutes: z
    .natural()
    .min(1)
    .default(360)
    .description("How often the cleanup runs after the startup sweep."),
})

export interface CleanupOptions {
  readonly enabled: boolean
  readonly outputMaxAgeDays: number
  readonly maxOutputBytes: number
  readonly intervalMinutes: number
}

export const Config = z.object({
  bashTimeoutSeconds: z
    .natural()
    .min(MIN_TIMEOUT_SECONDS)
    .max(MAX_TIMEOUT_SECONDS)
    .default(120)
    .description("Seconds a bash command may run when the model gives no timeout_s."),
  toolOutputMaxChars: z
    .natural()
    .min(1)
    .default(40000)
    .description("Longer bash output is cut in the middle; the full output is saved to a file."),
  outputReadMaxBytes: z
    .natural()
    .min(1024)
    .default(4000000)
    .description("Bytes of bash output read into memory; longer output is read from its file."),
  instructionMaxChars: z
    .natural()
    .min(1)
    .default(40000)
    .description("Longer AGENTS.md files are cut in the first message."),
  progressUpdates: z
    .boolean()
    .default(true)
    .description(
      "Add Freehand's progress section to the system prompt and remind the model when it has told the person nothing for a while.",
    ),
  prices: z
    .dict(
      z.object({
        input: price("uncached input"),
        cacheRead: price("cache read"),
        cacheWrite: price("cache write"),
        output: price("output"),
      }),
    )
    .default({})
    .description(
      "Prices keyed by provider/model. They win over the built-in table. A call of a model with no price hides the cost.",
    ),
  droppedReminderSources: z
    .array(z.string())
    .default(["repeat-tool-reminder", "skill-catalog", "tool-jobs", "subagent-settled"])
    .description("Source kinds of host reminders that freehand agents do not receive."),
  bridge: BridgeConfig.default(BridgeConfig({})).description(
    "The freehand-tools command that reaches the other tools from bash.",
  ),
  cleanup: CleanupConfig.default(CleanupConfig({})).description(
    "Removal of session folders and old outputs under the freehand home.",
  ),
})

export const AgentConfig = z.object({
  creator: z
    .boolean()
    .default(false)
    .description("Run the Creator variant: the harness purpose and the harness facts."),
  freehand: Config.default(Config({})).description("The freehand settings of the preset."),
})

export interface AgentOptions {
  readonly creator: boolean
  readonly freehand: FreehandConfig
}

export interface FreehandConfig {
  readonly bashTimeoutSeconds: number
  readonly toolOutputMaxChars: number
  readonly outputReadMaxBytes: number
  readonly instructionMaxChars: number
  readonly progressUpdates: boolean
  readonly prices: Readonly<Record<string, ModelPrice>>
  readonly droppedReminderSources: readonly string[]
  readonly bridge: BridgeOptions
  readonly cleanup: CleanupOptions
}
