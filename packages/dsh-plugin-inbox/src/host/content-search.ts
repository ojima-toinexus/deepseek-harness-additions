import type { InboxCapabilities } from "../shared/model"

const SEARCH_DISABLED = "SESSION_QUERY_SEARCH_DISABLED"
const INVALID_QUERY = "SESSION_QUERY_INVALID_QUERY"

export interface SearchProbeTarget {
  searchSessions(request: { readonly query: string }): Promise<unknown>
}

export interface ContentSearchScope {
  readonly sessionQuery: SearchProbeTarget
  effect(setup: () => () => void, label: string): void
}

export interface CapabilitySink {
  setCapabilities(capabilities: InboxCapabilities): void
}

function codeOf(error: unknown): unknown {
  return typeof error === "object" && error !== null && "code" in error ? error.code : undefined
}

export async function detectContentSearch(target: SearchProbeTarget): Promise<boolean> {
  try {
    await target.searchSessions({ query: "" })
  } catch (error) {
    const code = codeOf(error)
    if (code === SEARCH_DISABLED) return false
    if (code === INVALID_QUERY) return true
    throw error
  }
  throw new Error("The session search provider accepted an empty query.")
}

export async function trackContentSearch(
  scope: ContentSearchScope,
  sink: CapabilitySink,
): Promise<void> {
  let mounted = true
  scope.effect(
    () => () => {
      mounted = false
      sink.setCapabilities({ contentSearch: false })
    },
    "inbox: content search capability",
  )
  const contentSearch = await detectContentSearch(scope.sessionQuery)
  if (mounted) sink.setCapabilities({ contentSearch })
}
