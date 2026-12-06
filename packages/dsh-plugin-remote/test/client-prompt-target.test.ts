import { describe, expect, it } from "vitest"
import { summaryTargetOf } from "../src/client/prompt-target"
import type { RemotePromptRequest, SshTarget } from "../src/shared/types"

const approved: SshTarget = {
  name: "web1",
  transport: "ssh",
  kind: "linux",
  host: "web1.lab",
  sshOptions: [],
  secrets: ["login"],
  initCommands: [],
}

const trusted: SshTarget = {
  ...approved,
  trust: { address: "10.0.0.5", range: "10.0.0.0/8", hostKeyAlias: "web1.lab" },
}

function prompt(kind: RemotePromptRequest["kind"], target: SshTarget): RemotePromptRequest {
  return { id: "p", sessionId: "s", callId: "c", kind, title: "", target, fields: [] }
}

describe("summaryTargetOf", () => {
  it("shows the target on a registration card", () => {
    expect(summaryTargetOf(prompt("register", approved))).toBe(approved)
  })

  it("shows a trusted target on its password card, because no card approved it", () => {
    expect(summaryTargetOf(prompt("secret", trusted))).toBe(trusted)
  })

  it("keeps the password card of an approved target short", () => {
    expect(summaryTargetOf(prompt("secret", approved))).toBeUndefined()
  })

  it("never shows the target on a host key card", () => {
    expect(summaryTargetOf(prompt("hostkey", approved))).toBeUndefined()
  })
})
