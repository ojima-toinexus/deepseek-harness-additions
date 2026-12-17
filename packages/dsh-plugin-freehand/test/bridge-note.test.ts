import { describe, expect, it } from "vitest"
import { bridgeNote, mcpServersOf } from "../src/core/bridge-note"

describe("bridge note", () => {
  it("names the three commands and the call rule", () => {
    const note = bridgeNote([])
    expect(note.startsWith("<tools>\n")).toBe(true)
    expect(note.endsWith("\n</tools>")).toBe(true)
    expect(note).toContain("freehand-tools list")
    expect(note).toContain("freehand-tools schema <tool>")
    expect(note).toContain("freehand-tools call <tool>")
    expect(note).toContain("give it a long enough timeout_s")
    expect(note).toContain("get_goal")
    expect(note).toContain("update_goal")
    expect(note).not.toContain("MCP server")
  })

  it("adds one line per MCP server", () => {
    expect(bridgeNote(["cosense", "files"])).toContain(
      "- MCP server: cosense\n- MCP server: files\n</tools>",
    )
  })

  it("reads server names from MCP tool names", () => {
    expect(
      mcpServersOf([
        "mcp__cosense__search_pages",
        "mcp__files__read",
        "mcp__cosense__create_page",
        "web_search",
        "list_mcp_resources",
        "mcp__broken",
        "mcp__",
      ]),
    ).toEqual(["cosense", "files"])
  })
})
