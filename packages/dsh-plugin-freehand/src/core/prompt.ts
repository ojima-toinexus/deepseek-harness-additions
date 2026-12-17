import { PROGRESS_PROMPT } from "./progress"
import type {
  ContextBlockInput,
  EnvironmentFacts,
  HarnessFacts,
  InstructionFile,
  PromptInput,
  SandboxMode,
  SkillEntry,
} from "./types"

export const CREATOR_PURPOSE = "You help the user customize DeepSeek Harness itself."

const FIRST_SENTENCE = "You are a coding agent."

function freehandPrompt(creator: boolean): string {
  const purpose = creator ? ` ${CREATOR_PURPOSE}` : ""
  return [
    `${FIRST_SENTENCE}${purpose} You run inside a minimal framework: one loop that sends this conversation to you, executes the tools you call, and appends their results. Nothing else is decided for you. How you approach the task, how you use your context, and so on are all yours to manage. We do not restrict how you complete the task; your goal is to complete it as efficiently and accurately as possible, giving it your best effort.`,
    "",
    "Tool: bash.",
    "",
    "Your editable context is stored in {transcript_path}. The framework writes it after every turn. You can edit it to remove, shorten or reorganize anything; if the file changes, your version is what gets sent next. Good context management should reduce overhead and remove irrelevant information from the context so you can stay more focused and do better work. To view an image, add it as {image_part} to {transcript_path}; you will see it on the next turn.",
    "",
    "After each turn the framework appends one line with the turn number, the current context size, tokens and cost so far, and elapsed time. When the task is done, reply without calling a tool: that reply ends the task, so say what was produced and where.",
    "",
  ].join("\n")
}

export const FREEHAND_PROMPT = freehandPrompt(false)

export const IMAGE_PART =
  'a user or tool item with the block {"type": "image", "path": "/absolute/file.png"}'

export const TRANSCRIPT_RULES =
  'The file holds {"items": [...]}; each item has an "id", a "role" and "content" blocks. An "id" is a label of the item, not its position and not an order. While a command runs, the file does not hold the current turn; its items are kept after your edited items. You can change the content of user and tool items (text, image and file blocks) and remove items. A removed item needs a kept user item next to it or one new user item (with no "id") in its place, and new user items can also go at the end. A user item with a "from" field did not come from the person; it names where it came from, so keep it as it is. Keep every other item as it is and in its order, and remove a tool call only together with its result. If an edit breaks these rules, the framework lists every problem and keeps the previous transcript.'

export const INTERACTIVE_NOTE =
  "\nThis is an interactive session with a person. A reply without a tool call ends your turn and is shown to them; their next message continues the session.\n"

export const PROJECT_FILE_NAMES = [
  "AGENTS.md",
  "CLAUDE.md",
  "AGENTS.local.md",
  "CLAUDE.local.md",
] as const

export function withoutRepeatedText(files: readonly InstructionFile[]): InstructionFile[] {
  const seen = new Set<string>()
  return files.filter((file) => {
    const text = file.text.trim()
    if (seen.has(text)) return false
    seen.add(text)
    return true
  })
}

export function renderPrompt(input: PromptInput): string {
  const prompt = freehandPrompt(input.creator)
    .replaceAll("{transcript_path}", () => input.transcriptPath)
    .replaceAll("{image_part}", () => IMAGE_PART)
  const workingDirectory = `Working directory: ${input.workingDirectory}\n`
  const note = input.interactive ? INTERACTIVE_NOTE : ""
  const progress = input.progressUpdates ? PROGRESS_PROMPT : ""
  return `${prompt}\n${TRANSCRIPT_RULES}\n\n${workingDirectory}${note}${progress}`
}

const SANDBOX_DESCRIPTIONS: Readonly<Record<SandboxMode, string>> = {
  "read-only": "read-only (commands cannot write files, so transcript.json cannot be edited)",
  "workspace-write":
    "workspace-write (commands can write in the workspace and in the folder of transcript.json)",
  "danger-full-access": "danger-full-access (commands run without a sandbox)",
}

export function sandboxDescription(mode: SandboxMode): string {
  return SANDBOX_DESCRIPTIONS[mode]
}

export function contextBlock(input: ContextBlockInput): string {
  const environment = `${environmentLines(input.environment)}\nsandbox: ${sandboxDescription(input.sandbox)}`
  const parts = [`<environment>\n${environment}\n</environment>`]
  if (input.harness !== null) parts.push(harnessPart(input.harness))
  for (const file of input.userInstructions) {
    parts.push(instructionPart(file, "user_instructions", input.maxChars))
  }
  for (const file of input.projectInstructions) {
    parts.push(instructionPart(file, "project_instructions", input.maxChars))
  }
  if (input.skills.length > 0) parts.push(skillsPart(input.skills))
  if (input.bridgeNote !== null) parts.push(input.bridgeNote)
  return `<context>\n${parts.join("\n")}\n</context>\n\n`
}

export const HARNESS_CHECKOUT_UNKNOWN =
  "The DeepSeek Harness implementation checkout is not known in this session."

export const HARNESS_WEB_GUI_UNKNOWN =
  "The DeepSeek Harness Web GUI URL is not known in this session."

export const HARNESS_CHECKOUT_SEPARATE =
  "The checkout location and current working directory are separate values and may differ."

export const HARNESS_WEB_GUI_FACTS = [
  "You are interacting with the user through this DeepSeek Harness Web GUI.",
  'When the user refers to "this page", "this GUI", or "this app" without naming another target, they mean this GUI.',
  "The browser provides no implicit DOM, route, or screenshot context.",
  "The client-plugin HMR receiver is active, but client-plugin changes reload without a refresh only while `pnpm run dev:web` is also running from this same checkout to rebuild their bundles.",
  "Every other change — the apps/web shell and plain packages — requires rebuilding the affected Web artifacts and verifying this existing URL after a page refresh.",
  "Starting another server does not update this GUI.",
  "The apps/web Vite entry builds the shell but is not a standalone application because only dsh web injects window.__DSH_BOOT__.",
] as const

function harnessPart(facts: HarnessFacts): string {
  const lines: string[] = []
  if (facts.checkout === null) {
    lines.push(HARNESS_CHECKOUT_UNKNOWN)
  } else {
    lines.push(
      `Current DeepSeek Harness implementation checkout: ${JSON.stringify(facts.checkout)}.`,
    )
    lines.push(HARNESS_CHECKOUT_SEPARATE)
  }
  if (facts.webGuiUrl === null) {
    lines.push(HARNESS_WEB_GUI_UNKNOWN)
  } else {
    lines.push(`Current DeepSeek Harness Web GUI URL: ${JSON.stringify(facts.webGuiUrl)}.`)
    lines.push(...HARNESS_WEB_GUI_FACTS)
  }
  return `<harness>\n${lines.join("\n")}\n</harness>`
}

export function instructionDirectories(cwd: string, gitRoot: string | null): string[] {
  const start = withoutTrailingSlash(cwd)
  const root = gitRoot === null ? start : withoutTrailingSlash(gitRoot)
  const directories = [start]
  for (let parent = parentOf(start); parent !== null; parent = parentOf(parent)) {
    if (isWithin(parent, root)) directories.push(parent)
  }
  return directories.reverse()
}

function environmentLines(facts: EnvironmentFacts): string {
  const lines = [
    `cwd: ${facts.cwd}`,
    `os: ${facts.os} (${facts.machine})`,
    `shell: ${facts.shell} (commands run in ${facts.commandShell})`,
    `date: ${facts.date}`,
  ]
  if (facts.gitRoot !== null) lines.push(`git repository: ${facts.gitRoot}`)
  return lines.join("\n")
}

export const SKILLS_INTRO =
  "Instructions the person keeps for particular kinds of task, one file each. Read a file when your task matches its description."

const SKILL_DESCRIPTION_MAX_CHARS = 500

function skillsPart(skills: readonly SkillEntry[]): string {
  const rows = skills.map((skill) => {
    const description = Array.from(skill.description.split(/\s+/).filter(Boolean).join(" "))
      .slice(0, SKILL_DESCRIPTION_MAX_CHARS)
      .join("")
    return `- ${skill.name}: ${description} (${skill.path})`
  })
  return `<skills>\n${SKILLS_INTRO}\n${rows.join("\n")}\n</skills>`
}

function instructionPart(file: InstructionFile, tag: string, maxChars: number): string {
  const characters = Array.from(file.text)
  const text =
    characters.length > maxChars
      ? `${characters.slice(0, maxChars).join("")}\n…[truncated; full file: ${file.path}]`
      : file.text
  return `<${tag} path="${file.path}">\n${text.trim()}\n</${tag}>`
}

function withoutTrailingSlash(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, "") : path
}

function parentOf(path: string): string | null {
  if (path === "/") return null
  const index = path.lastIndexOf("/")
  return index <= 0 ? "/" : path.slice(0, index)
}

function isWithin(path: string, root: string): boolean {
  return path === root || path.startsWith(root === "/" ? "/" : `${root}/`)
}
