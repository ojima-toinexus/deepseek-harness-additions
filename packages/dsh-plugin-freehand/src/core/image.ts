import type { ImageMediaType } from "./types"

const SIGNATURES: readonly { mediaType: ImageMediaType; matches(bytes: Uint8Array): boolean }[] = [
  {
    mediaType: "image/png",
    matches: (bytes) => startsWith(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  { mediaType: "image/jpeg", matches: (bytes) => startsWith(bytes, 0, [0xff, 0xd8, 0xff]) },
  { mediaType: "image/gif", matches: (bytes) => startsWith(bytes, 0, ascii("GIF8")) },
  {
    mediaType: "image/webp",
    matches: (bytes) => startsWith(bytes, 0, ascii("RIFF")) && startsWith(bytes, 8, ascii("WEBP")),
  },
]

export function imageMediaType(bytes: Uint8Array): ImageMediaType | null {
  return SIGNATURES.find((signature) => signature.matches(bytes))?.mediaType ?? null
}

function ascii(text: string): number[] {
  return Array.from(text, (character) => character.charCodeAt(0))
}

function startsWith(bytes: Uint8Array, offset: number, expected: readonly number[]): boolean {
  return expected.every((value, index) => bytes[offset + index] === value)
}
