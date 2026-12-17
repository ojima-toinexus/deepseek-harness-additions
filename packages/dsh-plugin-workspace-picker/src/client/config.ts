import type { WorkspacePickerConfig } from "./types"

export const CONFIG_NAMESPACE = "workspace-picker"

export function normalizePaths(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const paths: string[] = []
  for (const item of value) {
    if (typeof item !== "string" || !item.startsWith("/") || seen.has(item)) continue
    seen.add(item)
    paths.push(item)
  }
  return paths
}

export function normalizeConfig(
  value: Partial<WorkspacePickerConfig> | undefined,
): WorkspacePickerConfig {
  return { favorites: normalizePaths(value?.favorites) }
}

export function samePaths(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((path, index) => path === right[index])
}

export function togglePath(list: readonly string[], path: string): string[] {
  return list.includes(path) ? list.filter((item) => item !== path) : [...list, path]
}
