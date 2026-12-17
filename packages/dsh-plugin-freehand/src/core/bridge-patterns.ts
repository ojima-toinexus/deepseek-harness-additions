export function matchesPattern(pattern: string, name: string): boolean {
  if (pattern === name) return true
  if (!pattern.includes("*")) return false
  const parts = pattern.split("*")
  let position = 0
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index] as string
    if (part === "") continue
    const found = name.indexOf(part, position)
    if (found < 0) return false
    if (index === 0 && !pattern.startsWith("*") && found !== 0) return false
    position = found + part.length
  }
  const last = parts[parts.length - 1] as string
  return last === "" || name.endsWith(last)
}

export function isToolReachable(name: string, deny: readonly string[]): boolean {
  return !deny.some((pattern) => matchesPattern(pattern, name))
}
