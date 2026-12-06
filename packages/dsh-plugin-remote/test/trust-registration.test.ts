import type { Context } from "@deepseek-ai/cordis"
import type { Agent } from "@deepseek-ai/dsh-agent"
import type { ToolDefinition, ToolRunContext } from "@deepseek-ai/dsh-tools"
import { describe, expect, it } from "vitest"
import { PromptBroker } from "../src/host/prompts/broker"
import { CallPrompter, type HostRuntime, type RootRuntime } from "../src/host/runtime"
import { SecretStore } from "../src/host/secrets/store"
import { SerialAgents } from "../src/host/serial/agents"
import { registerTargetTools } from "../src/host/tools/targets"
import { TrustPolicy, type TrustResolver } from "../src/host/trust/policy"
import { TrustedRanges } from "../src/shared/trusted-ranges"
import type { RemotePromptRequest, RemoteTarget, SshTarget } from "../src/shared/types"

const root = { id: "root" } as Agent
const child = { id: "child" } as Agent

const directResolver: TrustResolver = {
  effectiveHost: async (target) => ({
    hostName: target.host,
    hostKeyAlias: target.host,
    proxied: false,
  }),
  addresses: async (hostName) => (hostName === "web1.lab" ? ["10.0.0.5"] : []),
}

interface PrompterCalls {
  registration: Array<{ target: RemoteTarget; fields: string[] }>
  secrets: Array<{ target: RemoteTarget; fields: string[] }>
}

interface Harness {
  add: ToolDefinition
  calls: PrompterCalls
  connected: RemoteTarget[]
  secrets: SecretStore
}

function harness(entries: string[]): Harness {
  const calls: PrompterCalls = { registration: [], secrets: [] }
  const connected: RemoteTarget[] = []
  const secrets = new SecretStore()
  const registered = new Map<string, ToolDefinition>()
  const ctx = {
    tools: {
      register(definition: ToolDefinition) {
        registered.set(definition.name, definition)
        return () => {}
      },
    },
    subagents: { rootOf: () => root },
    logger: { warn: () => {}, error: () => {} },
  } as unknown as Context
  const runtime = {
    root,
    sessionId: root.id,
    find: () => undefined,
    prompter: () => ({
      askRegistration: async (target: RemoteTarget, fields: string[]) => {
        calls.registration.push({ target, fields })
        return Object.fromEntries(fields.map((field) => [field, `${field}-value`]))
      },
      askSecrets: async (target: RemoteTarget, fields: string[]) => {
        calls.secrets.push({ target, fields })
        return Object.fromEntries(fields.map((field) => [field, `${field}-value`]))
      },
    }),
    call: () => ({}),
    transportFor: () => ({
      connect: async (target: RemoteTarget) => {
        connected.push(target)
      },
    }),
  } as unknown as RootRuntime
  const host = {
    config: { blockedSshOptions: ["ProxyCommand"] },
    secrets,
    serial: new SerialAgents([]),
    trust: new TrustPolicy(() => TrustedRanges.parse(entries), directResolver),
    runtimeFor: () => runtime,
  } as unknown as HostRuntime
  registerTargetTools(ctx, host)
  const add = registered.get("remote_target_add")
  if (add === undefined) throw new Error("remote_target_add was not registered")
  return { add, calls, connected, secrets }
}

function runContext(agent: Agent = root): ToolRunContext {
  return { agent, callId: "call-1", signal: new AbortController().signal } as ToolRunContext
}

const trustedArgs = { name: "web1", transport: "ssh", kind: "linux", host: "web1.lab" }

describe("remote_target_add with trusted destinations", () => {
  it("registers a trusted host without the approval card", async () => {
    const { add, calls, connected } = harness(["10.0.0.0/8"])
    const result = (await add.execute(trustedArgs, runContext())) as {
      target: SshTarget
      connected: boolean
    }
    expect(calls.registration).toEqual([])
    expect(result.connected).toBe(true)
    expect(result.target.trust).toEqual({
      address: "10.0.0.5",
      range: "10.0.0.0/8",
      hostKeyAlias: "web1.lab",
    })
    expect(connected).toEqual([result.target])
  })

  it("still asks for the listed passwords of a trusted host", async () => {
    const { add, calls, secrets } = harness(["10.0.0.0/8"])
    await add.execute({ ...trustedArgs, secrets: ["login", "sudo"] }, runContext())
    expect(calls.registration).toEqual([])
    expect(calls.secrets.map((call) => call.fields)).toEqual([["login", "sudo"]])
    expect(secrets.get("root", "web1", "login")).toBe("login-value")
    expect(secrets.get("root", "web1", "sudo")).toBe("sudo-value")
  })

  it("shows the approval card for a host outside the ranges", async () => {
    const { add, calls } = harness(["192.168.0.0/16"])
    const result = (await add.execute(trustedArgs, runContext())) as { target: SshTarget }
    expect(calls.registration).toHaveLength(1)
    expect(calls.secrets).toEqual([])
    expect(result.target.trust).toBeUndefined()
  })

  it("keeps registration in the root session", async () => {
    const { add } = harness(["10.0.0.0/8"])
    await expect(add.execute(trustedArgs, runContext(child))).rejects.toThrow(
      /A sub-agent cannot wait for the user/,
    )
  })

  it("renders why no card was shown", () => {
    const { add } = harness(["10.0.0.0/8"])
    const blocks = add.output?.render?.(
      trustedArgs as never,
      {
        target: {
          name: "web1",
          transport: "ssh",
          kind: "linux",
          host: "web1.lab",
          sshOptions: [],
          secrets: [],
          initCommands: [],
          trust: { address: "10.0.0.5", range: "10.0.0.0/8", hostKeyAlias: "web1.lab" },
        },
        connected: true,
      } as never,
    )
    expect(JSON.stringify(blocks)).toContain("10.0.0.5 is in the trusted range 10.0.0.0/8")
  })
})

describe("CallPrompter host keys", () => {
  const trusted: SshTarget = {
    name: "web1",
    transport: "ssh",
    kind: "linux",
    host: "web1.lab",
    sshOptions: [],
    secrets: [],
    initCommands: [],
    trust: { address: "10.0.0.5", range: "10.0.0.0/8", hostKeyAlias: "web1.lab" },
  }
  const hostKey = { host: "10.0.0.5", algorithm: "ED25519", fingerprint: "SHA256:abc" }

  function prompter(broker: PromptBroker, allowUserCards: boolean): CallPrompter {
    return new CallPrompter({
      broker,
      secrets: new SecretStore(),
      trust: new TrustPolicy(() => TrustedRanges.parse(["10.0.0.0/8"]), directResolver),
      sessionId: "root",
      callId: "call-1",
      signal: new AbortController().signal,
      allowUserCards,
    })
  }

  it("accepts a new host key of a trusted target without a card, also for a sub-agent", async () => {
    const broker = new PromptBroker()
    await expect(prompter(broker, false).hostKey(trusted, hostKey)).resolves.toBe(true)
    expect(broker.pending()).toEqual([])
  })

  it("asks the user about the host key of an approved target", async () => {
    const broker = new PromptBroker()
    const { trust: _trust, ...approved } = trusted
    const answer = prompter(broker, true).hostKey(approved, hostKey)
    const prompt = broker.pending()[0] as RemotePromptRequest
    expect(prompt.kind).toBe("hostkey")
    broker.answer(prompt.id, { decision: "reject" })
    await expect(answer).resolves.toBe(false)
  })

  it("asks for several passwords in one card", async () => {
    const broker = new PromptBroker()
    const answer = prompter(broker, true).askSecrets(trusted, ["login", "sudo"])
    const prompt = broker.pending()[0] as RemotePromptRequest
    expect(prompt.kind).toBe("secret")
    expect(prompt.fields.map((field) => field.name)).toEqual(["login", "sudo"])
    broker.answer(prompt.id, { decision: "submit", values: { login: "a", sudo: "b" } })
    await expect(answer).resolves.toEqual({ login: "a", sudo: "b" })
  })

  it("asks nothing when there are no passwords", async () => {
    const broker = new PromptBroker()
    await expect(prompter(broker, true).askSecrets(trusted, [])).resolves.toEqual({})
    expect(broker.pending()).toEqual([])
  })
})
