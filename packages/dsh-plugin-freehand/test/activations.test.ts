import { describe, expect, it } from "vitest"
import { AgentActivations } from "../src/agent/activations"

function setup() {
  const log: string[] = []
  const activations = new AgentActivations((agent: { id: string }) => {
    log.push(`activate ${agent.id}`)
    return () => log.push(`release ${agent.id}`)
  })
  return { activations, log }
}

describe("agent activations", () => {
  it("activates an agent once, at its first running status", () => {
    const { activations, log } = setup()
    const agent = { id: "a" }
    activations.status(agent, "idle")
    activations.status(agent, "running")
    activations.status(agent, "idle")
    activations.status(agent, "running")
    expect(log).toEqual(["activate a"])
  })

  it("releases an agent when it is disposed and activates it again only if it runs again", () => {
    const { activations, log } = setup()
    const agent = { id: "a" }
    activations.status(agent, "running")
    activations.disposed(agent)
    activations.disposed(agent)
    expect(log).toEqual(["activate a", "release a"])
  })

  it("releases every agent at once", () => {
    const { activations, log } = setup()
    activations.status({ id: "a" }, "running")
    activations.status({ id: "b" }, "running")
    activations.releaseAll()
    activations.releaseAll()
    expect(log).toEqual(["activate a", "activate b", "release a", "release b"])
  })
})
