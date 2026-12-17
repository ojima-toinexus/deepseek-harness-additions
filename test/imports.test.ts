import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, describe, expect, it } from "vitest"
import { dshPackageName, runtimeImports, undeclaredDshImports } from "./support/imports"

const root = fileURLToPath(new URL("..", import.meta.url))

const temporaryDirectories: string[] = []

function packageWith(manifest: unknown, files: Record<string, string>): string {
  const directory = mkdtempSync(join(tmpdir(), "imports-"))
  temporaryDirectories.push(directory)
  writeFileSync(join(directory, "package.json"), JSON.stringify(manifest))
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(directory, path)), { recursive: true })
    writeFileSync(join(directory, path), content)
  }
  return directory
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

describe("runtimeImports", () => {
  it("lists the packages a file loads", () => {
    expect(
      runtimeImports(`import z from "@deepseek-ai/schemastery"\nimport { other } from "other"`),
    ).toEqual(["@deepseek-ai/schemastery", "other"])
  })

  it("leaves out imports that are type only", () => {
    expect(runtimeImports(`import type { Context } from "@deepseek-ai/cordis"`)).toEqual([])
    expect(runtimeImports(`import { type Context } from "@deepseek-ai/cordis"`)).toEqual([])
    expect(runtimeImports(`export type { Config } from "@deepseek-ai/cordis"`)).toEqual([])
  })

  it("keeps an import that mixes values and inline types", () => {
    expect(runtimeImports(`import { type Context, Service } from "@deepseek-ai/cordis"`)).toEqual([
      "@deepseek-ai/cordis",
    ])
  })

  it("reads a named list spread over several lines", () => {
    expect(
      runtimeImports('import {\n  type Context,\n  Service,\n} from "@deepseek-ai/cordis"'),
    ).toEqual(["@deepseek-ai/cordis"])
    expect(
      runtimeImports('import {\n  type Context,\n  type Service,\n} from "@deepseek-ai/cordis"'),
    ).toEqual([])
  })

  it("reads re-exports and side effect imports", () => {
    expect(
      runtimeImports(
        `export * from "@deepseek-ai/dsh-tools/pipeline"\nimport "@deepseek-ai/dsh-brand"`,
      ),
    ).toEqual(["@deepseek-ai/dsh-tools/pipeline", "@deepseek-ai/dsh-brand"])
  })

  it("keeps subpaths as written", () => {
    expect(runtimeImports(`import { pipeline } from "@deepseek-ai/dsh-tools/pipeline"`)).toEqual([
      "@deepseek-ai/dsh-tools/pipeline",
    ])
  })
})

describe("dshPackageName", () => {
  it("keeps the scope and the package name", () => {
    expect(dshPackageName("@deepseek-ai/dsh-tools")).toBe("@deepseek-ai/dsh-tools")
  })

  it("drops a subpath", () => {
    expect(dshPackageName("@deepseek-ai/dsh-tools/pipeline")).toBe("@deepseek-ai/dsh-tools")
  })

  it("ignores relative paths and other packages", () => {
    expect(dshPackageName("./local")).toBeUndefined()
    expect(dshPackageName("react")).toBeUndefined()
    expect(dshPackageName("@other/thing")).toBeUndefined()
    expect(dshPackageName("@deepseek-ai/")).toBeUndefined()
  })
})

describe("undeclaredDshImports", () => {
  it("accepts a package listed in dependencies", () => {
    const directory = packageWith(
      { dependencies: { "@deepseek-ai/schemastery": "~3.20.1" } },
      { "src/index.ts": 'import z from "@deepseek-ai/schemastery"' },
    )

    expect(undeclaredDshImports(directory)).toEqual([])
  })

  it("accepts a package listed in peerDependencies", () => {
    const directory = packageWith(
      { peerDependencies: { "@deepseek-ai/cordis": "~4.2.1" } },
      { "src/index.ts": 'import { Service } from "@deepseek-ai/cordis"' },
    )

    expect(undeclaredDshImports(directory)).toEqual([])
  })

  it("reports a package that neither field lists", () => {
    const directory = packageWith(
      { peerDependencies: { "@deepseek-ai/cordis": "~4.2.1" } },
      { "src/index.ts": 'import { defineTool } from "@deepseek-ai/dsh-tools"' },
    )

    expect(undeclaredDshImports(directory)).toEqual([
      "src/index.ts imports @deepseek-ai/dsh-tools, which is in neither dependencies nor peerDependencies",
    ])
  })

  it("names the package behind a subpath once", () => {
    const directory = packageWith(
      { devDependencies: { "@deepseek-ai/dsh-tools": "0.3.0-rc.3" } },
      {
        "src/host/tools.ts":
          'import { defineTool } from "@deepseek-ai/dsh-tools"\nimport { pipeline } from "@deepseek-ai/dsh-tools/pipeline"',
      },
    )

    expect(undeclaredDshImports(directory)).toEqual([
      "src/host/tools.ts imports @deepseek-ai/dsh-tools, which is in neither dependencies nor peerDependencies",
    ])
  })

  it("leaves the browser, worker and standalone halves alone", () => {
    const directory = packageWith(
      {},
      {
        "src/client/index.tsx": 'import { Switch } from "@deepseek-ai/dsh-client-ui-primitives"',
        "src/worker/sw.ts": 'import { Service } from "@deepseek-ai/dsh-web"',
        "src/standalone/tool.ts": 'import { createUserMessage } from "@deepseek-ai/dsh-llm"',
      },
    )

    expect(undeclaredDshImports(directory)).toEqual([])
  })

  it("ignores a package without sources", () => {
    expect(undeclaredDshImports(packageWith({ dependencies: {} }, {}))).toEqual([])
  })
})

describe("repository packages", () => {
  const directories = readdirSync(join(root, "packages"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()

  it.each(directories)("%s declares every DSH package its host sources load", (name) => {
    expect(undeclaredDshImports(join(root, "packages", name))).toEqual([])
  })
})
