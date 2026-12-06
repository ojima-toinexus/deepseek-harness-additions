import type { RemotePromptRequest, RemoteTarget } from "../shared/types"

export function summaryTargetOf(prompt: RemotePromptRequest): RemoteTarget | undefined {
  const target = prompt.target
  if (target === undefined) return undefined
  if (prompt.kind === "register") return target
  if (prompt.kind === "secret" && target.transport === "ssh" && target.trust !== undefined) {
    return target
  }
  return undefined
}
