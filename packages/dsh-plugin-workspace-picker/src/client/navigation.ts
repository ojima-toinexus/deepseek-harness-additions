export function stepIndex(current: number, delta: number, count: number, wrap: boolean): number {
  if (count <= 0) return -1
  if (current < 0) return delta >= 0 ? 0 : count - 1
  const next = current + delta
  if (wrap) return ((next % count) + count) % count
  return Math.min(Math.max(next, 0), count - 1)
}
