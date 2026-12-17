import { describe, expect, it } from "vitest"
import { CONTEXT_CONTRIBUTION, createContextReader } from "../src/client/context-reader"
import type { ContextView } from "../src/core/context-view"

const VIEW: ContextView = {
  items: [],
  totalTokens: 0,
  contextWindow: null,
  transcriptPath: "/t.json",
}

function fakes(result: unknown) {
  const mounted: unknown[] = []
  let unmounted = 0
  const calls: string[] = []
  const remote = {
    $mount: async (contribution: unknown) => {
      mounted.push(contribution)
      return async () => {
        unmounted += 1
      }
    },
  }
  const namespace = {
    view: async (sessionId: string) => {
      calls.push(sessionId)
      return result
    },
  }
  const get = (name: string) => (name === "remote.freehandContext" ? namespace : undefined)
  return { remote, get, mounted, calls, unmounted: () => unmounted }
}

describe("context reader", () => {
  it("mounts the freehand context namespace once and reads a session's view", async () => {
    const f = fakes({ ok: true, value: VIEW })
    const reader = createContextReader(f.remote, f.get)
    expect(await reader.read("s1")).toEqual({ ok: true, view: VIEW })
    expect(await reader.read("s2")).toEqual({ ok: true, view: VIEW })
    expect(f.mounted).toEqual([CONTEXT_CONTRIBUTION])
    expect(f.calls).toEqual(["s1", "s2"])
    reader.dispose()
    await Promise.resolve()
    expect(f.unmounted()).toBe(1)
  })

  it("describes one view method with a session id", () => {
    expect(
      CONTEXT_CONTRIBUTION.descriptors.map((d) => [
        d.service,
        d.method,
        d.parameters.map((p) => p.name),
      ]),
    ).toEqual([["freehandContext", "view", ["sessionId"]]])
  })

  it("passes on the host's failure", async () => {
    const f = fakes({ ok: false, error: { code: "x", message: "no such session" } })
    expect(await createContextReader(f.remote, f.get).read("s1")).toEqual({
      ok: false,
      message: "no such session",
    })
  })

  it("reports a namespace that did not mount and tries again on the next read", async () => {
    const f = fakes({ ok: true, value: VIEW })
    let fail = true
    const reader = createContextReader(
      {
        $mount: async (contribution: unknown) => {
          if (fail) throw new Error("gateway down")
          return f.remote.$mount(contribution)
        },
      },
      f.get,
    )
    expect(await reader.read("s1")).toEqual({ ok: false, message: "gateway down" })
    fail = false
    expect(await reader.read("s1")).toEqual({ ok: true, view: VIEW })
  })
})
