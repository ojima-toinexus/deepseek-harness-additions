import type { ActivityFrame, BusySessionsSource } from "../shared/activity"

/**
 * Stream the busy Sessions: the current set first, then the latest set after
 * each change, until the signal aborts. Changes that arrive while the reader
 * is busy collapse into one frame, because each frame is a whole set.
 */
export async function* watchActivity(
  source: BusySessionsSource,
  signal: AbortSignal | undefined,
): AsyncIterable<ActivityFrame> {
  let changed = false
  let wake: (() => void) | undefined
  const settle = () => {
    const resolve = wake
    wake = undefined
    resolve?.()
  }
  const unsubscribe = source.subscribe(() => {
    changed = true
    settle()
  })
  signal?.addEventListener("abort", settle)
  try {
    yield frameOf(source.getSnapshot())
    while (signal?.aborted !== true) {
      if (!changed) {
        await new Promise<void>((resolve) => {
          wake = resolve
        })
        continue
      }
      changed = false
      yield frameOf(source.getSnapshot())
    }
  } finally {
    unsubscribe()
    signal?.removeEventListener("abort", settle)
  }
}

function frameOf(busy: ReadonlySet<string>): ActivityFrame {
  return { busy: [...busy] }
}
