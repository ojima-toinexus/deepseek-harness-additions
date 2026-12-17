import { lstat, mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { startCleanup } from "../src/cleanup"
import { CleanupConfig } from "../src/config"

let root: string

beforeEach(async () => {
  const base = await mkdtemp(join(tmpdir(), "freehand-wire-"))
  root = join(base, "freehand")
  await mkdir(root, { recursive: true })
})

async function session(id: string): Promise<void> {
  await mkdir(join(root, id, "output"), { recursive: true })
  await writeFile(join(root, id, "transcript.json"), "{}")
  await writeFile(join(root, `${id}.state.json`), "{}")
}

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path)
    return true
  } catch {
    return false
  }
}

function setup(
  options: { stored?: string[]; live?: string[]; fail?: boolean; gate?: Promise<void> } = {},
) {
  const calls: string[][] = []
  const infos: string[] = []
  const errors: string[] = []
  const child = {
    sessionPersistence: {
      list: async () => {
        await options.gate
        if (options.fail === true) throw new Error("the store is busy")
        return (options.stored ?? []).map((id) => ({ header: { id } }))
      },
    },
    sessions: {
      list: () => (options.live ?? []).map((id) => ({ id })),
    },
    logger: {
      info: (message: string) => {
        infos.push(message)
      },
      error: (message: string) => {
        errors.push(message)
      },
    },
    effect: (execute: () => () => void) => {
      execute()
      return () => {}
    },
  }
  const ctx = {
    inject: (deps: string[], callback: (scoped: typeof child) => void) => {
      calls.push(deps)
      callback(child)
    },
  }
  return { ctx, calls, infos, errors }
}

describe("the freehand cleanup", () => {
  it("sweeps at startup and on the configured interval", async () => {
    await session("gone")
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const timer = vi
      .spyOn(globalThis, "setInterval")
      .mockImplementation(() => 1 as unknown as NodeJS.Timeout)
    try {
      const { ctx, calls, infos } = setup({ gate })
      const started = startCleanup(ctx as never, CleanupConfig({ intervalMinutes: 5 }), root)
      expect(infos).toEqual([])
      release()
      await started
      expect(calls).toEqual([["sessions", "sessionPersistence"]])
      expect(timer).toHaveBeenCalledWith(expect.any(Function), 5 * 60 * 1000)
      expect(infos).toEqual(["freehand: cleanup removed 1 session folder, 1 state file (4 B)"])
      expect(await exists(join(root, "gone"))).toBe(false)
    } finally {
      timer.mockRestore()
    }
  })

  it("keeps the files of a session that still exists", async () => {
    await session("stored")
    const { ctx, infos } = setup({ stored: ["stored"] })
    await startCleanup(ctx as never, CleanupConfig({}), root)
    expect(infos).toEqual([])
    expect(await exists(join(root, "stored", "transcript.json"))).toBe(true)
  })

  it("says nothing when there is nothing to remove", async () => {
    const { ctx, infos, errors } = setup()
    await startCleanup(ctx as never, CleanupConfig({}), root)
    expect(infos).toEqual([])
    expect(errors).toEqual([])
  })

  it("deletes nothing when the session store cannot be read", async () => {
    await session("gone")
    const { ctx, errors } = setup({ fail: true })
    await startCleanup(ctx as never, CleanupConfig({}), root)
    expect(errors).toEqual(["freehand: cleanup failed: the store is busy"])
    expect(await exists(join(root, "gone"))).toBe(true)
  })
})
