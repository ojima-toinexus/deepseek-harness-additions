import { lstat, mkdir, mkdtemp, readdir, symlink, utimes, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { beforeEach, describe, expect, it } from "vitest"
import { sweepFreehandHome } from "../src/agent/cleanup"
import { ownFiles } from "../src/agent/own-files"

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.now()

let base: string
let root: string

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "freehand-clean-"))
  root = join(base, "freehand")
  await mkdir(root, { recursive: true })
})

async function age(path: string, days: number): Promise<void> {
  const time = new Date(NOW - days * DAY)
  await utimes(path, time, time)
}

async function session(id: string, daysOld = 1): Promise<string> {
  const directory = join(root, id)
  await mkdir(join(directory, "output"), { recursive: true })
  await writeFile(join(directory, "transcript.json"), "{}")
  await writeFile(join(directory, "output", "c1.txt"), "out")
  await writeFile(join(root, `${id}.state.json`), "{}")
  await age(join(directory, "output", "c1.txt"), daysOld)
  return directory
}

function deps(stored: string[], live: string[]) {
  return {
    files: ownFiles(root),
    now: () => NOW,
    storedSessionIds: async () => new Set(stored),
    liveSessionIds: () => new Set(live),
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path)
    return true
  } catch {
    return false
  }
}

describe("the freehand home sweep", () => {
  it("removes the folder and state file of a session that is gone", async () => {
    await session("gone")
    const plan = await sweepFreehandHome(deps([], []), root, {
      outputMaxAgeDays: 30,
      maxOutputBytes: 1_000_000,
    })
    expect(plan.removeDirectories).toEqual([join(root, "gone")])
    expect(await exists(join(root, "gone"))).toBe(false)
    expect(await exists(join(root, "gone.state.json"))).toBe(false)
  })

  it("keeps stored and live sessions, and the rest of the home", async () => {
    await session("stored")
    await session("live")
    await mkdir(join(root, ".bridge", "bin"), { recursive: true })
    await writeFile(join(root, ".bridge", "bin", "freehand-tools"), "#!/bin/bash")
    await mkdir(join(base, "elsewhere"))
    await writeFile(join(base, "elsewhere", "keep.txt"), "keep")
    await symlink(join(base, "elsewhere"), join(root, "linked"))
    await sweepFreehandHome(deps(["stored"], ["live"]), root, {
      outputMaxAgeDays: 30,
      maxOutputBytes: 1_000_000,
    })
    expect(await exists(join(root, "stored", "transcript.json"))).toBe(true)
    expect(await exists(join(root, "live", "transcript.json"))).toBe(true)
    expect(await exists(join(root, ".bridge", "bin", "freehand-tools"))).toBe(true)
    expect(await exists(join(base, "elsewhere", "keep.txt"))).toBe(true)
    expect(await exists(join(root, "linked"))).toBe(true)
  })

  it("removes output files older than the limit and keeps young ones", async () => {
    await session("stored", 31)
    await writeFile(join(root, "stored", "output", "c2.txt"), "new")
    const plan = await sweepFreehandHome(deps(["stored"], []), root, {
      outputMaxAgeDays: 30,
      maxOutputBytes: 1_000_000,
    })
    expect(plan.removeOutputFiles).toEqual([join(root, "stored", "output", "c1.txt")])
    expect(await exists(join(root, "stored", "output", "c1.txt"))).toBe(false)
    expect(await exists(join(root, "stored", "output", "c2.txt"))).toBe(true)
    expect(await exists(join(root, "stored", "transcript.json"))).toBe(true)
  })

  it("removes the oldest output files when the total is too big", async () => {
    await session("stored", 3)
    await writeFile(join(root, "stored", "output", "c2.txt"), "out")
    await age(join(root, "stored", "output", "c2.txt"), 2)
    const plan = await sweepFreehandHome(deps(["stored"], []), root, {
      outputMaxAgeDays: 30,
      maxOutputBytes: 3,
    })
    expect(plan.removeOutputFiles).toEqual([join(root, "stored", "output", "c1.txt")])
    expect(await exists(join(root, "stored", "output", "c1.txt"))).toBe(false)
    expect(await exists(join(root, "stored", "output", "c2.txt"))).toBe(true)
  })

  it("takes a missing home as nothing to do", async () => {
    const missing = join(base, "missing")
    const plan = await sweepFreehandHome({ ...deps([], []), files: ownFiles(missing) }, missing, {
      outputMaxAgeDays: 30,
      maxOutputBytes: 1_000,
    })
    expect(plan.removeDirectories).toEqual([])
    expect(await readdir(root)).toEqual([])
  })
})
