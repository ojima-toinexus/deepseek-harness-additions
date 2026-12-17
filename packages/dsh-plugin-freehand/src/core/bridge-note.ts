const MCP_PREFIX = "mcp__"
const SERVER_SEPARATOR = "__"

export function mcpServersOf(toolNames: readonly string[]): string[] {
  const servers = new Set<string>()
  for (const name of toolNames) {
    if (!name.startsWith(MCP_PREFIX)) continue
    const rest = name.slice(MCP_PREFIX.length)
    const at = rest.indexOf(SERVER_SEPARATOR)
    if (at <= 0) continue
    servers.add(rest.slice(0, at))
  }
  return [...servers].sort()
}

export function bridgeNote(mcpServers: readonly string[]): string {
  const lines = [
    "<tools>",
    "More tools are reached from bash: `freehand-tools list` lists them, `freehand-tools schema <tool>` shows one with its input schema, and `freehand-tools call <tool> '<JSON arguments>'` calls it (`-` reads the arguments from stdin).",
    "A result is text; an image is saved to a file and its path is printed. A call runs inside this bash command, so give it a long enough timeout_s; a question to the person can wait a long time. In a goal round, `get_goal` reads the current goal and `update_goal` completes it.",
    ...mcpServers.map((server) => `- MCP server: ${server}`),
    "</tools>",
  ]
  return lines.join("\n")
}
