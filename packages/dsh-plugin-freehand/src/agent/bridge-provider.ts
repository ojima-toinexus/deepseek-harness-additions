import type { Bridge } from "./bridge"
import type { FailureKey, FailureNotices } from "./notices"

const LOG_KEY: FailureKey = "bridge-log"

export type BridgeAccess =
  | { readonly kind: "open"; readonly bridge: Bridge }
  | { readonly kind: "failed"; readonly reason: string }

export type BridgeReport = (level: "error" | "info", message: string) => void

export class BridgeProvider {
  private bridge: Bridge | null = null
  private starting: Promise<Bridge> | null = null
  private failure: string | null = null

  constructor(
    private readonly start: () => Promise<Bridge>,
    private readonly report: BridgeReport,
    private readonly notices: FailureNotices,
  ) {}

  current(): Bridge | null {
    return this.bridge
  }

  failureReason(): string | null {
    return this.failure
  }

  failureNote(): string | null {
    return this.failure === null ? null : `[harness] tools bridge: ${this.failure}`
  }

  async get(): Promise<BridgeAccess> {
    if (this.bridge !== null) return { kind: "open", bridge: this.bridge }
    try {
      const starting = this.starting ?? this.start()
      this.starting = starting
      const bridge = await starting
      this.starting = null
      this.bridge = bridge
      const recovered = this.failure !== null
      this.failure = null
      this.notices.recovered(LOG_KEY)
      if (recovered) this.report("info", "the tools bridge works now")
      return { kind: "open", bridge }
    } catch (error) {
      this.starting = null
      const message = messageOf(error)
      this.failure = message
      if (this.notices.isNew(LOG_KEY, message)) {
        this.report("error", `the tools bridge did not start: ${message}`)
      }
      return { kind: "failed", reason: message }
    }
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
