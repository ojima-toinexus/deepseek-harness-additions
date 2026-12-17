import { describe, expect, it } from "vitest"
import {
  type CleanupInput,
  type CleanupSession,
  cleanupPlan,
  cleanupSummary,
  formatBytes,
  hasCleanupWork,
} from "../src/core/cleanup"

const DAY = 24 * 60 * 60 * 1000
const NOW = 100 * DAY

function output(name: string, size: number, daysOld: number) {
  return { path: `/h/${name}`, size, modified: NOW - daysOld * DAY }
}

function session(
  id: string,
  bytes: number,
  outputFiles: CleanupSession["outputFiles"] = [],
): CleanupSession {
  return { id, directory: `/h/${id}`, bytes, outputFiles }
}

function input(overrides: Partial<CleanupInput> = {}): CleanupInput {
  return {
    sessions: [],
    stateFiles: [],
    stored: new Set<string>(),
    live: new Set<string>(),
    now: NOW,
    outputMaxAgeDays: 30,
    maxOutputBytes: 1000,
    ...overrides,
  }
}

describe("the cleanup plan", () => {
  it("removes the folder and the state file of a session that no longer exists", () => {
    const plan = cleanupPlan(
      input({
        sessions: [session("gone", 120)],
        stateFiles: [{ id: "gone", path: "/h/gone.state.json", size: 8 }],
      }),
    )
    expect(plan).toEqual({
      removeDirectories: ["/h/gone"],
      removeStateFiles: ["/h/gone.state.json"],
      removeOutputFiles: [],
      freedBytes: 128,
    })
  })

  it("keeps the files of a session that exists or is live", () => {
    const plan = cleanupPlan(
      input({
        sessions: [session("stored", 10), session("live", 10)],
        stateFiles: [
          { id: "stored", path: "/h/stored.state.json", size: 1 },
          { id: "live", path: "/h/live.state.json", size: 1 },
        ],
        stored: new Set(["stored"]),
        live: new Set(["live"]),
      }),
    )
    expect(plan.removeDirectories).toEqual([])
    expect(plan.removeStateFiles).toEqual([])
  })

  it("removes a state file that has no folder any more", () => {
    const plan = cleanupPlan(
      input({ stateFiles: [{ id: "gone", path: "/h/gone.state.json", size: 3 }] }),
    )
    expect(plan.removeStateFiles).toEqual(["/h/gone.state.json"])
  })

  it("removes an output file older than the limit", () => {
    const plan = cleanupPlan(
      input({
        sessions: [session("s1", 0, [output("old", 10, 31), output("new", 10, 29)])],
        stored: new Set(["s1"]),
      }),
    )
    expect(plan.removeOutputFiles).toEqual(["/h/old"])
    expect(plan.freedBytes).toBe(10)
  })

  it("removes the oldest output files while the total is over the limit", () => {
    const plan = cleanupPlan(
      input({
        sessions: [
          session("s1", 0, [output("a", 600, 2), output("b", 600, 1)]),
          session("s2", 0, [output("c", 600, 3)]),
        ],
        stored: new Set(["s1", "s2"]),
        maxOutputBytes: 600,
      }),
    )
    expect(plan.removeOutputFiles).toEqual(["/h/c", "/h/a"])
    expect(plan.freedBytes).toBe(1200)
  })

  it("never touches the files of a live session", () => {
    const plan = cleanupPlan(
      input({
        sessions: [session("live", 0, [output("old", 5000, 365)])],
        live: new Set(["live"]),
        maxOutputBytes: 1,
      }),
    )
    expect(plan.removeOutputFiles).toEqual([])
  })
})

describe("the cleanup report", () => {
  it("counts what went away and its size", () => {
    const plan = {
      removeDirectories: ["/h/a", "/h/b"],
      removeStateFiles: ["/h/a.state.json"],
      removeOutputFiles: ["/h/1", "/h/2", "/h/3"],
      freedBytes: 12_900_000,
    }
    expect(cleanupSummary(plan)).toBe("2 session folders, 1 state file, 3 output files (12.3 MiB)")
    expect(hasCleanupWork(plan)).toBe(true)
    expect(
      hasCleanupWork({
        removeDirectories: [],
        removeStateFiles: [],
        removeOutputFiles: [],
        freedBytes: 0,
      }),
    ).toBe(false)
  })

  it("writes sizes in plain units", () => {
    expect(formatBytes(12)).toBe("12 B")
    expect(formatBytes(1536)).toBe("1.5 KiB")
    expect(formatBytes(2 * 1024 * 1024)).toBe("2.0 MiB")
  })
})
