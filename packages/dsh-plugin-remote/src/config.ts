import z from "@deepseek-ai/schemastery"

export interface Config {
  sshPath: string
  controlPersistSeconds: number
  execTimeoutMs: number
  execMaxTimeoutMs: number
  maxOutputBytes: number
  blockedSshOptions: string[]
  defaultPromptPattern: string
  sessionIdleMs: number
  sessionSendTimeoutMs: number
  maxSecretRetries: number
  serialAgents: Array<{ name: string; publicKey: string }>
  serialGatewayPath: string
  serialRequestTimeoutMs: number
  serialReplayBytes: number
  trustedDestinations: VolatileValue<string[]>
}

export interface VolatileValue<T> {
  get(): T
}

export const Config = z.object({
  sshPath: z.string().default("ssh").description("The ssh command to run."),
  controlPersistSeconds: z
    .number()
    .step(1)
    .min(0)
    .max(86400)
    .default(600)
    .description("Seconds an unused ControlMaster stays open."),
  execTimeoutMs: z
    .number()
    .step(1)
    .min(1)
    .default(120000)
    .description("Default timeout of remote_exec in milliseconds."),
  execMaxTimeoutMs: z
    .number()
    .step(1)
    .min(1)
    .default(600000)
    .description("Largest timeout remote_exec accepts in milliseconds."),
  maxOutputBytes: z
    .number()
    .step(1)
    .min(1024)
    .default(30000)
    .description("Bytes of tool output kept; the tail is kept."),
  blockedSshOptions: z
    .array(z.string())
    .default(["ProxyCommand", "LocalCommand", "PermitLocalCommand", "KnownHostsCommand", "Match"])
    .description("ssh -o option names the model may not set."),
  defaultPromptPattern: z
    .string()
    .default("[>#$%]\\s*$")
    .description("Default regular expression for an interactive prompt."),
  sessionIdleMs: z
    .number()
    .step(1)
    .min(100)
    .default(2000)
    .description("Silence that ends a wait for interactive output, in milliseconds."),
  sessionSendTimeoutMs: z
    .number()
    .step(1)
    .min(1)
    .default(30000)
    .description("Default wait for remote_session_send in milliseconds."),
  maxSecretRetries: z
    .number()
    .step(1)
    .min(0)
    .max(10)
    .default(2)
    .description("Times a refused password is asked for again."),
  serialAgents: z
    .array(
      z.object({
        name: z.string(),
        publicKey: z.string(),
      }),
    )
    .default([])
    .description(
      'Authorized dsh-serial-agent keys. Add the JSON line that "dsh-serial-agent pubkey" prints under "config:", for example - {"name":"lab-mac","publicKey":"..."}.',
    ),
  serialGatewayPath: z
    .string()
    .default("/remote-serial/agent")
    .description("Path where dsh-serial-agent opens its WebSocket."),
  serialRequestTimeoutMs: z
    .number()
    .step(1)
    .min(1000)
    .default(10000)
    .description("Milliseconds before a request to a serial agent fails."),
  serialReplayBytes: z
    .number()
    .step(1)
    .min(0)
    .default(4096)
    .description("Bytes of earlier console output shown when a session attaches to an open port."),
  trustedDestinations: z
    .array(z.string())
    .default([])
    .description(
      "IP addresses or CIDR blocks, such as 10.0.0.0/8 or fd00::/8. An SSH host whose addresses are all in this list is registered without the approval card, and its new host key is accepted. Targets behind a jump host still need the card.",
    )
    .volatile(),
})
