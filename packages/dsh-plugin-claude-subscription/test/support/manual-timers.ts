import type { Timers } from "../../src/contract"

/** A timer that waits for the test to move the clock. */
export interface ManualTimers extends Timers {
  /** True while a timer waits to run. */
  readonly waiting: boolean
  /** Moves the clock by `ms` and runs what became due, in order. */
  advance(ms: number): void
  /** Resolves when a timer waits to run. */
  armed(): Promise<void>
}

interface PendingTimer {
  readonly due: number
  readonly run: () => void
}

/** Timers that only run when the test moves them. */
export function manualTimers(): ManualTimers {
  let now = 0
  const pending: PendingTimer[] = []
  const arrivals: (() => void)[] = []
  return {
    after(ms, callback) {
      const timer: PendingTimer = { due: now + ms, run: callback }
      pending.push(timer)
      pending.sort((left, right) => left.due - right.due)
      for (const arrive of arrivals.splice(0)) arrive()
      return () => {
        const index = pending.indexOf(timer)
        if (index !== -1) pending.splice(index, 1)
      }
    },
    advance(ms) {
      const target = now + ms
      while (true) {
        const timer = pending[0]
        if (timer === undefined || timer.due > target) break
        pending.shift()
        now = timer.due
        timer.run()
      }
      now = target
    },
    get waiting() {
      return pending.length > 0
    },
    armed() {
      if (pending.length > 0) return Promise.resolve()
      return new Promise((resolve) => arrivals.push(() => resolve()))
    },
  }
}
