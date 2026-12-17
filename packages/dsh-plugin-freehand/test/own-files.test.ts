import { execFileSync } from "node:child_process"
import { lstat, mkdir, mkdtemp, readFile, stat, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { beforeEach, describe, expect, it } from "vitest"
import { ownFiles, UnsafePathError } from "../src/agent/own-files"

let base: string
let root: string

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "freehand-own-"))
  root = join(base, "freehand")
})

function modeOf(info: { mode: number }): number {
  return info.mode & 0o777
}

describe("own files", () => {
  it("writes a file with mode 0600 in directories with mode 0700", async () => {
    const files = ownFiles(root)
    await files.write(join(root, "s1", "transcript.json"), "hello")
    expect(await readFile(join(root, "s1", "transcript.json"), "utf8")).toBe("hello")
    expect(modeOf(await stat(join(root, "s1", "transcript.json")))).toBe(0o600)
    expect(modeOf(await stat(join(root, "s1")))).toBe(0o700)
    expect(modeOf(await stat(root))).toBe(0o700)
  })

  it("closes up a directory that was created open before", async () => {
    await mkdir(join(root, "s1"), { recursive: true, mode: 0o755 })
    await ownFiles(root).write(join(root, "s1", "transcript.json"), "x")
    expect(modeOf(await stat(join(root, "s1")))).toBe(0o700)
  })

  it("replaces a symbolic link with the file and leaves its target alone", async () => {
    const victim = join(base, "victim.txt")
    await writeFile(victim, "keep me")
    await mkdir(join(root, "s1"), { recursive: true })
    await symlink(victim, join(root, "s1", "transcript.json"))
    await ownFiles(root).write(join(root, "s1", "transcript.json"), "new")
    expect(await readFile(victim, "utf8")).toBe("keep me")
    expect((await lstat(join(root, "s1", "transcript.json"))).isFile()).toBe(true)
  })

  it("refuses to write when a directory on the way is a symbolic link", async () => {
    const elsewhere = join(base, "elsewhere")
    await mkdir(elsewhere)
    await mkdir(join(root, "s1"), { recursive: true })
    await symlink(elsewhere, join(root, "s1", "output"))
    await expect(
      ownFiles(root).write(join(root, "s1", "output", "c1.txt"), "x"),
    ).rejects.toBeInstanceOf(UnsafePathError)
    await expect(stat(join(elsewhere, "c1.txt"))).rejects.toThrow()
  })

  it("refuses a path outside its root", async () => {
    await expect(ownFiles(root).write(join(base, "x.txt"), "x")).rejects.toBeInstanceOf(
      UnsafePathError,
    )
  })

  it("reads a file, and says when it is missing", async () => {
    const files = ownFiles(root)
    expect(await files.read(join(root, "s1", "transcript.json"))).toEqual({ kind: "missing" })
    await files.write(join(root, "s1", "transcript.json"), "text")
    expect(await files.read(join(root, "s1", "transcript.json"))).toEqual({
      kind: "text",
      text: "text",
    })
  })

  it("refuses to read through a symbolic link", async () => {
    const secret = join(base, "secret.txt")
    await writeFile(secret, "SECRET")
    await mkdir(join(root, "s1"), { recursive: true })
    await symlink(secret, join(root, "s1", "transcript.json"))
    expect(await ownFiles(root).read(join(root, "s1", "transcript.json"))).toEqual({
      kind: "refused",
      reason: "transcript.json is a symbolic link",
    })
  })

  it("refuses to read a file that is not a regular file", async () => {
    await mkdir(join(root, "s1"), { recursive: true })
    execFileSync("mkfifo", [join(root, "s1", "transcript.json")])
    expect(await ownFiles(root).read(join(root, "s1", "transcript.json"))).toEqual({
      kind: "refused",
      reason: "transcript.json is not a regular file",
    })
  })

  it("refuses to read inside a directory that is a symbolic link", async () => {
    const elsewhere = join(base, "elsewhere")
    await mkdir(elsewhere)
    await writeFile(join(elsewhere, "transcript.json"), "x")
    await mkdir(root, { recursive: true })
    await symlink(elsewhere, join(root, "s1"))
    expect(await ownFiles(root).read(join(root, "s1", "transcript.json"))).toEqual({
      kind: "refused",
      reason: `${join(root, "s1")} is not a plain directory`,
    })
  })

  it("writes an executable with mode 0700 in directories with mode 0700", async () => {
    const files = ownFiles(root)
    const path = join(root, ".bridge", "bin", "freehand-tools")
    await files.writeExecutable(path, "#!/bin/bash\necho hi\n")
    expect(await readFile(path, "utf8")).toBe("#!/bin/bash\necho hi\n")
    expect(modeOf(await stat(path))).toBe(0o700)
    expect(modeOf(await stat(join(root, ".bridge", "bin")))).toBe(0o700)
    expect(modeOf(await stat(join(root, ".bridge")))).toBe(0o700)
  })

  it("refuses to write an executable when a directory on the way is a symbolic link", async () => {
    const elsewhere = join(base, "elsewhere")
    await mkdir(elsewhere)
    await mkdir(root, { recursive: true })
    await symlink(elsewhere, join(root, ".bridge"))
    await expect(
      ownFiles(root).writeExecutable(join(root, ".bridge", "bin", "freehand-tools"), "x"),
    ).rejects.toBeInstanceOf(UnsafePathError)
    await expect(stat(join(elsewhere, "bin"))).rejects.toThrow()
  })

  it("replaces a symbolic link with the executable and leaves its target alone", async () => {
    const victim = join(base, "victim.sh")
    await writeFile(victim, "keep")
    await mkdir(join(root, ".bridge", "bin"), { recursive: true })
    await symlink(victim, join(root, ".bridge", "bin", "freehand-tools"))
    await ownFiles(root).writeExecutable(join(root, ".bridge", "bin", "freehand-tools"), "new")
    expect(await readFile(victim, "utf8")).toBe("keep")
    expect((await lstat(join(root, ".bridge", "bin", "freehand-tools"))).isFile()).toBe(true)
  })

  it("copies a file in with mode 0600 and reads its size and ranges", async () => {
    const source = join(base, "spill")
    await writeFile(source, "0123456789")
    const files = ownFiles(root)
    const target = join(root, "s1", "output", "c1.txt")
    await files.copy(source, target)
    expect(modeOf(await stat(target))).toBe(0o600)
    expect(await files.size(target)).toBe(10)
    expect(await files.readRange(target, 2, 3)).toBe("234")
  })
})
describe("own directories", () => {
  it("lists files, directories and links without following them", async () => {
    const elsewhere = join(base, "elsewhere")
    await mkdir(elsewhere)
    await writeFile(join(elsewhere, "secret.txt"), "SECRET")
    const files = ownFiles(root)
    await files.write(join(root, "s1", "transcript.json"), "text")
    await mkdir(join(root, "s1", "output"), { recursive: true })
    await writeFile(join(root, "s1", "output", "c1.txt"), "out")
    await symlink(elsewhere, join(root, "s1", "link"))
    const entries = await files.list(join(root, "s1"))
    expect(entries.map((entry) => [entry.name, entry.kind])).toEqual([
      ["link", "other"],
      ["output", "directory"],
      ["transcript.json", "file"],
    ])
    const transcript = entries.find((entry) => entry.name === "transcript.json")
    expect(transcript).toMatchObject({ size: 4, modified: expect.any(Number) })
  })

  it("takes a missing directory as empty", async () => {
    expect(await ownFiles(root).list(join(root, "s1"))).toEqual([])
  })

  it("refuses to list a directory that a symbolic link points at", async () => {
    const elsewhere = join(base, "elsewhere")
    await mkdir(elsewhere)
    await mkdir(root, { recursive: true })
    await symlink(elsewhere, join(root, "s1"))
    await expect(ownFiles(root).list(join(root, "s1"))).rejects.toBeInstanceOf(UnsafePathError)
  })

  it("removes a directory tree and a link inside it, leaving the target alone", async () => {
    const victim = join(base, "victim.txt")
    await writeFile(victim, "keep me")
    const files = ownFiles(root)
    await files.write(join(root, "s1", "transcript.json"), "text")
    await mkdir(join(root, "s1", "output"), { recursive: true })
    await writeFile(join(root, "s1", "output", "c1.txt"), "out")
    await symlink(victim, join(root, "s1", "output", "link"))
    await files.remove(join(root, "s1"))
    await expect(lstat(join(root, "s1"))).rejects.toThrow()
    expect(await readFile(victim, "utf8")).toBe("keep me")
  })

  it("removes a link itself and not its target", async () => {
    const victim = join(base, "victim.txt")
    await writeFile(victim, "keep me")
    await mkdir(join(root, "s1"), { recursive: true })
    await symlink(victim, join(root, "s1", "link"))
    await ownFiles(root).remove(join(root, "s1", "link"))
    await expect(lstat(join(root, "s1", "link"))).rejects.toThrow()
    expect(await readFile(victim, "utf8")).toBe("keep me")
  })

  it("takes a missing path as nothing to remove", async () => {
    await ownFiles(root).remove(join(root, "s1", "missing"))
  })

  it("refuses a path outside its root", async () => {
    await writeFile(join(base, "victim.txt"), "keep me")
    await expect(ownFiles(root).remove(join(base, "victim.txt"))).rejects.toBeInstanceOf(
      UnsafePathError,
    )
  })
})
