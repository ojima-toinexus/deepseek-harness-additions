import { isIP } from "node:net"
import { splitSshOption } from "../../shared/ssh-options"
import { TrustedRangeError, type TrustedRanges } from "../../shared/trusted-ranges"
import type { RemoteTarget, SshTarget, SshTrust } from "../../shared/types"

export interface EffectiveSshHost {
  hostName: string
  hostKeyAlias: string
  proxied: boolean
}

export interface TrustResolver {
  effectiveHost(target: SshTarget, signal: AbortSignal): Promise<EffectiveSshHost>
  addresses(hostName: string): Promise<string[]>
}

export type TrustDecision = { trusted: true; trust: SshTrust } | { trusted: false; reason: string }

const HOST_KEY_OPTIONS = new Set(
  [
    "StrictHostKeyChecking",
    "UserKnownHostsFile",
    "GlobalKnownHostsFile",
    "HostKeyAlias",
    "KnownHostsCommand",
    "VerifyHostKeyDNS",
    "NoHostAuthenticationForLocalhost",
  ].map((name) => name.toLowerCase()),
)

export class TrustPolicy {
  readonly #ranges: () => TrustedRanges
  readonly #resolver: TrustResolver

  constructor(ranges: () => TrustedRanges, resolver: TrustResolver) {
    this.#ranges = ranges
    this.#resolver = resolver
  }

  async evaluate(target: SshTarget, signal: AbortSignal): Promise<TrustDecision> {
    const read = this.#readRanges()
    if ("reason" in read) return untrusted(read.reason)
    const { ranges } = read
    if (ranges.isEmpty) return untrusted("No trusted destinations are configured")
    if (target.jump !== undefined) {
      return untrusted("A target behind a jump host always needs approval")
    }
    const hostKeyOption = target.sshOptions
      .map((option) => splitSshOption(option).key)
      .find((key) => HOST_KEY_OPTIONS.has(key.toLowerCase()))
    if (hostKeyOption !== undefined) {
      return untrusted(`The ssh option ${hostKeyOption} changes the host key checks`)
    }
    try {
      return await this.#checkDestination(target, ranges, signal)
    } catch (error) {
      if (signal.aborted) throw error
      const detail = error instanceof Error ? error.message : String(error)
      return untrusted(`Could not check the destination: ${detail}`)
    }
  }

  async #checkDestination(
    target: SshTarget,
    ranges: TrustedRanges,
    signal: AbortSignal,
  ): Promise<TrustDecision> {
    const effective = await this.#resolver.effectiveHost(target, signal)
    if (effective.proxied) {
      return untrusted("The ssh config sends this host through ProxyJump or ProxyCommand")
    }
    const addresses =
      isIP(effective.hostName) === 0
        ? await this.#resolver.addresses(effective.hostName)
        : [effective.hostName]
    const first = addresses[0]
    if (first === undefined) {
      return untrusted(`${effective.hostName} did not resolve to an IP address`)
    }
    const outside = addresses.find((address) => ranges.match(address) === undefined)
    if (outside !== undefined) return untrusted(`${outside} is not in a trusted range`)
    return {
      trusted: true,
      trust: {
        address: first,
        range: ranges.match(first) as string,
        hostKeyAlias: effective.hostKeyAlias,
      },
    }
  }

  allowsHostKey(target: RemoteTarget): boolean {
    if (target.transport !== "ssh" || target.trust === undefined) return false
    const read = this.#readRanges()
    if ("reason" in read) return false
    return read.ranges.match(target.trust.address) !== undefined
  }

  #readRanges(): { ranges: TrustedRanges } | { reason: string } {
    try {
      return { ranges: this.#ranges() }
    } catch (error) {
      if (!(error instanceof TrustedRangeError)) throw error
      return { reason: `trustedDestinations: ${error.message}` }
    }
  }
}

function untrusted(reason: string): TrustDecision {
  return { trusted: false, reason }
}
