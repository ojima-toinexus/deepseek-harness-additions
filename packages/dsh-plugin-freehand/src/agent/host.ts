import { readFile, stat } from "node:fs/promises"
import { constants, machine, release, type } from "node:os"
import { basename } from "node:path"
import type { EnvironmentFacts } from "../core/types"
import type { Clock } from "./command"
import { type OwnFiles, ownFiles } from "./own-files"

export interface HostFiles {
  readBytes(path: string): Promise<Uint8Array>
  exists(path: string): Promise<boolean>
  isFile(path: string): Promise<boolean>
  fileText(path: string): Promise<string | null>
}

export interface HostPorts {
  readonly root: string
  readonly userInstructionPaths: readonly string[]
  readonly files: HostFiles
  readonly own: OwnFiles
  readonly clock: Clock
  signalNumber(name: NodeJS.Signals): number
  environment(cwd: string, gitRoot: string | null): EnvironmentFacts
}

export function nodeHost(root: string, userInstructionPaths: readonly string[]): HostPorts {
  return {
    root,
    userInstructionPaths,
    files: nodeFiles,
    own: ownFiles(root),
    clock: {
      now: () => Date.now(),
      after: (ms, fire) => {
        const timer = setTimeout(fire, ms)
        return () => clearTimeout(timer)
      },
    },
    signalNumber: (name) => constants.signals[name],
    environment: (cwd, gitRoot) => ({
      cwd,
      os: `${type()} ${release()}`,
      machine: machine(),
      shell: basename(process.env.SHELL ?? "sh"),
      commandShell: "bash -c",
      date: localDate(new Date()),
      gitRoot,
    }),
  }
}

const nodeFiles: HostFiles = {
  readBytes: async (path) => new Uint8Array(await readFile(path)),
  exists: async (path) => {
    try {
      await stat(path)
      return true
    } catch (error) {
      if (isMissing(error)) return false
      throw error
    }
  },
  isFile: async (path) => {
    try {
      return (await stat(path)).isFile()
    } catch (error) {
      if (isMissing(error)) return false
      throw error
    }
  },
  fileText: async (path) => {
    try {
      if (!(await stat(path)).isFile()) return null
      return await readFile(path, "utf8")
    } catch (error) {
      if (isMissing(error)) return null
      throw error
    }
  },
}

function isMissing(error: unknown): boolean {
  const code = (error as { code?: unknown }).code
  return code === "ENOENT" || code === "ENOTDIR"
}

function localDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
