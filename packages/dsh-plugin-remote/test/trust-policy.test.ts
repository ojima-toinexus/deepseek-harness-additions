import { describe, expect, it } from "vitest"
import { type EffectiveSshHost, TrustPolicy, type TrustResolver } from "../src/host/trust/policy"
import { TrustedRanges } from "../src/shared/trusted-ranges"
import type { SerialTarget, SshTarget } from "../src/shared/types"

const target: SshTarget = {
  name: "web1",
  transport: "ssh",
  kind: "linux",
  host: "web1.lab",
  sshOptions: [],
  secrets: [],
  initCommands: [],
}

const serialTarget: SerialTarget = {
  name: "core-sw",
  transport: "serial",
  kind: "network",
  agent: "lab-mac",
  agentFingerprint: "SHA256:abc",
  device: "/dev/ttyUSB0",
  serial: { baudRate: 9600, dataBits: 8, parity: "none", stopBits: 1, flowControl: "none" },
  lineEnding: "cr",
  secrets: [],
  initCommands: [],
}

interface FakeResolver extends TrustResolver {
  hostCalls: SshTarget[]
  lookupCalls: string[]
}

function resolver(
  effective: EffectiveSshHost,
  addresses: Record<string, string[]> = {},
): FakeResolver {
  const fake: FakeResolver = {
    hostCalls: [],
    lookupCalls: [],
    effectiveHost: async (value) => {
      fake.hostCalls.push(value)
      return effective
    },
    addresses: async (hostName) => {
      fake.lookupCalls.push(hostName)
      return addresses[hostName] ?? []
    },
  }
  return fake
}

const signal = new AbortController().signal

function policy(entries: string[], fake: TrustResolver): TrustPolicy {
  return new TrustPolicy(() => TrustedRanges.parse(entries), fake)
}

describe("TrustPolicy.evaluate", () => {
  it("trusts a host whose resolved addresses are all in a trusted range", async () => {
    const fake = resolver(
      { hostName: "web1.lab", hostKeyAlias: "web1.lab", proxied: false },
      { "web1.lab": ["10.0.0.5", "10.0.0.6"] },
    )
    await expect(policy(["10.0.0.0/8"], fake).evaluate(target, signal)).resolves.toEqual({
      trusted: true,
      trust: { address: "10.0.0.5", range: "10.0.0.0/8", hostKeyAlias: "web1.lab" },
    })
    expect(fake.hostCalls).toEqual([target])
    expect(fake.lookupCalls).toEqual(["web1.lab"])
  })

  it("uses an IP address from the ssh config without a DNS lookup", async () => {
    const fake = resolver({ hostName: "192.168.1.10", hostKeyAlias: "web1", proxied: false })
    await expect(policy(["192.168.1.0/24"], fake).evaluate(target, signal)).resolves.toEqual({
      trusted: true,
      trust: { address: "192.168.1.10", range: "192.168.1.0/24", hostKeyAlias: "web1" },
    })
    expect(fake.lookupCalls).toEqual([])
  })

  it("does not trust a host when one resolved address is outside the ranges", async () => {
    const fake = resolver(
      { hostName: "web1.lab", hostKeyAlias: "web1.lab", proxied: false },
      { "web1.lab": ["10.0.0.5", "203.0.113.7"] },
    )
    await expect(policy(["10.0.0.0/8"], fake).evaluate(target, signal)).resolves.toEqual({
      trusted: false,
      reason: "203.0.113.7 is not in a trusted range",
    })
  })

  it("does not trust a host name that resolves to no address", async () => {
    const fake = resolver({ hostName: "web1.lab", hostKeyAlias: "web1.lab", proxied: false })
    await expect(policy(["10.0.0.0/8"], fake).evaluate(target, signal)).resolves.toEqual({
      trusted: false,
      reason: "web1.lab did not resolve to an IP address",
    })
  })

  it("does not ask the resolver when no range is configured", async () => {
    const fake = resolver({ hostName: "10.0.0.5", hostKeyAlias: "10.0.0.5", proxied: false })
    await expect(policy([], fake).evaluate(target, signal)).resolves.toEqual({
      trusted: false,
      reason: "No trusted destinations are configured",
    })
    expect(fake.hostCalls).toEqual([])
  })

  it("always needs approval behind a jump target", async () => {
    const fake = resolver({ hostName: "10.0.0.5", hostKeyAlias: "10.0.0.5", proxied: false })
    await expect(
      policy(["10.0.0.0/8"], fake).evaluate({ ...target, jump: "bastion" }, signal),
    ).resolves.toEqual({
      trusted: false,
      reason: "A target behind a jump host always needs approval",
    })
    expect(fake.hostCalls).toEqual([])
  })

  it("needs approval when the ssh config sends the host through a proxy", async () => {
    const fake = resolver({ hostName: "10.0.0.5", hostKeyAlias: "10.0.0.5", proxied: true })
    await expect(policy(["10.0.0.0/8"], fake).evaluate(target, signal)).resolves.toEqual({
      trusted: false,
      reason: "The ssh config sends this host through ProxyJump or ProxyCommand",
    })
  })

  it.each([
    "StrictHostKeyChecking=no",
    "UserKnownHostsFile=/dev/null",
    "GlobalKnownHostsFile=/tmp/k",
    "HostKeyAlias=other",
    "stricthostkeychecking=accept-new",
    "VerifyHostKeyDNS=yes",
    "KnownHostsCommand=/bin/true",
    "NoHostAuthenticationForLocalhost=yes",
  ])("needs approval when the model sets %s", async (option) => {
    const fake = resolver({ hostName: "10.0.0.5", hostKeyAlias: "10.0.0.5", proxied: false })
    const decision = await policy(["10.0.0.0/8"], fake).evaluate(
      { ...target, sshOptions: [option] },
      signal,
    )
    expect(decision.trusted).toBe(false)
    expect(decision).toMatchObject({ reason: expect.stringMatching(/host key checks/) })
    expect(fake.hostCalls).toEqual([])
  })
})

describe("TrustPolicy.evaluate when a lookup fails", () => {
  it("shows the card when ssh -G fails", async () => {
    const failing: TrustResolver = {
      effectiveHost: async () => {
        throw new Error("ssh -G could not read the config of the target: bad option")
      },
      addresses: async () => [],
    }
    await expect(policy(["10.0.0.0/8"], failing).evaluate(target, signal)).resolves.toEqual({
      trusted: false,
      reason:
        "Could not check the destination: ssh -G could not read the config of the target: bad option",
    })
  })

  it("shows the card when the host name does not resolve", async () => {
    const failing: TrustResolver = {
      effectiveHost: async () => ({
        hostName: "web1.lab",
        hostKeyAlias: "web1.lab",
        proxied: false,
      }),
      addresses: async () => {
        throw new Error("getaddrinfo ENOTFOUND web1.lab")
      },
    }
    await expect(policy(["10.0.0.0/8"], failing).evaluate(target, signal)).resolves.toEqual({
      trusted: false,
      reason: "Could not check the destination: getaddrinfo ENOTFOUND web1.lab",
    })
  })
})

describe("TrustPolicy with a bad live value", () => {
  const broken = () => TrustedRanges.parse(["lab"])
  const fake = resolver({ hostName: "10.0.0.5", hostKeyAlias: "10.0.0.5", proxied: false })

  it("shows the card and names the bad entry", async () => {
    const decision = await new TrustPolicy(broken, fake).evaluate(target, signal)
    expect(decision).toEqual({
      trusted: false,
      reason: expect.stringMatching(/^trustedDestinations: "lab" is not an IPv4 or IPv6 address/),
    })
    expect(fake.hostCalls).toEqual([])
  })

  it("asks the user about the host key", () => {
    expect(
      new TrustPolicy(broken, fake).allowsHostKey({
        ...target,
        trust: { address: "10.0.0.5", range: "10.0.0.0/8", hostKeyAlias: "web1.lab" },
      }),
    ).toBe(false)
  })
})

describe("TrustPolicy.allowsHostKey", () => {
  const fake = resolver({ hostName: "10.0.0.5", hostKeyAlias: "10.0.0.5", proxied: false })
  const trust = policy(["10.0.0.0/8"], fake)

  it("accepts a new host key of a trusted target that is still in range", () => {
    expect(
      trust.allowsHostKey({
        ...target,
        trust: { address: "10.0.0.5", range: "10.0.0.0/8", hostKeyAlias: "web1.lab" },
      }),
    ).toBe(true)
  })

  it("reads the current ranges on every decision", async () => {
    let entries = ["192.168.0.0/16"]
    const live = new TrustPolicy(() => TrustedRanges.parse(entries), fake)
    const trusted = {
      ...target,
      trust: { address: "10.0.0.5", range: "10.0.0.0/8", hostKeyAlias: "web1.lab" },
    }
    expect(live.allowsHostKey(trusted)).toBe(false)
    expect((await live.evaluate(target, signal)).trusted).toBe(false)
    entries = ["10.0.0.0/8"]
    expect(live.allowsHostKey(trusted)).toBe(true)
    expect((await live.evaluate(target, signal)).trusted).toBe(true)
  })

  it("asks again when the trusted range was removed from the config", () => {
    const narrowed = policy(["192.168.0.0/16"], fake)
    expect(
      narrowed.allowsHostKey({
        ...target,
        trust: { address: "10.0.0.5", range: "10.0.0.0/8", hostKeyAlias: "web1.lab" },
      }),
    ).toBe(false)
  })

  it("asks for a target the user approved and for a serial target", () => {
    expect(trust.allowsHostKey(target)).toBe(false)
    expect(trust.allowsHostKey(serialTarget)).toBe(false)
  })
})
