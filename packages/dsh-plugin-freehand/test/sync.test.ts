import { describe, expect, it } from "vitest"
import { completeNodes, splitSurface, visibleCount } from "../src/core/sync"
import { assistant, call, system, text, tool, user } from "./nodes"

const nodes = [
  system(0, "prompt"),
  user(1, text("task")),
  assistant(2, call("c1", "ls")),
  tool(3, "c1", "files"),
  user(4, text("next")),
  assistant(5, call("c2", "make"), call("c3", "make test")),
  tool(6, "c2", "built"),
]

describe("complete nodes", () => {
  it("takes every node when no call is running", () => {
    expect(completeNodes(nodes, null)).toEqual({ kind: "complete", nodes })
  })

  it("stops before the assistant node of the running call", () => {
    expect(completeNodes(nodes, "c3")).toEqual({ kind: "complete", nodes: nodes.slice(0, 5) })
  })

  it("takes every node when the running call is no longer in the surface", () => {
    expect(completeNodes(nodes, "c9")).toEqual({ kind: "running-call-gone", nodes })
  })
})

describe("surface split", () => {
  it("splits the written nodes from the newer tail", () => {
    const split = splitSurface(nodes, [0, 1, 2, 3])
    expect(split.ok && split.written.map((node) => node.seq)).toEqual([0, 1, 2, 3])
    expect(split.ok && split.tail.map((node) => node.seq)).toEqual([4, 5, 6])
  })

  it("refuses when the written nodes are no longer the start of the surface", () => {
    expect(splitSurface(nodes, [0, 1, 9])).toEqual({
      ok: false,
      reason:
        "the conversation changed since transcript.json was written (for example by /compact); edit the new file instead",
    })
  })
})

describe("visible count", () => {
  it("counts items without system nodes", () => {
    expect(visibleCount(nodes)).toBe(6)
  })
})
