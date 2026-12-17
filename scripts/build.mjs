#!/usr/bin/env node
import { constants } from "node:fs"
import { access, mkdir, readdir, readFile, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { basename, join } from "node:path"
import { fileURLToPath } from "node:url"
import { build, context } from "esbuild"
import { wrapClient } from "./wrap-client.mjs"

const root = fileURLToPath(new URL("..", import.meta.url))
const packagesRoot = join(root, "packages")
const watch = process.argv.includes("--watch")

async function fileExists(path) {
  try {
    await access(path, constants.F_OK)
    return true
  } catch {
    return false
  }
}

async function standaloneEntries(targetDir) {
  const standaloneDir = join(targetDir, "standalone")
  if (!(await fileExists(standaloneDir))) return []
  const files = await readdir(standaloneDir)
  return files
    .filter((file) => file.endsWith(".ts"))
    .sort()
    .map((file) => join(standaloneDir, file))
}

async function workerEntries(targetDir) {
  const workerDir = join(targetDir, "worker")
  if (!(await fileExists(workerDir))) return []
  const files = await readdir(workerDir)
  return files
    .filter((file) => file.endsWith(".ts"))
    .sort()
    .map((file) => join(workerDir, file))
}

async function hostEntries(targetDir) {
  const entriesDir = join(targetDir, "entries")
  if (!(await fileExists(entriesDir))) return []
  const files = await readdir(entriesDir)
  return files
    .filter((file) => file.endsWith(".ts"))
    .sort()
    .map((file) => join(entriesDir, file))
}

async function buildHostEntry(name, entry, outDir) {
  const script = basename(entry, ".ts")
  const label = `${name}/lib/${script}.js`
  const options = {
    entryPoints: [entry],
    outfile: join(outDir, `${script}.js`),
    // The native compaction transaction is exported as TypeScript source.
    // Bundle those two entries; leave Harness services on the host runtime.
    ...(name === "dsh-plugin-model-picker" && {
      alias: Object.fromEntries(
        ["region", "summarizer"].map((entry) => {
          const spec = `@deepseek-ai/dsh-compaction-basic/src/${entry}.ts`
          return [spec, createRequire(join(packagesRoot, name, "package.json")).resolve(spec)]
        }),
      ),
    }),
    bundle: true,
    packages: "external",
    format: "esm",
    platform: "neutral",
    target: "es2022",
    logLevel: "warning",
  }
  if (watch) {
    const buildContext = await context({
      ...options,
      plugins: [
        {
          name: "log-host",
          setup(buildApi) {
            buildApi.onEnd((result) => {
              if (result.errors.length === 0) console.log(`rebuilt ${label}`)
            })
          },
        },
      ],
    })
    await buildContext.watch()
  } else {
    await build(options)
    console.log(`built ${label}`)
  }
}

/**
 * Build each `src/worker/*.ts` to `lib/<name>.js` as a classic script. A
 * service worker has no module loader: the browser evaluates the file as a
 * plain script, so it bundles everything it imports and emits no ESM syntax.
 */
async function buildWorkerScripts(name, entries, outDir) {
  for (const entry of entries) {
    const script = basename(entry, ".ts")
    const label = `${name}/lib/${script}.js`
    const options = {
      entryPoints: [entry],
      outfile: join(outDir, `${script}.js`),
      bundle: true,
      format: "iife",
      platform: "browser",
      target: "es2022",
      logLevel: "warning",
    }
    if (watch) {
      const buildContext = await context({
        ...options,
        plugins: [
          {
            name: "log-worker",
            setup(buildApi) {
              buildApi.onEnd((result) => {
                if (result.errors.length === 0) console.log(`rebuilt ${label}`)
              })
            },
          },
        ],
      })
      await buildContext.watch()
    } else {
      await build(options)
      console.log(`built ${label}`)
    }
  }
}

/**
 * Build each `src/standalone/*.ts` to `lib/<name>.js`. These run as their own Node process, so
 * they bundle everything they import.
 */
async function buildStandaloneScripts(name, entries, outDir) {
  for (const entry of entries) {
    const script = basename(entry, ".ts")
    const label = `${name}/lib/${script}.js`
    const options = {
      entryPoints: [entry],
      outfile: join(outDir, `${script}.js`),
      bundle: true,
      format: "esm",
      platform: "node",
      target: "es2022",
      logLevel: "warning",
    }
    if (watch) {
      const buildContext = await context({
        ...options,
        plugins: [
          {
            name: "log-standalone",
            setup(buildApi) {
              buildApi.onEnd((result) => {
                if (result.errors.length === 0) console.log(`rebuilt ${label}`)
              })
            },
          },
        ],
      })
      await buildContext.watch()
    } else {
      await build(options)
      console.log(`built ${label}`)
    }
  }
}

async function buildPackage(name) {
  const packageDir = join(packagesRoot, name)
  const manifest = JSON.parse(await readFile(join(packageDir, "package.json"), "utf8"))
  const outDir = join(packageDir, "lib")
  const targetDir = join(packageDir, "src")
  const hostEntry = join(targetDir, "index.ts")
  const clientTsx = join(targetDir, "client/index.tsx")
  const clientTs = join(targetDir, "client/index.ts")
  const clientEntry = (await fileExists(clientTsx))
    ? clientTsx
    : (await fileExists(clientTs))
      ? clientTs
      : undefined

  const hasHost = await fileExists(hostEntry)
  const extraHostEntries = await hostEntries(targetDir)
  const standalone = await standaloneEntries(targetDir)
  const workers = await workerEntries(targetDir)
  if (
    !hasHost &&
    extraHostEntries.length === 0 &&
    clientEntry === undefined &&
    standalone.length === 0 &&
    workers.length === 0
  ) {
    return
  }

  await mkdir(outDir, { recursive: true })

  await buildStandaloneScripts(name, standalone, outDir)
  await buildWorkerScripts(name, workers, outDir)

  if (hasHost) await buildHostEntry(name, hostEntry, outDir)
  for (const entry of extraHostEntries) await buildHostEntry(name, entry, outDir)

  if (clientEntry !== undefined) {
    const outfile = join(outDir, "client.js")
    const options = {
      entryPoints: [clientEntry],
      bundle: true,
      packages: "external",
      format: "cjs",
      platform: "browser",
      target: "es2020",
      jsx: "automatic",
      logLevel: "warning",
      write: false,
    }
    if (watch) {
      const buildContext = await context({
        ...options,
        plugins: [
          {
            name: "wrap-client",
            setup(buildApi) {
              buildApi.onEnd(async (result) => {
                if (result.errors.length > 0) return
                const code = result.outputFiles?.[0]?.text ?? ""
                await writeFile(outfile, wrapClient(manifest.name, code))
                console.log(`rebuilt ${name}/lib/client.js`)
              })
            },
          },
        ],
      })
      await buildContext.watch()
    } else {
      const result = await build(options)
      const code = result.outputFiles?.[0]?.text ?? ""
      await writeFile(outfile, wrapClient(manifest.name, code))
      console.log(`built ${name}/lib/client.js`)
    }
  }
}

const entries = (await readdir(packagesRoot, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort()

for (const name of entries) await buildPackage(name)

if (watch) {
  console.log("watching packages/*/src — press Ctrl+C to stop")
} else {
  console.log("build complete")
}
