import type { LocaleService, SnapshotSource, Translate } from "./types"

export function translatorSource(
  locale: LocaleService,
  namespace: string,
): SnapshotSource<Translate> {
  let current: { revision: number; translate: Translate } | null = null
  return {
    getSnapshot: () => {
      const { revision } = locale.getSnapshot()
      if (current === null || current.revision !== revision) {
        const bound = locale.bind(namespace)
        current = { revision, translate: (key, params) => bound(key, params) }
      }
      return current.translate
    },
    subscribe: (listener) => locale.subscribe(listener),
  }
}
