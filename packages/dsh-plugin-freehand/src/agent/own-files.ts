import { randomUUID } from "node:crypto"
import {
  chmod,
  constants,
  copyFile,
  lstat,
  mkdir,
  open,
  readdir,
  rename,
  rm,
} from "node:fs/promises"
import { basename, dirname, join, relative, sep } from "node:path"

const DIRECTORY_MODE = 0o700
const FILE_MODE = 0o600
const EXECUTABLE_MODE = 0o700
const READ_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
const CREATE_FLAGS =
  constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW

export class UnsafePathError extends Error {}

export type OwnFileRead =
  | { kind: "missing" }
  | { kind: "text"; text: string }
  | { kind: "refused"; reason: string }

export type OwnEntry =
  | {
      readonly kind: "file"
      readonly name: string
      readonly path: string
      readonly size: number
      readonly modified: number
    }
  | { readonly kind: "directory"; readonly name: string; readonly path: string }
  | { readonly kind: "other"; readonly name: string; readonly path: string }

export interface OwnFiles {
  read(path: string): Promise<OwnFileRead>
  write(path: string, text: string): Promise<void>
  writeExecutable(path: string, text: string): Promise<void>
  copy(from: string, to: string): Promise<void>
  size(path: string): Promise<number>
  readRange(path: string, start: number, length: number): Promise<string>
  list(directory: string): Promise<OwnEntry[]>
  remove(path: string): Promise<void>
}

type DirectoryCheck = { kind: "plain" } | { kind: "missing" } | { kind: "refused"; reason: string }

export function ownFiles(root: string): OwnFiles {
  const directoriesOf = (path: string): string[] => {
    const rest = relative(root, dirname(path))
    if (rest.startsWith("..") || rest.startsWith(sep) || path === root) {
      throw new UnsafePathError(`freehand: ${path} is outside ${root}`)
    }
    const directories = [root]
    for (const part of rest === "" ? [] : rest.split(sep)) {
      directories.push(join(directories.at(-1) as string, part))
    }
    return directories
  }

  const ensureDirectories = async (path: string): Promise<void> => {
    for (const directory of directoriesOf(path)) {
      await mkdir(directory, { mode: DIRECTORY_MODE, recursive: true })
      const check = await checkDirectory(directory)
      if (check.kind !== "plain")
        throw new UnsafePathError(`freehand: ${directory} is not a plain directory`)
      await chmod(directory, DIRECTORY_MODE)
    }
  }

  const checkDirectories = async (path: string): Promise<DirectoryCheck> => {
    for (const directory of directoriesOf(path)) {
      const check = await checkDirectory(directory)
      if (check.kind !== "plain") return check
    }
    return { kind: "plain" }
  }

  const placeFile = async (path: string, fill: (temporary: string) => Promise<void>) => {
    await ensureDirectories(path)
    const temporary = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`)
    try {
      await fill(temporary)
      await rename(temporary, path)
    } catch (error) {
      await rm(temporary, { force: true })
      throw error
    }
  }

  const checkPlainDirectory = async (directory: string): Promise<DirectoryCheck> => {
    const parents = await checkDirectories(join(directory, "entry"))
    if (parents.kind !== "plain") return parents
    return checkDirectory(directory)
  }

  const openOwn = async (path: string) => {
    const check = await checkDirectories(path)
    if (check.kind !== "plain")
      throw new UnsafePathError(`freehand: ${path} cannot be opened safely`)
    return open(path, READ_FLAGS)
  }

  return {
    read: async (path) => {
      const check = await checkDirectories(path)
      if (check.kind !== "plain") return check
      let handle: Awaited<ReturnType<typeof open>>
      try {
        handle = await open(path, READ_FLAGS)
      } catch (error) {
        const code = codeOf(error)
        if (code === "ENOENT") return { kind: "missing" }
        if (code === "ELOOP")
          return { kind: "refused", reason: `${basename(path)} is a symbolic link` }
        throw error
      }
      try {
        if (!(await handle.stat()).isFile()) {
          return { kind: "refused", reason: `${basename(path)} is not a regular file` }
        }
        return { kind: "text", text: await handle.readFile("utf8") }
      } finally {
        await handle.close()
      }
    },
    write: (path, text) =>
      placeFile(path, async (temporary) => {
        const handle = await open(temporary, CREATE_FLAGS, FILE_MODE)
        try {
          await handle.writeFile(text, "utf8")
        } finally {
          await handle.close()
        }
      }),
    writeExecutable: (path, text) =>
      placeFile(path, async (temporary) => {
        const handle = await open(temporary, CREATE_FLAGS, EXECUTABLE_MODE)
        try {
          await handle.writeFile(text, "utf8")
        } finally {
          await handle.close()
        }
        await chmod(temporary, EXECUTABLE_MODE)
      }),
    copy: (from, to) =>
      placeFile(to, async (temporary) => {
        await copyFile(from, temporary, constants.COPYFILE_EXCL)
        await chmod(temporary, FILE_MODE)
      }),
    size: async (path) => {
      const handle = await openOwn(path)
      try {
        return (await handle.stat()).size
      } finally {
        await handle.close()
      }
    },
    readRange: async (path, start, length) => {
      const handle = await openOwn(path)
      try {
        const buffer = Buffer.alloc(length)
        const { bytesRead } = await handle.read(buffer, 0, length, start)
        return buffer.subarray(0, bytesRead).toString("utf8")
      } finally {
        await handle.close()
      }
    },
    list: async (directory) => {
      const check = await checkPlainDirectory(directory)
      if (check.kind === "missing") return []
      if (check.kind !== "plain")
        throw new UnsafePathError(`freehand: ${directory} cannot be listed safely`)
      const names = await readdir(directory)
      const entries: OwnEntry[] = []
      for (const name of names) {
        const path = join(directory, name)
        const entry = await entryOf(path, name)
        if (entry !== null) entries.push(entry)
      }
      return entries.sort((left, right) => left.name.localeCompare(right.name))
    },
    remove: async (path) => {
      const check = await checkDirectories(path)
      if (check.kind === "missing") return
      if (check.kind !== "plain")
        throw new UnsafePathError(`freehand: ${path} cannot be removed safely`)
      await removeTree(path)
    },
  }
}

async function entryOf(path: string, name: string): Promise<OwnEntry | null> {
  let info: Awaited<ReturnType<typeof lstat>>
  try {
    info = await lstat(path)
  } catch (error) {
    if (codeOf(error) === "ENOENT") return null
    throw error
  }
  if (info.isSymbolicLink()) return { kind: "other", name, path }
  if (info.isDirectory()) return { kind: "directory", name, path }
  if (!info.isFile()) return { kind: "other", name, path }
  return { kind: "file", name, path, size: info.size, modified: info.mtimeMs }
}

async function removeTree(path: string): Promise<void> {
  let info: Awaited<ReturnType<typeof lstat>>
  try {
    info = await lstat(path)
  } catch (error) {
    if (codeOf(error) === "ENOENT") return
    throw error
  }
  if (info.isDirectory()) {
    for (const name of await readdir(path)) await removeTree(join(path, name))
    await rm(path, { recursive: true, force: true })
    return
  }
  await rm(path, { force: true })
}

async function checkDirectory(directory: string): Promise<DirectoryCheck> {
  try {
    const info = await lstat(directory)
    return info.isDirectory() && !info.isSymbolicLink()
      ? { kind: "plain" }
      : { kind: "refused", reason: `${directory} is not a plain directory` }
  } catch (error) {
    if (codeOf(error) === "ENOENT") return { kind: "missing" }
    throw error
  }
}

function codeOf(error: unknown): unknown {
  return (error as { code?: unknown }).code
}
