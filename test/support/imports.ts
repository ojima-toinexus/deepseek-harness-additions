import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"
import { type PackageManifest, readManifest } from "./packages"

const DSH_SCOPE = "@deepseek-ai/"
const BROWSER_AND_BUNDLED_DIRECTORIES = new Set(["client", "standalone", "worker"])

const STATIC_IMPORT = /\b(?:import|export)\s+([^"'`;]*?)\bfrom\s*["']([^"']+)["']/g
const SIDE_EFFECT_IMPORT = /^[ \t]*import\s*["']([^"']+)["']/gm

export function dshPackageName(specifier: string): string | undefined {
  if (!specifier.startsWith(DSH_SCOPE)) return undefined
  const [name] = specifier.slice(DSH_SCOPE.length).split("/")
  return name === undefined || name.length === 0 ? undefined : `${DSH_SCOPE}${name}`
}

export function runtimeImports(source: string): string[] {
  const specifiers: string[] = []
  for (const match of source.matchAll(STATIC_IMPORT)) {
    if (isTypeOnlyClause(match[1] ?? "")) continue
    specifiers.push(match[2] ?? "")
  }
  for (const match of source.matchAll(SIDE_EFFECT_IMPORT)) specifiers.push(match[1] ?? "")
  return specifiers
}

function isTypeOnlyClause(clause: string): boolean {
  const text = clause.trim()
  if (/^type\s/.test(text)) return true
  const named = /\{([^}]*)\}/.exec(text)
  if (named === null) return false
  const outside = text.replace(named[0], "").replaceAll(",", "").trim()
  if (outside.length > 0) return false
  const entries = (named[1] ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
  return entries.length > 0 && entries.every((entry) => /^(?:type|typeof)\s/.test(entry))
}

export function hostSourceFiles(directory: string): string[] {
  const src = join(directory, "src")
  if (!existsSync(src)) return []
  return readdirSync(src, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)).replaceAll("\\", "/"))
    .filter(isHostSource)
    .sort()
}

function isHostSource(file: string): boolean {
  const [, firstDirectory] = file.split("/")
  return firstDirectory !== undefined && !BROWSER_AND_BUNDLED_DIRECTORIES.has(firstDirectory)
}

export function undeclaredDshImports(directory: string): string[] {
  const manifest = readManifest(directory)
  const declared = new Set([
    ...declaredNames(manifest.dependencies),
    ...declaredNames(manifest.peerDependencies),
  ])
  const problems = new Set<string>()
  for (const file of hostSourceFiles(directory)) {
    const source = readFileSync(join(directory, file), "utf8")
    for (const specifier of runtimeImports(source)) {
      const packageName = dshPackageName(specifier)
      if (packageName === undefined || declared.has(packageName)) continue
      problems.add(
        `${file} imports ${packageName}, which is in neither dependencies nor peerDependencies`,
      )
    }
  }
  return [...problems]
}

function declaredNames(field: PackageManifest["dependencies"]): string[] {
  return Object.keys(field ?? {})
}
