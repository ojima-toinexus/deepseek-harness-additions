import type { FileAttachmentRef, ImageAttachmentRef } from "@deepseek-ai/dsh-attachment"
import { describe, expect, it } from "vitest"
import { bridgeResultText, cutBridgeText } from "../src/core/bridge-result"

const image = {
  attachmentId: "sha256:abc",
  mediaType: "image/png",
  bytes: 10,
  width: 1,
  height: 1,
} as unknown as ImageAttachmentRef

const ports = {
  imagePath: (attachment: ImageAttachmentRef) =>
    attachment.attachmentId === image.attachmentId ? "/h/a.png" : undefined,
}

describe("bridge result text", () => {
  it("joins text blocks", () => {
    expect(
      bridgeResultText(
        [
          { type: "text", text: "one" },
          { type: "text", text: "two" },
        ],
        ports,
      ),
    ).toBe("one\ntwo")
  })

  it("prints the path of an image", () => {
    expect(bridgeResultText([{ type: "image", attachment: image }], ports)).toBe(
      "[image: /h/a.png]",
    )
    expect(
      bridgeResultText(
        [
          {
            type: "image",
            attachment: { ...image, attachmentId: "other" } as unknown as ImageAttachmentRef,
          },
        ],
        ports,
      ),
    ).toBe("[image: other]")
  })

  it("names a file without printing its bytes", () => {
    expect(
      bridgeResultText(
        [
          {
            type: "file",
            attachment: {
              attachmentId: "f1",
              name: "a.pdf",
              bytes: 3,
            } as unknown as FileAttachmentRef,
          },
        ],
        ports,
      ),
    ).toBe("[file: a.pdf]")
  })

  it("describes any other block by its type", () => {
    expect(bridgeResultText([{ type: "reasoning", text: "secret" }], ports)).toBe(
      "[reasoning content]",
    )
  })
})

describe("bridge result cut", () => {
  it("keeps a short text as it is", () => {
    expect(cutBridgeText("abc", 10, "/h/full.txt")).toBe("abc")
  })

  it("keeps the head and names the full result", () => {
    expect(cutBridgeText("abcdefghij", 4, "/h/full.txt")).toBe(
      "abcd\n…[result cut; full result: /h/full.txt]",
    )
  })

  it("counts characters, not bytes", () => {
    expect(cutBridgeText("ééé", 2, "/f")).toBe("éé\n…[result cut; full result: /f]")
  })
})
