import type { PresetDefinition } from "@deepseek-ai/dsh-agent-preset-registry"
import type { AgentOptions, FreehandConfig } from "./config"

export const PRESET_ID = "freehand"

export const CREATOR_PRESET_ID = "freehand-creator"

export const AGENT_ENTRY = "@loutres/dsh-plugin-freehand/agent"

const PACKAGED_SKILLS_DIRECTORY =
  "process.getBuiltinModule('node:path').join(process.getBuiltinModule('node:path').dirname(process.getBuiltinModule('node:module').createRequire(baseUrl).resolve('@deepseek-ai/dsh-agent-preset/package.json')), 'skills')"

const FREEHAND_ORDER = 90

const CREATOR_ORDER = 91

const FREEHAND_DESCRIPTION =
  "One bash tool, a short prompt, and a context the model edits as a transcript.json file."

const CREATOR_DESCRIPTION =
  "One bash tool and an editable context, with the tools and the facts for working on DeepSeek Harness itself."

export interface PresetOptions {
  readonly profileContext: boolean
}

const DEFAULT_OPTIONS: PresetOptions = { profileContext: false }

export function presetDefinition(
  config: FreehandConfig,
  options: PresetOptions = DEFAULT_OPTIONS,
): PresetDefinition {
  return {
    id: PRESET_ID,
    name: "Freehand",
    description: FREEHAND_DESCRIPTION,
    order: FREEHAND_ORDER,
    plugins: presetPlugins(config, options, false),
  }
}

export function creatorPresetDefinition(
  config: FreehandConfig,
  options: PresetOptions = DEFAULT_OPTIONS,
): PresetDefinition {
  return {
    id: CREATOR_PRESET_ID,
    name: "Freehand Creator",
    description: CREATOR_DESCRIPTION,
    order: CREATOR_ORDER,
    plugins: presetPlugins(config, options, true),
  }
}

function presetPlugins(
  config: FreehandConfig,
  options: PresetOptions,
  creator: boolean,
): PresetDefinition["plugins"] {
  return [
    { id: "agent", name: AGENT_ENTRY, config: agentOptions(config, creator) },
    {
      id: "tool-fs",
      name: "@deepseek-ai/dsh-tool-fs",
      config: { applyPatch: false },
    },
    {
      id: "tool-fs-search",
      name: "@deepseek-ai/dsh-tool-fs-search",
      config: { sampleOverCapGlobResults: false },
    },
    { id: "tool-jobs", name: "@deepseek-ai/dsh-tool-jobs" },
    { id: "tool-schedule", name: "@deepseek-ai/dsh-tool-schedule" },
    {
      id: "skill-filesystem",
      name: "@deepseek-ai/dsh-skill-filesystem",
      config: { customSkillDirs: [{ __jsExpr: PACKAGED_SKILLS_DIRECTORY }] },
    },
    { id: "tool-skill", name: "@deepseek-ai/dsh-tool-skill" },
    { id: "command-goal", name: "@deepseek-ai/dsh-command-goal" },
    { id: "tool-goal", name: "@deepseek-ai/dsh-tool-goal" },
    {
      id: "compaction",
      name: "cordis:group",
      group: true,
      isolate: { compaction: true },
      config: [
        {
          id: "compaction-basic",
          name: "@deepseek-ai/dsh-compaction-basic",
          config: { auto: false },
        },
        { id: "command-compact", name: "@deepseek-ai/dsh-command-compact" },
      ],
    },
    {
      id: "delegation",
      name: "cordis:group",
      group: true,
      isolate: { workflowEngine: true },
      config: [
        {
          id: "tool-subagent-control",
          name: "@deepseek-ai/dsh-tool-subagent-control",
          config: { interrupt: false },
        },
        {
          id: "tool-subagent",
          name: "@deepseek-ai/dsh-tool-subagent",
          config: {
            provider: "spawn",
            toolName: "subagent",
            modelSelection: true,
            modelDiscovery: true,
          },
        },
        {
          id: "tool-subagent-fork",
          name: "@deepseek-ai/dsh-tool-subagent",
          config: { provider: "fork", toolName: "subagent_fork" },
        },
        {
          id: "workflow-ptc",
          name: "@deepseek-ai/dsh-workflow-ptc",
          config: { provider: "spawn" },
        },
        { id: "tool-workflow", name: "@deepseek-ai/dsh-tool-workflow" },
      ],
    },
    { id: "tool-ask-user", name: "@deepseek-ai/dsh-tool-ask-user" },
    {
      id: "tool-todo",
      name: "@deepseek-ai/dsh-tool-todo",
      config: { allowParallelInProgress: true },
    },
    {
      id: "tool-web",
      name: "@deepseek-ai/dsh-tool-web",
      config: { fetch: true, searchTimeoutMs: 60000 },
    },
    ...(creator ? [{ id: "tool-cordis", name: "@deepseek-ai/dsh-tool-cordis" }] : []),
    { id: "present", name: "@deepseek-ai/dsh-tool-present" },
    { id: "tool-document", name: "@deepseek-ai/dsh-tool-document" },
    {
      id: "tool-plugin-manager",
      name: "@deepseek-ai/dsh-plugin-manager/tools",
      disabled: !options.profileContext,
    },
    {
      id: "tool-plugin-market",
      name: "@deepseek-ai/dsh-plugin-market/tools",
      disabled: creator ? !options.profileContext : true,
    },
  ]
}

function agentOptions(config: FreehandConfig, creator: boolean): AgentOptions {
  return { creator, freehand: config }
}
