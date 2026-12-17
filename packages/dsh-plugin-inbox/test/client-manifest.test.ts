import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

interface Manifest {
  readonly dsh: { readonly client: { readonly inject: readonly string[] } }
}

const manifest = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as Manifest

describe("client manifest", () => {
  it("loads the Session status plugin its useSessionStatus hook needs", () => {
    expect(manifest.dsh.client.inject).toContain("@deepseek-ai/dsh-client-ui-session-status")
  })
})
