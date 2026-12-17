import { describe, expect, it } from "vitest"
import { surfaceNodes } from "../src/agent/surface"
import { assistant, call, system, text, tool, user } from "./nodes"
import { fakeSession } from "./session-support"

describe("surface nodes", () => {
  it("reads every surface node with its derived message", () => {
    const nodes = [
      system(0, "prompt"),
      user(1, text("hi")),
      assistant(2, call("c1", "ls")),
      tool(3, "c1", "a"),
    ]
    expect(surfaceNodes(fakeSession(nodes) as never)).toEqual(nodes)
  })

  it("reads an empty system node from its event", () => {
    const prompt = system(0, "")
    const session = fakeSession([prompt, user(1, text("hi"))])
    const messages = {
      ...session,
      deriveEventMessage: (item: { seq: number }) =>
        item.seq === 0 ? null : user(1, text("hi")).message,
    }
    expect(surfaceNodes(messages as never)[0]).toEqual(prompt)
  })

  it("fails on a node with no message that is not a system node", () => {
    const session = fakeSession([user(1, text("hi"))])
    const broken = { ...session, deriveEventMessage: () => null }
    expect(() => surfaceNodes(broken as never)).toThrow("surface node 1")
    const missing = { ...session, eventAt: () => undefined }
    expect(() => surfaceNodes(missing as never)).toThrow("surface node 1")
  })
})
