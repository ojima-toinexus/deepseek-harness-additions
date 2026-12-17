import { describe, expect, it } from "vitest"
import {
  type ContentSearchScope,
  detectContentSearch,
  type SearchProbeTarget,
  trackContentSearch,
} from "../src/host/content-search"
import type { InboxCapabilities } from "../src/shared/model"

function failing(code: string): SearchProbeTarget & { readonly queries: string[] } {
  const queries: string[] = []
  return {
    queries,
    searchSessions: async (request) => {
      queries.push(request.query)
      throw Object.assign(new Error(code), { code })
    },
  }
}

describe("detectContentSearch", () => {
  it("reports search as off when the provider is configured with openAt never", async () => {
    await expect(detectContentSearch(failing("SESSION_QUERY_SEARCH_DISABLED"))).resolves.toBe(false)
  })

  it("reports search as on when the provider only refuses the empty probe query", async () => {
    await expect(detectContentSearch(failing("SESSION_QUERY_INVALID_QUERY"))).resolves.toBe(true)
  })

  it("probes with an empty query so the index is never opened", async () => {
    const target = failing("SESSION_QUERY_INVALID_QUERY")
    await detectContentSearch(target)
    expect(target.queries).toEqual([""])
  })

  it("passes on any other provider failure", async () => {
    await expect(detectContentSearch(failing("SESSION_QUERY_INDEX_FAILED"))).rejects.toThrow(
      "SESSION_QUERY_INDEX_FAILED",
    )
  })

  it("refuses a provider that accepts the empty probe query", async () => {
    const target: SearchProbeTarget = { searchSessions: async () => ({ items: [] }) }
    await expect(detectContentSearch(target)).rejects.toThrow("empty")
  })
})

describe("trackContentSearch", () => {
  function scope(code: string) {
    const disposers: (() => void)[] = []
    const value: ContentSearchScope = {
      sessionQuery: failing(code),
      effect: (setup) => {
        disposers.push(setup())
      },
    }
    return {
      value,
      dispose: () => {
        for (const dispose of disposers) dispose()
      },
    }
  }

  it("turns message search on while the provider is mounted", async () => {
    const seen: InboxCapabilities[] = []
    const mounted = scope("SESSION_QUERY_INVALID_QUERY")
    await trackContentSearch(mounted.value, { setCapabilities: (next) => seen.push(next) })
    mounted.dispose()
    expect(seen).toEqual([{ contentSearch: true }, { contentSearch: false }])
  })

  it("keeps message search off when the provider goes away during the check", async () => {
    const seen: InboxCapabilities[] = []
    const mounted = scope("SESSION_QUERY_INVALID_QUERY")
    const tracking = trackContentSearch(mounted.value, {
      setCapabilities: (next) => seen.push(next),
    })
    mounted.dispose()
    await tracking
    expect(seen).toEqual([{ contentSearch: false }])
  })

  it("keeps message search off when the provider is configured with openAt never", async () => {
    const seen: InboxCapabilities[] = []
    const mounted = scope("SESSION_QUERY_SEARCH_DISABLED")
    await trackContentSearch(mounted.value, { setCapabilities: (next) => seen.push(next) })
    expect(seen).toEqual([{ contentSearch: false }])
  })
})
