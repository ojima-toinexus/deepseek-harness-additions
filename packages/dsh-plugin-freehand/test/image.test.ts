import { describe, expect, it } from "vitest"
import { imageMediaType } from "../src/core/image"

function bytes(...values: number[]): Uint8Array {
  return Uint8Array.from(values)
}

describe("image type", () => {
  it("knows PNG, JPEG, GIF and WebP by their first bytes", () => {
    expect(imageMediaType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe(
      "image/png",
    )
    expect(imageMediaType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg")
    expect(imageMediaType(new TextEncoder().encode("GIF89a..."))).toBe("image/gif")
    expect(imageMediaType(new TextEncoder().encode("RIFF\u0000\u0000\u0000\u0000WEBPVP8 "))).toBe(
      "image/webp",
    )
  })

  it("knows nothing else", () => {
    expect(imageMediaType(new TextEncoder().encode("%PDF-1.7"))).toBeNull()
    expect(imageMediaType(bytes())).toBeNull()
    expect(imageMediaType(new TextEncoder().encode("RIFF\u0000\u0000\u0000\u0000WAVE"))).toBeNull()
  })
})
