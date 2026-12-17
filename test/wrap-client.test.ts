import { describe, expect, it } from "vitest"
import { wrapClient } from "../scripts/wrap-client.mjs"

interface Loaded {
  readonly id: string
  readonly factory: (require: unknown) => Record<string, unknown>
}

function execute(bundle: string): { loaded: Loaded } {
  const loaded: Loaded[] = []
  const window = {
    __ModuleLoader__: {
      load: (definition: Loaded) => {
        loaded.push(definition)
      },
    },
  }
  const holder = globalThis as { window?: unknown }
  const previous = holder.window
  holder.window = window
  try {
    new Function(wrapClient("@loutres/dsh-plugin-example", bundle))()
  } finally {
    holder.window = previous
  }
  const [first] = loaded
  if (first === undefined) throw new Error("expected a loaded module")
  return { loaded: { id: first.id, factory: first.factory } }
}

describe("the wrapped client bundle", () => {
  it("keeps a template literal's characters when it spans lines", () => {
    const { loaded } = execute("module.exports.value = `a\nb`")
    expect(loaded.factory(() => {}).value).toBe("a\nb")
  })

  it("keeps the module id and exports", () => {
    const { loaded } = execute("module.exports.answer = 42")
    expect(loaded.id).toBe("@loutres/dsh-plugin-example")
    expect(loaded.factory(() => {}).answer).toBe(42)
  })
})
