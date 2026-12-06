import type { ObservableSnapshot } from "../types"

export function createClock(stepMs: number, now: () => number): ObservableSnapshot<number> {
  let value = now()
  let timer: ReturnType<typeof setInterval> | undefined
  const listeners = new Set<() => void>()
  const tick = (): void => {
    value = now()
    for (const listener of [...listeners]) listener()
  }
  return {
    getSnapshot: () => value,
    subscribe(listener) {
      listeners.add(listener)
      if (timer === undefined) {
        value = now()
        timer = setInterval(tick, stepMs)
      }
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0 && timer !== undefined) {
          clearInterval(timer)
          timer = undefined
        }
      }
    },
  }
}
