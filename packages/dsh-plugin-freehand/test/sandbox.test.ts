import { describe, expect, it } from "vitest"
import { SandboxNotices } from "../src/agent/sandbox"
import { sandboxDescription } from "../src/core/prompt"

describe("sandbox description", () => {
  it.each([
    ["read-only", "read-only (commands cannot write files, so transcript.json cannot be edited)"],
    [
      "workspace-write",
      "workspace-write (commands can write in the workspace and in the folder of transcript.json)",
    ],
    ["danger-full-access", "danger-full-access (commands run without a sandbox)"],
  ] as const)("describes %s", (mode, text) => {
    expect(sandboxDescription(mode)).toBe(text)
  })
})

describe("sandbox notices", () => {
  it("tells the mode once, and again only when it changes", () => {
    const notices = new SandboxNotices()
    notices.told("s1", "workspace-write")
    expect(notices.noteFor("s1", "workspace-write")).toBeNull()
    expect(notices.noteFor("s1", "read-only")).toBe(
      "[harness] sandbox mode: read-only (commands cannot write files, so transcript.json cannot be edited).",
    )
    expect(notices.noteFor("s1", "read-only")).toBeNull()
  })

  it("tells the mode when it never told this session before", () => {
    expect(new SandboxNotices().noteFor("s2", "danger-full-access")).toBe(
      "[harness] sandbox mode: danger-full-access (commands run without a sandbox).",
    )
  })
})
