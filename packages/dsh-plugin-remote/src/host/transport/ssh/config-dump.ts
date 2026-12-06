import type { EffectiveSshHost } from "../../trust/policy"

const PROXY_KEYS = new Set(["proxyjump", "proxycommand"])

export function parseSshConfigDump(text: string): EffectiveSshHost {
  let hostName: string | undefined
  let hostKeyAlias: string | undefined
  let proxied = false
  for (const line of text.split("\n")) {
    const space = line.indexOf(" ")
    if (space === -1) continue
    const key = line.slice(0, space).toLowerCase()
    const value = line.slice(space + 1).trim()
    if (key === "hostname") hostName = value
    if (key === "hostkeyalias") hostKeyAlias = value
    if (PROXY_KEYS.has(key) && value.toLowerCase() !== "none") proxied = true
  }
  if (hostName === undefined || hostName.length === 0) {
    throw new Error("ssh -G did not report a hostname for the target")
  }
  return { hostName, hostKeyAlias: hostKeyAlias ?? hostName, proxied }
}
