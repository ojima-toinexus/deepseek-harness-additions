import type { Context } from "@deepseek-ai/cordis"
import type {} from "@deepseek-ai/dsh-host-webserver"
import type {} from "@deepseek-ai/dsh-subagent"
import type {} from "@deepseek-ai/dsh-workspace"
import { Config } from "./config"
import { PromptBroker } from "./host/prompts/broker"
import { RemotePromptService } from "./host/prompts/service"
import { type HostRuntime, RootRuntimes, type RuntimeConfig } from "./host/runtime"
import { SecretStore } from "./host/secrets/store"
import { type AuthorizedSerialAgent, SerialAgents } from "./host/serial/agents"
import { SerialGateway } from "./host/serial/gateway"
import { parseAgentPublicKey, type SerialAgentKey } from "./host/serial/identity"
import { remoteTargetsProjection } from "./host/targets/projection"
import { registerTools } from "./host/tools/index"
import { AskpassServer } from "./host/transport/ssh/askpass-server"
import { TrustPolicy } from "./host/trust/policy"
import { SshTrustResolver } from "./host/trust/ssh-resolver"
import { isValidTargetName } from "./shared/target"
import { TrustedRanges } from "./shared/trusted-ranges"

export const name = "remote"

export const inject = ["tools", "sessionProjections", "subagents"]

interface SettingsLike {
  configure(presentation: { auto?: boolean }, owner?: unknown): () => void
}

export { Config }

/** Host half: tools, SSH and serial connections, in-memory passwords, and the card bridge. */
export async function apply(ctx: Context, config: Config): Promise<void> {
  if (!config.serialGatewayPath.startsWith("/")) {
    throw new Error('serialGatewayPath must start with "/"')
  }
  parseTrustedDestinations(config.trustedDestinations.get())
  const trust = new TrustPolicy(
    () => TrustedRanges.parse(config.trustedDestinations.get()),
    new SshTrustResolver(config.sshPath),
  )
  const authorized = authorizeSerialAgents(config.serialAgents)
  const serial = new SerialAgents(authorized)
  const gateway = new SerialGateway(serial, {
    path: config.serialGatewayPath,
    requestTimeoutMs: config.serialRequestTimeoutMs,
  })
  const resolved: RuntimeConfig = {
    sshPath: config.sshPath,
    controlPersistSeconds: config.controlPersistSeconds,
    execTimeoutMs: Math.min(config.execTimeoutMs, config.execMaxTimeoutMs),
    execMaxTimeoutMs: config.execMaxTimeoutMs,
    maxOutputBytes: config.maxOutputBytes,
    blockedSshOptions: [...config.blockedSshOptions],
    defaultPromptPattern: config.defaultPromptPattern,
    sessionIdleMs: config.sessionIdleMs,
    sessionSendTimeoutMs: Math.min(config.sessionSendTimeoutMs, config.execMaxTimeoutMs),
    maxSecretRetries: config.maxSecretRetries,
    serialReplayBytes: config.serialReplayBytes,
  }
  const handle = await ctx.sessionProjections.register(remoteTargetsProjection)
  const askpass = await AskpassServer.create()
  const broker = new PromptBroker()
  const secrets = new SecretStore()
  let runtimes: RootRuntimes | undefined
  const host: HostRuntime = {
    config: resolved,
    handle,
    logger: { warn: (message) => ctx.logger.warn(message) },
    broker,
    secrets,
    askpass,
    serial,
    trust,
    runtimeFor: (agent) => {
      if (runtimes === undefined) throw new Error("The remote plugin is still starting")
      return runtimes.get(agent)
    },
    disposeSession: async (sessionId) => {
      if (runtimes === undefined) return
      await runtimes.disposeSession(sessionId)
    },
    disposeAll: async () => {
      if (runtimes === undefined) return
      await runtimes.disposeAll()
    },
  }
  runtimes = new RootRuntimes(host)
  new RemotePromptService(ctx, broker)
  registerTools(ctx, host)
  ctx.inject(["settings"], (settingsCtx) => {
    const settings = (settingsCtx as Context & { settings: SettingsLike }).settings
    settingsCtx.effect(
      () => settings.configure({ auto: false }, ctx.fiber),
      "remote: settings page policy",
    )
  })
  ctx.inject(["webServer"], (webCtx) => {
    webCtx.effect(() => gateway.attach(webCtx.webServer), "remote: serial agent gateway")
  })

  ctx.on("session/disposed", (session) => {
    void host.disposeSession(session.id)
  })
  ctx.on("workspace/session-stop", ({ sessionId }) => host.disposeSession(sessionId))

  ctx.effect(
    () => async () => {
      broker.dispose()
      serial.closeAll()
      await host.disposeAll()
      gateway.dispose()
      await askpass.dispose()
    },
    "remote: connections and passwords",
  )
}

function parseTrustedDestinations(entries: readonly string[]): TrustedRanges {
  try {
    return TrustedRanges.parse(entries)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`trustedDestinations: ${detail}`)
  }
}

/** Validate the agent keys once at load; a bad entry fails the whole plugin. */
function authorizeSerialAgents(
  entries: readonly { name: string; publicKey: string }[],
): AuthorizedSerialAgent[] {
  const names = new Set<string>()
  const fingerprints = new Set<string>()
  return entries.map((entry) => {
    if (!isValidTargetName(entry.name)) {
      throw new Error(
        `serialAgents: ${JSON.stringify(entry.name)} is not a valid agent name; use 1 to 32 lowercase letters, digits, or hyphens`,
      )
    }
    if (names.has(entry.name)) {
      throw new Error(
        `serialAgents: the name ${JSON.stringify(entry.name)} is given more than once`,
      )
    }
    names.add(entry.name)
    let key: SerialAgentKey
    try {
      key = parseAgentPublicKey(entry.publicKey)
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      throw new Error(
        `serialAgents: the publicKey of ${JSON.stringify(entry.name)} is invalid: ${detail}`,
      )
    }
    if (fingerprints.has(key.fingerprint)) {
      throw new Error(
        `serialAgents: the key of ${JSON.stringify(entry.name)} is given more than once`,
      )
    }
    fingerprints.add(key.fingerprint)
    return { name: entry.name, key }
  })
}
