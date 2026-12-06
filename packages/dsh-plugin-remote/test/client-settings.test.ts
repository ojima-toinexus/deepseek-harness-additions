import { type ComponentType, createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { TrustedDestinationsController } from "../src/client/settings/controller"
import { registerSettingsSection } from "../src/client/settings/register"
import { TrustedDestinationsPage } from "../src/client/settings/TrustedDestinationsPage"
import type {
  ConfigForm,
  ConfigFormSnapshot,
  RemoteSettingsValues,
  SettingsClientContext,
  SettingsPathOp,
  SlotRegistration,
} from "../src/client/types"

interface FakeForm {
  form: ConfigForm<RemoteSettingsValues>
  mutations: Array<{ ops: readonly SettingsPathOp[]; revision: number | undefined }>
  refuseWrites(): void
}

function fakeForm(entries: readonly string[] | undefined, writable = true): FakeForm {
  let value: Record<string, unknown> =
    entries === undefined ? {} : { trustedDestinations: [...entries] }
  let revision = 1
  let accept = true
  const listeners = new Set<() => void>()
  const mutations: FakeForm["mutations"] = []
  let snapshot: ConfigFormSnapshot<RemoteSettingsValues> = {
    status: "ready",
    value: value as RemoteSettingsValues,
    revision,
    writable,
  }
  return {
    mutations,
    refuseWrites: () => {
      accept = false
    },
    form: {
      getSnapshot: () => snapshot,
      subscribe: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      mutate: async (ops, expectedRevision) => {
        mutations.push({ ops, revision: expectedRevision })
        if (!accept) return false
        const next = { ...value }
        for (const op of ops) {
          const [field] = op.path
          if (field === undefined) continue
          if (op.op === "set") next[field] = op.value
          else delete next[field]
        }
        value = next
        revision += 1
        snapshot = { status: "ready", value: value as RemoteSettingsValues, revision, writable }
        for (const listener of [...listeners]) listener()
        return true
      },
    },
  }
}

const t = (key: string, params?: Record<string, unknown>) =>
  params === undefined ? key : `${key}:${JSON.stringify(params)}`

describe("TrustedDestinationsController", () => {
  it("reads the configured entries", () => {
    const controller = new TrustedDestinationsController(fakeForm(["10.0.0.0/8"]).form)
    expect(controller.getSnapshot()).toMatchObject({
      status: "ready",
      writable: true,
      entries: ["10.0.0.0/8"],
      problem: undefined,
      writeError: false,
    })
  })

  it("treats a missing or malformed value as an empty list", () => {
    expect(
      new TrustedDestinationsController(fakeForm(undefined).form).getSnapshot().entries,
    ).toEqual([])
  })

  it("adds a trimmed entry with the revision it read", async () => {
    const fake = fakeForm(["10.0.0.0/8"])
    const controller = new TrustedDestinationsController(fake.form)
    await expect(controller.add("  192.168.1.10 ")).resolves.toBe(true)
    expect(fake.mutations).toEqual([
      {
        ops: [{ op: "set", path: ["trustedDestinations"], value: ["10.0.0.0/8", "192.168.1.10"] }],
        revision: 1,
      },
    ])
    expect(controller.getSnapshot().entries).toEqual(["10.0.0.0/8", "192.168.1.10"])
  })

  it("refuses a bad entry before writing", async () => {
    const fake = fakeForm(["10.0.0.0/8"])
    const controller = new TrustedDestinationsController(fake.form)
    await expect(controller.add("lab.example")).resolves.toBe(false)
    expect(controller.getSnapshot().problem).toBe("address")
    await expect(controller.add("10.0.0.0/8")).resolves.toBe(false)
    expect(controller.getSnapshot().problem).toBe("duplicate")
    expect(fake.mutations).toEqual([])
    controller.clearProblem()
    expect(controller.getSnapshot().problem).toBeUndefined()
  })

  it("removes an entry", async () => {
    const fake = fakeForm(["10.0.0.0/8", "fd00::/8"])
    const controller = new TrustedDestinationsController(fake.form)
    await expect(controller.remove("10.0.0.0/8")).resolves.toBe(true)
    expect(fake.mutations[0]?.ops).toEqual([
      { op: "set", path: ["trustedDestinations"], value: ["fd00::/8"] },
    ])
  })

  it("reports a refused write", async () => {
    const fake = fakeForm([])
    fake.refuseWrites()
    const controller = new TrustedDestinationsController(fake.form)
    await expect(controller.add("10.0.0.0/8")).resolves.toBe(false)
    expect(controller.getSnapshot().writeError).toBe(true)
  })

  it("does not write a read-only form", async () => {
    const fake = fakeForm([], false)
    const controller = new TrustedDestinationsController(fake.form)
    await expect(controller.add("10.0.0.0/8")).resolves.toBe(false)
    expect(fake.mutations).toEqual([])
  })

  it("tells subscribers about Host changes and stops after dispose", async () => {
    const fake = fakeForm([])
    const controller = new TrustedDestinationsController(fake.form)
    let calls = 0
    controller.subscribe(() => {
      calls += 1
    })
    await controller.add("10.0.0.0/8")
    const seen = calls
    expect(seen).toBeGreaterThan(0)
    controller.dispose()
    await fake.form.mutate([{ op: "set", path: ["trustedDestinations"], value: [] }])
    expect(calls).toBe(seen)
  })
})

describe("TrustedDestinationsPage", () => {
  function render(entries: readonly string[], writable = true): string {
    const controller = new TrustedDestinationsController(fakeForm(entries, writable).form)
    return renderToStaticMarkup(createElement(TrustedDestinationsPage, { controller, t }))
  }

  it("lists the entries with a remove button each", () => {
    const html = render(["10.0.0.0/8", "fd00::/8"])
    expect(html).toContain("settings.title")
    expect(html).toContain("settings.description")
    expect(html).toContain("10.0.0.0/8")
    expect(html).toContain("fd00::/8")
    expect(html.match(/>settings\.remove</g)).toHaveLength(2)
    expect(html).toContain("settings.add")
    expect(html).not.toContain("settings.empty")
    expect(html).not.toContain("settings.readOnly")
  })

  it("explains an empty list and a read-only form", () => {
    const html = render([], false)
    expect(html).toContain("settings.empty")
    expect(html).toContain("settings.readOnly")
  })
})

describe("registerSettingsSection", () => {
  it("adds a Settings section while the remote entry is served", () => {
    const fake = fakeForm(["10.0.0.0/8"])
    const registrations: Array<{ spec: SlotRegistration; component: ComponentType }> = []
    const served: string[][] = []
    const disposers: Array<() => void> = []
    const ctx = {
      effect(run: () => (() => void) | undefined) {
        const dispose = run()
        if (dispose !== undefined) disposers.push(dispose)
      },
      slots: {
        inject: (_key: string, register: () => () => void) => register(),
        register: (spec: SlotRegistration, component: ComponentType) => {
          registrations.push({ spec, component })
          return () => {}
        },
      },
      configForms: {
        get: <T>(namespace: string) => {
          expect(namespace).toBe("remote")
          return fake.form as unknown as ConfigForm<T>
        },
        whileServed: (namespaces: readonly string[], register: () => () => void) => {
          served.push([...namespaces])
          return register()
        },
      },
    } as unknown as SettingsClientContext
    registerSettingsSection(ctx, t)
    expect(served).toEqual([["remote"]])
    expect(registrations.map(({ spec }) => spec)).toMatchObject([
      { name: "settings.section", id: "remote", locale: "remote" },
    ])
    const label = registrations[0]?.spec.label
    expect(typeof label === "function" ? label() : label).toBe("settings.nav")
    const component = registrations[0]?.component
    if (component === undefined) throw new Error("expected a page")
    expect(renderToStaticMarkup(createElement(component))).toContain("10.0.0.0/8")
    for (const dispose of disposers.reverse()) dispose()
  })
})
describe("client half", () => {
  it("keeps the tool cards independent of the Settings service", async () => {
    const { inject } = await import("../src/client/index")
    expect(inject).toEqual(["slots", "locale", "remote"])
  })
})
