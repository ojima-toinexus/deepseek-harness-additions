#!/usr/bin/env node
import { spawnSync } from "node:child_process"
import { join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const BUNDLE_DIRECTORY = "dsh-plugins"
const RESERVED_PROFILE_NAMES = new Set([".", "..", "node_modules"])

export function checkoutRoot(moduleUrl) {
  return resolve(fileURLToPath(new URL("..", moduleUrl)))
}

export function linkSpecs(root) {
  return [`link:${join(root, "packages", BUNDLE_DIRECTORY)}`, `link:${root}`]
}

export function pluginAddArgv(profile, root) {
  if (!isProfileName(profile)) {
    throw new Error(
      `invalid profile name "${profile}": use a plain directory name: no "/" or "\\", and not ".", ".." or "node_modules"`,
    )
  }
  return ["plugin", "--profile", profile, "add", ...linkSpecs(root)]
}

function isProfileName(value) {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    !value.includes("/") &&
    !value.includes("\\") &&
    !RESERVED_PROFILE_NAMES.has(value)
  )
}

function main() {
  const profile = process.argv[2]
  if (profile === undefined) {
    console.error("usage: pnpm link-profile <profile>")
    process.exit(1)
  }
  let argv
  try {
    argv = pluginAddArgv(profile, checkoutRoot(import.meta.url))
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
  const result = spawnSync("dsh", argv, { stdio: "inherit" })
  if (result.error) {
    console.error(result.error.message)
    process.exit(1)
  }
  process.exit(result.status ?? 1)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main()
