import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { createPlugin, titleOf } from "../scripts/new-plugin.mjs"
import {
  BUNDLE_DIRECTORY,
  clientDictionaryProblems,
  commonManifestProblems,
  displayResourceProblems,
  displayTextProblems,
  pluginManifestProblems,
  readManifest,
} from "./support/packages"

const repository = fileURLToPath(new URL("..", import.meta.url))

describe("titleOf", () => {
  it("writes a sentence-case title", () => {
    expect(titleOf("mode-memory")).toBe("Mode memory")
    expect(titleOf("notify")).toBe("Notify")
  })
})

describe("createPlugin", () => {
  let root: string

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "new-plugin-"))
    cpSync(join(repository, "LICENSE"), join(root, "LICENSE"))
    for (const file of ["package.json", "cordis.patch.yml"]) {
      cpSync(
        join(repository, "packages", BUNDLE_DIRECTORY, file),
        join(root, "packages", BUNDLE_DIRECTORY, file),
      )
    }
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it("creates a package that follows the repository conventions", async () => {
    const { directoryName } = await createPlugin(root, "my-thing")
    const directory = join(root, "packages", directoryName)
    const bundle = readManifest(join(root, "packages", BUNDLE_DIRECTORY))

    expect(commonManifestProblems(directory, directoryName, bundle)).toEqual([])
    expect(pluginManifestProblems(directory, directoryName)).toEqual([])
    expect(displayResourceProblems(directory)).toEqual([])
    expect(await clientDictionaryProblems(directory)).toEqual([])
  })

  it("asks for the cordis and react ranges the repository builds against", async () => {
    const { directoryName } = await createPlugin(root, "my-thing")
    const manifest = readManifest(join(root, "packages", directoryName))
    const workspace = readManifest(repository)

    expect(manifest.peerDependencies).toEqual({
      "@deepseek-ai/cordis": workspace.devDependencies?.["@deepseek-ai/cordis"],
      react: workspace.devDependencies?.react,
    })
  })

  it("leaves placeholder text that the repository test rejects", async () => {
    const { directoryName } = await createPlugin(root, "my-thing")

    expect(displayTextProblems(join(root, "packages", directoryName))).not.toEqual([])
  })

  it("adds the package to the bundle dependencies and patch", async () => {
    await createPlugin(root, "my-thing")
    const bundleDir = join(root, "packages", BUNDLE_DIRECTORY)

    expect(readManifest(bundleDir).dependencies?.["@loutres/dsh-plugin-my-thing"]).toBe(
      "workspace:*",
    )
    expect(readFileSync(join(bundleDir, "cordis.patch.yml"), "utf8")).toContain(
      '    - id: my-thing\n      name: "@loutres/dsh-plugin-my-thing"\n',
    )
  })

  it("adds the row to the end of the insert list, before the next patch entry", async () => {
    const bundleDir = join(root, "packages", BUNDLE_DIRECTORY)
    const patchPath = join(bundleDir, "cordis.patch.yml")
    writeFileSync(
      patchPath,
      [
        "# Rows",
        "- insert:",
        "    - id: first",
        '      name: "@loutres/dsh-plugin-first"',
        "",
        "# Override",
        "- id: web",
        '  name: "@deepseek-ai/dsh-web"',
        "  config:",
        "    searchProvider: exa",
        "",
      ].join("\n"),
    )

    await createPlugin(root, "my-thing")

    expect(readFileSync(patchPath, "utf8")).toBe(
      [
        "# Rows",
        "- insert:",
        "    - id: first",
        '      name: "@loutres/dsh-plugin-first"',
        "    - id: my-thing",
        '      name: "@loutres/dsh-plugin-my-thing"',
        "",
        "# Override",
        "- id: web",
        '  name: "@deepseek-ai/dsh-web"',
        "  config:",
        "    searchProvider: exa",
        "",
      ].join("\n"),
    )
  })

  it("refuses a name that is not kebab-case", async () => {
    await expect(createPlugin(root, "My_Thing")).rejects.toThrow("kebab-case")
  })
})
