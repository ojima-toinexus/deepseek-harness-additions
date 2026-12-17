import { z } from "zod"
import type { WrittenState } from "../core/types"
import type { OwnFileRead, OwnFiles } from "./own-files"

const stateSchema = z.object({
  sha256: z.string(),
  seqs: z.array(z.number().int().min(0)),
})

export type WrittenStateLoad =
  | { readonly kind: "none" }
  | { readonly kind: "ok"; readonly state: WrittenState }
  | { readonly kind: "invalid"; readonly reason: string }
  | { readonly kind: "refused"; readonly reason: string }

export interface WrittenStateStore {
  load(): Promise<WrittenStateLoad>
  save(state: WrittenState): Promise<void>
}

export function writtenStateStore(
  files: Pick<OwnFiles, "read" | "write">,
  path: string,
): WrittenStateStore {
  return {
    load: async () => {
      let file: OwnFileRead
      try {
        file = await files.read(path)
      } catch (error) {
        return {
          kind: "invalid",
          reason: `${path} could not be read: ${messageOf(error)}`,
        }
      }
      if (file.kind === "missing") return { kind: "none" }
      if (file.kind === "refused") {
        return { kind: "refused", reason: `${path}: ${file.reason}` }
      }
      const parsed = stateSchema.safeParse(parseJson(file.text))
      if (!parsed.success) return { kind: "invalid", reason: `${path} is not a valid state file` }
      return { kind: "ok", state: parsed.data }
    },
    save: (state) => files.write(path, JSON.stringify(state)),
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
