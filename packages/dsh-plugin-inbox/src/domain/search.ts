export function normalizeQuery(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, " ")
}

export function matchesQuery(fields: readonly string[], query: string): boolean {
  const haystack = fields.join(" ").toLowerCase()
  return normalizeQuery(query)
    .split(" ")
    .filter((word) => word.length > 0)
    .every((word) => haystack.includes(word))
}
