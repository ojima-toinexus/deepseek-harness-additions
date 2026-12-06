export function latest(...times: readonly (number | null)[]): number {
  return times.reduce<number>((max, time) => (time !== null && time > max ? time : max), 0)
}
