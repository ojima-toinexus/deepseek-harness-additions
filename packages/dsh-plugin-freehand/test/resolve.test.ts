import type { ImageBlock } from "@deepseek-ai/dsh-llm"
import { describe, expect, it } from "vitest"
import { imagePaths, resolvePlan } from "../src/core/resolve"
import type { EditPlan } from "../src/core/types"
import { image } from "./nodes"

const plan: EditPlan = {
  operations: [
    {
      kind: "replace-tool-result",
      seq: 4,
      content: [
        { type: "text", text: "see" },
        { type: "image-from-path", path: "/a.png" },
      ],
    },
    {
      kind: "replace-user",
      startSeq: 1,
      endSeq: 3,
      shadowedSeqs: [1, 2, 3],
      content: [
        { type: "text", text: "see" },
        { type: "image-from-path", path: "/a.png" },
      ],
    },
    {
      kind: "append-user",
      content: [
        { type: "image-from-path", path: "/b.png" },
        { type: "image-from-path", path: "/a.png" },
      ],
    },
  ],
  counts: { before: 4, after: 3 },
}

describe("image paths of a plan", () => {
  it("lists every new image path once, in order", () => {
    expect(imagePaths(plan)).toEqual(["/a.png", "/b.png"])
  })
})

describe("resolved plan", () => {
  it("puts the imported images in place of their paths", () => {
    const images = new Map<string, ImageBlock>([
      ["/a.png", image("sha256:a")],
      ["/b.png", image("sha256:b")],
    ])
    expect(resolvePlan(plan, images)).toEqual({
      operations: [
        {
          kind: "replace-tool-result",
          seq: 4,
          content: [{ type: "text", text: "see" }, image("sha256:a")],
        },
        {
          kind: "replace-user",
          startSeq: 1,
          endSeq: 3,
          shadowedSeqs: [1, 2, 3],
          content: [{ type: "text", text: "see" }, image("sha256:a")],
        },
        { kind: "append-user", content: [image("sha256:b"), image("sha256:a")] },
      ],
      counts: { before: 4, after: 3 },
    })
  })

  it("fails when an image was not imported", () => {
    expect(() => resolvePlan(plan, new Map())).toThrow("/a.png")
  })
})
