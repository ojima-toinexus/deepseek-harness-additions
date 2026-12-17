import type { ImageAttachmentRef, SaveImageAttachment } from "@deepseek-ai/dsh-attachment"
import { describe, expect, it } from "vitest"
import { type ImagePorts, imageSupport, importImage } from "../src/agent/images"

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2])

class Refused extends Error {}

function setup(files: Record<string, Uint8Array>, refuse = false) {
  const saved: SaveImageAttachment[] = []
  const ports: ImagePorts = {
    readFile: async (path) => {
      const data = files[path]
      if (data === undefined) {
        throw Object.assign(new Error(`ENOENT: no such file, open '${path}'`), { code: "ENOENT" })
      }
      return data
    },
    save: async (input) => {
      if (refuse) throw new Refused("Image is too large.")
      saved.push(input)
      return {
        attachmentId: "sha256:x",
        mediaType: input.mediaType,
        bytes: 10,
        width: 1,
        height: 1,
      } as ImageAttachmentRef
    },
    isAttachmentError: (error) => error instanceof Refused,
  }
  return { ports, saved }
}

describe("image support of the model", () => {
  const route = { provider: "deepseek", model: "deepseek-chat" }

  it("accepts a model that lists image input", async () => {
    expect(await imageSupport(route, async () => ({ inputModalities: ["text", "image"] }))).toEqual(
      {
        ok: true,
      },
    )
  })

  it("refuses a model that lists no image input", async () => {
    expect(await imageSupport(route, async () => ({ inputModalities: ["text"] }))).toEqual({
      ok: false,
      reason:
        "the model deepseek/deepseek-chat does not take image input, so a new image cannot be added",
    })
  })

  it("refuses a model whose input list is unknown", async () => {
    expect(await imageSupport(route, async () => ({}))).toEqual({
      ok: false,
      reason:
        "the model deepseek/deepseek-chat does not say which inputs it takes, so a new image cannot be added",
    })
  })

  it("refuses when no model is selected", async () => {
    expect(await imageSupport(undefined, async () => ({}))).toEqual({
      ok: false,
      reason: "the session has no model yet, so a new image cannot be added",
    })
  })

  it("propagates a failed model lookup", async () => {
    await expect(
      imageSupport(route, async () => {
        throw new Error("unknown provider deepseek")
      }),
    ).rejects.toThrow(
      "the image input of deepseek/deepseek-chat could not be checked: unknown provider deepseek",
    )
  })
})

describe("image import", () => {
  it("saves the image with its detected type and file name", async () => {
    const { ports, saved } = setup({ "/w/shot.png": PNG })
    const result = await importImage(ports, "/w/shot.png")
    expect(saved).toEqual([{ data: PNG, mediaType: "image/png", name: "shot.png" }])
    expect(result).toEqual({
      ok: true,
      image: {
        type: "image",
        attachment: {
          attachmentId: "sha256:x",
          mediaType: "image/png",
          bytes: 10,
          width: 1,
          height: 1,
        },
      },
    })
  })

  it("rejects a file that cannot be read", async () => {
    const { ports } = setup({})
    expect(await importImage(ports, "/w/none.png")).toEqual({
      ok: false,
      reason: "image /w/none.png cannot be read: ENOENT: no such file, open '/w/none.png'",
    })
  })

  it("rejects a file that is not a known image", async () => {
    const { ports } = setup({ "/w/a.txt": new TextEncoder().encode("hello") })
    expect(await importImage(ports, "/w/a.txt")).toEqual({
      ok: false,
      reason: "image /w/a.txt is not a PNG, JPEG, GIF or WebP file",
    })
  })

  it("rejects an image the attachment store refuses", async () => {
    const { ports } = setup({ "/w/shot.png": PNG }, true)
    expect(await importImage(ports, "/w/shot.png")).toEqual({
      ok: false,
      reason: "image /w/shot.png was refused: Image is too large.",
    })
  })
})
