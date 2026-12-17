import {
  contextBlock,
  instructionDirectories,
  PROJECT_FILE_NAMES,
  withoutRepeatedText,
} from "../core/prompt"
import type {
  EnvironmentFacts,
  HarnessFacts,
  InstructionFile,
  SandboxMode,
  SkillEntry,
  SkillListing,
} from "../core/types"

export interface ContextPorts {
  readonly userInstructionPaths: readonly string[]
  fileText(path: string): Promise<string | null>
  exists(path: string): Promise<boolean>
  isFile(path: string): Promise<boolean>
  skills(): Promise<SkillListing[]>
  environment(cwd: string, gitRoot: string | null): EnvironmentFacts
  bridgeNote(): string | null
  harness(): HarnessFacts | null
}

export async function gatherContextBlock(
  ports: ContextPorts,
  cwd: string,
  sandbox: SandboxMode,
  maxChars: number,
): Promise<string> {
  const gitRoot = await findGitRoot(ports, cwd)
  const projectInstructions: InstructionFile[] = []
  for (const directory of instructionDirectories(cwd, gitRoot)) {
    const paths = PROJECT_FILE_NAMES.map((name) => joinPath(directory, name))
    projectInstructions.push(...withoutRepeatedText(await instructionFiles(ports, paths)))
  }
  return contextBlock({
    environment: ports.environment(cwd, gitRoot),
    sandbox,
    userInstructions: withoutRepeatedText(
      await instructionFiles(ports, ports.userInstructionPaths),
    ),
    projectInstructions,
    skills: await skillEntries(ports),
    bridgeNote: ports.bridgeNote(),
    harness: ports.harness(),
    maxChars,
  })
}

async function skillEntries(ports: ContextPorts): Promise<SkillEntry[]> {
  const entries: SkillEntry[] = []
  for (const skill of await ports.skills()) {
    if (!skill.modelInvocable || skill.path === undefined || !(await ports.isFile(skill.path))) {
      continue
    }
    entries.push({ name: skill.name, description: skill.description, path: skill.path })
  }
  return entries
}

async function findGitRoot(ports: ContextPorts, cwd: string): Promise<string | null> {
  for (let directory: string | null = cwd; directory !== null; directory = parentOf(directory)) {
    if (await ports.exists(joinPath(directory, ".git"))) return directory
  }
  return null
}

async function instructionFiles(
  ports: ContextPorts,
  paths: readonly string[],
): Promise<InstructionFile[]> {
  const files: InstructionFile[] = []
  for (const path of paths) {
    const text = await ports.fileText(path)
    if (text !== null) files.push({ path, text })
  }
  return files
}

function joinPath(directory: string, name: string): string {
  return directory === "/" ? `/${name}` : `${directory}/${name}`
}

function parentOf(path: string): string | null {
  if (path === "/") return null
  const index = path.lastIndexOf("/")
  return index <= 0 ? "/" : path.slice(0, index)
}
