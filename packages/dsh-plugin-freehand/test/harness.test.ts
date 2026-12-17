import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import {
  checkoutPath,
  HARNESS_CONTEXT_PACKAGE,
  installationCheckout,
  resolvedCheckout,
} from "../src/agent/harness"

const ENTRY = "/opt/dsh/node_modules/@deepseek-ai/dsh-harness-dev-context/lib/index.js"

describe("the harness checkout", () => {
  it("reads it the way the harness context package reads it", () => {
    expect(HARNESS_CONTEXT_PACKAGE).toBe("@deepseek-ai/dsh-harness-dev-context")
    expect(checkoutPath(ENTRY)).toBe("/opt/dsh/")
  })

  it("asks the installed package for its own entry", () => {
    const asked: string[] = []
    expect(
      resolvedCheckout((specifier) => {
        asked.push(specifier)
        return ENTRY
      }),
    ).toBe("/opt/dsh/")
    expect(asked).toEqual([HARNESS_CONTEXT_PACKAGE])
  })

  it("knows nothing when the package cannot be found", () => {
    expect(
      resolvedCheckout(() => {
        throw new Error("Cannot find package")
      }),
    ).toBeNull()
  })
})

describe("a running installation", () => {
  let root: string

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "freehand-installation-"))
    writeFileSync(join(root, "package.json"), '{"name":"@deepseek-ai/dsh"}')
    const packageDirectory = join(root, "node_modules", ...HARNESS_CONTEXT_PACKAGE.split("/"))
    mkdirSync(join(packageDirectory, "lib"), { recursive: true })
    writeFileSync(
      join(packageDirectory, "package.json"),
      JSON.stringify({ name: HARNESS_CONTEXT_PACKAGE, main: "lib/index.js" }),
    )
    writeFileSync(join(packageDirectory, "lib", "index.js"), "")
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it("reads the checkout from the installation the app package belongs to", () => {
    expect(installationCheckout({ installAnchor: join(root, "package.json") })).toBe(`${root}/`)
  })

  it("knows nothing when there is no profile context", () => {
    expect(installationCheckout(undefined)).toBeNull()
  })
})
