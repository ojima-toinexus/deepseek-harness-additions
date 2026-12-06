import { lookup } from "node:dns/promises"
import type { SshTarget } from "../../shared/types"
import { runProcess } from "../process"
import { buildConfigQueryArgv } from "../transport/ssh/command"
import { parseSshConfigDump } from "../transport/ssh/config-dump"
import type { EffectiveSshHost, TrustResolver } from "./policy"

const CONFIG_QUERY_TIMEOUT_MS = 10_000

export class SshTrustResolver implements TrustResolver {
  readonly #sshPath: string

  constructor(sshPath: string) {
    this.#sshPath = sshPath
  }

  async effectiveHost(target: SshTarget, signal: AbortSignal): Promise<EffectiveSshHost> {
    const outcome = await runProcess(buildConfigQueryArgv(this.#sshPath, target), {
      signal,
      timeoutMs: CONFIG_QUERY_TIMEOUT_MS,
      env: { LC_ALL: "C" },
    })
    if (outcome.timedOut) throw new Error("ssh -G did not finish in time")
    if (outcome.code !== 0) {
      const detail = outcome.stderr.trim().split("\n").slice(-3).join(" ")
      throw new Error(`ssh -G could not read the config of the target: ${detail}`)
    }
    return parseSshConfigDump(outcome.stdout)
  }

  async addresses(hostName: string): Promise<string[]> {
    const results = await lookup(hostName, { all: true, order: "verbatim" })
    return results.map((result) => result.address)
  }
}
