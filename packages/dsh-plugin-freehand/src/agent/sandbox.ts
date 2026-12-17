import { sandboxDescription } from "../core/prompt"
import type { SandboxMode } from "../core/types"

export class SandboxNotices {
  private readonly modes = new Map<string, SandboxMode>()

  told(sessionId: string, mode: SandboxMode): void {
    this.modes.set(sessionId, mode)
  }

  noteFor(sessionId: string, mode: SandboxMode): string | null {
    if (this.modes.get(sessionId) === mode) return null
    this.modes.set(sessionId, mode)
    return `[harness] sandbox mode: ${sandboxDescription(mode)}.`
  }
}
