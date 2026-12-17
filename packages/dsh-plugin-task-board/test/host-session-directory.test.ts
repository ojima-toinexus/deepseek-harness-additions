import { describe, expect, it } from "vitest"
import { createSessionDirectory, type SessionDirectoryPorts } from "../src/host/session-directory"

interface FakeAgent {
  readonly id: string
}

interface FakeSession {
  readonly workingDirectory?: string | null
}

interface FixtureOptions {
  sessions?: Record<string, FakeSession>
  agents?: readonly FakeAgent[]
  roots?: Record<string, string>
  defaultDirectory?: string
  failure?: Error
}

function createPorts(options: FixtureOptions = {}) {
  const observed: string[] = []
  const released: string[] = []
  const sessions = options.sessions ?? {}
  const agents = new Map((options.agents ?? []).map((agent) => [agent.id, agent]))
  const roots = options.roots ?? {}
  const ports: SessionDirectoryPorts = {
    sessionQuery: {
      observeSession: async (sessionId) => {
        observed.push(sessionId)
        if (options.failure !== undefined) throw options.failure
        const session = sessions[sessionId]
        if (session === undefined) throw new Error(`Session ${sessionId} is not available.`)
        return {
          ...(session.workingDirectory === undefined
            ? {}
            : { projections: { values: { workingDirectory: session.workingDirectory } } }),
          [Symbol.dispose]: () => {
            released.push(sessionId)
          },
        }
      },
    },
    workingDirectory: { defaultDirectory: options.defaultDirectory ?? "/default" },
    agents: { get: (sessionId) => agents.get(sessionId) as never },
    subagents: {
      rootOf: (agent) =>
        agents.get(
          roots[(agent as unknown as FakeAgent).id] ?? (agent as unknown as FakeAgent).id,
        ) as never,
    },
  }
  return { ports, observed, released }
}

describe("createSessionDirectory", () => {
  it("reads the recorded working directory of a session", async () => {
    const harness = createPorts({ sessions: { s1: { workingDirectory: "/work/s1" } } })
    const directory = createSessionDirectory(harness.ports)

    await expect(directory.directoryOf("s1")).resolves.toBe("/work/s1")
    expect(harness.observed).toEqual(["s1"])
  })

  it("releases the observation of a session", async () => {
    const harness = createPorts({ sessions: { s1: { workingDirectory: "/work/s1" } } })
    const directory = createSessionDirectory(harness.ports)

    await directory.directoryOf("s1")

    expect(harness.released).toEqual(["s1"])
  })

  it("uses the deployment default when the session records no directory", async () => {
    const harness = createPorts({ sessions: { s1: { workingDirectory: null } } })
    const directory = createSessionDirectory(harness.ports)

    await expect(directory.directoryOf("s1")).resolves.toBe("/default")
  })

  it("uses the deployment default when no directory projection is registered", async () => {
    const harness = createPorts({ sessions: { s1: {} }, defaultDirectory: "/elsewhere" })
    const directory = createSessionDirectory(harness.ports)

    await expect(directory.directoryOf("s1")).resolves.toBe("/elsewhere")
  })

  it("propagates a session that cannot be observed", async () => {
    const harness = createPorts()
    const directory = createSessionDirectory(harness.ports)

    await expect(directory.directoryOf("missing")).rejects.toThrow(
      "Session missing is not available.",
    )
  })

  it("propagates an observation failure", async () => {
    const failure = new Error("storage is down")
    const harness = createPorts({ failure })
    const directory = createSessionDirectory(harness.ports)

    await expect(directory.directoryOf("s1")).rejects.toBe(failure)
  })

  it("treats a session without a live agent as its own root", () => {
    const harness = createPorts()
    const directory = createSessionDirectory(harness.ports)

    expect(directory.rootSessionOf("s1")).toBe("s1")
  })

  it("uses the subagent root of a live agent", () => {
    const harness = createPorts({
      agents: [{ id: "root" }, { id: "child" }],
      roots: { child: "root" },
    })
    const directory = createSessionDirectory(harness.ports)

    expect(directory.rootSessionOf("child")).toBe("root")
    expect(directory.rootSessionOf("root")).toBe("root")
  })
})
