import { describe, expect, it } from "vitest"
import { type ContextPorts, gatherContextBlock } from "../src/agent/context-block"
import type { EnvironmentFacts, HarnessFacts, SkillListing } from "../src/core/types"

function setup(
  files: Record<string, string>,
  directories: string[] = [],
  skills: SkillListing[] = [],
  note: string | null = null,
  harness: HarnessFacts | null = null,
) {
  const environments: [string, string | null][] = []
  const ports: ContextPorts = {
    skills: async () => skills,
    bridgeNote: () => note,
    harness: () => harness,
    isFile: async (path) => path in files,
    userInstructionPaths: ["/home/u/.dsh/AGENTS.md", "/home/u/.agents/AGENTS.md"],
    fileText: async (path) => files[path] ?? null,
    exists: async (path) => path in files || directories.includes(path),
    environment: (cwd, gitRoot): EnvironmentFacts => {
      environments.push([cwd, gitRoot])
      return {
        cwd,
        os: "Linux 6.1",
        machine: "x86_64",
        shell: "zsh",
        commandShell: "bash -c",
        date: "2026-12-04",
        gitRoot,
      }
    },
  }
  return { ports, environments }
}

describe("first message context", () => {
  it("holds the environment, the user's AGENTS.md and the project files from the repository root down", async () => {
    const { ports, environments } = setup(
      {
        "/home/u/.dsh/AGENTS.md": "Be brief.",
        "/repo/AGENTS.md": "Root rules.",
        "/repo/pkg/CLAUDE.md": "Package rules.",
        "/repo/pkg/app/AGENTS.md": "App rules.",
        "/repo/pkg/app/CLAUDE.md": "App rules for Claude.",
        "/repo/pkg/app/AGENTS.local.md": "My local rules.",
      },
      ["/repo/.git"],
    )
    const block = await gatherContextBlock(ports, "/repo/pkg/app", "read-only", 40000)
    expect(environments).toEqual([["/repo/pkg/app", "/repo"]])
    expect(block).toBe(
      [
        "<context>",
        "<environment>",
        "cwd: /repo/pkg/app",
        "os: Linux 6.1 (x86_64)",
        "shell: zsh (commands run in bash -c)",
        "date: 2026-12-04",
        "git repository: /repo",
        "sandbox: read-only (commands cannot write files, so transcript.json cannot be edited)",
        "</environment>",
        '<user_instructions path="/home/u/.dsh/AGENTS.md">',
        "Be brief.",
        "</user_instructions>",
        '<project_instructions path="/repo/AGENTS.md">',
        "Root rules.",
        "</project_instructions>",
        '<project_instructions path="/repo/pkg/CLAUDE.md">',
        "Package rules.",
        "</project_instructions>",
        '<project_instructions path="/repo/pkg/app/AGENTS.md">',
        "App rules.",
        "</project_instructions>",
        '<project_instructions path="/repo/pkg/app/CLAUDE.md">',
        "App rules for Claude.",
        "</project_instructions>",
        '<project_instructions path="/repo/pkg/app/AGENTS.local.md">',
        "My local rules.",
        "</project_instructions>",
        "</context>",
        "",
        "",
      ].join("\n"),
    )
  })

  it("reads the shared ~/.agents/AGENTS.md after the DSH one and skips the same text twice", async () => {
    const { ports } = setup({
      "/home/u/.dsh/AGENTS.md": "Be brief.",
      "/home/u/.agents/AGENTS.md": "Shared rules.",
      "/work/AGENTS.md": "Rules.",
      "/work/CLAUDE.md": "  Rules.\n",
      "/work/CLAUDE.local.md": "Local.",
    })
    const block = await gatherContextBlock(ports, "/work", "read-only", 40000)
    expect(block).toContain(
      '<user_instructions path="/home/u/.dsh/AGENTS.md">\nBe brief.\n</user_instructions>\n<user_instructions path="/home/u/.agents/AGENTS.md">\nShared rules.\n</user_instructions>',
    )
    expect(block).not.toContain("/work/CLAUDE.md")
    expect(block).toContain('<project_instructions path="/work/CLAUDE.local.md">')
  })

  it("keeps one copy when the shared AGENTS.md has the same text as the DSH one", async () => {
    const { ports } = setup({
      "/home/u/.dsh/AGENTS.md": "Be brief.",
      "/home/u/.agents/AGENTS.md": "Be brief.\n",
    })
    const block = await gatherContextBlock(ports, "/work", "read-only", 40000)
    expect(block).not.toContain("/home/u/.agents/AGENTS.md")
  })

  it("reads only the working directory outside a repository", async () => {
    const { ports, environments } = setup({ "/AGENTS.md": "Top.", "/work/AGENTS.md": "Here." })
    const block = await gatherContextBlock(ports, "/work", "read-only", 40000)
    expect(environments).toEqual([["/work", null]])
    expect(block).toContain('<project_instructions path="/work/AGENTS.md">')
    expect(block).not.toContain("Top.")
    expect(block).not.toContain("user_instructions")
  })

  it("lists the skills the model may load whose file is on disk", async () => {
    const { ports } = setup(
      { "/u/skills/a/SKILL.md": "---" },
      [],
      [
        { name: "a", description: "Does a.", path: "/u/skills/a/SKILL.md", modelInvocable: true },
        {
          name: "gone",
          description: "No file.",
          path: "/u/skills/gone/SKILL.md",
          modelInvocable: true,
        },
        { name: "virtual", description: "No path.", path: undefined, modelInvocable: true },
        {
          name: "human",
          description: "User only.",
          path: "/u/skills/a/SKILL.md",
          modelInvocable: false,
        },
      ],
    )
    const block = await gatherContextBlock(ports, "/work", "read-only", 40000)
    expect(block).toContain("- a: Does a. (/u/skills/a/SKILL.md)\n</skills>")
    expect(block).not.toContain("gone")
    expect(block).not.toContain("virtual")
    expect(block).not.toContain("human")
  })

  it("adds the harness facts of a Creator session", async () => {
    const { ports } = setup({}, [], [], null, {
      checkout: "/opt/dsh/",
      webGuiUrl: "https://gui.test/",
    })
    const block = await gatherContextBlock(ports, "/work", "read-only", 40000)
    expect(block).toContain("</environment>\n<harness>\n")
    expect(block).toContain('Current DeepSeek Harness implementation checkout: "/opt/dsh/".')
    expect(block).toContain('Current DeepSeek Harness Web GUI URL: "https://gui.test/".')
    expect(block).toContain(
      "You are interacting with the user through this DeepSeek Harness Web GUI.",
    )
    expect(block).toContain("</harness>\n</context>")
  })

  it("puts the tools bridge note last when the bridge is open", async () => {
    const { ports } = setup({}, [], [], "<tools>\nMore tools.\n</tools>")
    const block = await gatherContextBlock(ports, "/work", "read-only", 40000)
    expect(block.endsWith("<tools>\nMore tools.\n</tools>\n</context>\n\n")).toBe(true)
  })

  it("leaves the tools note out when the bridge is closed", async () => {
    const { ports } = setup({})
    const block = await gatherContextBlock(ports, "/work", "read-only", 40000)
    expect(block).not.toContain("<tools>")
  })

  it("finds a repository whose .git is at the file system root", async () => {
    const { environments, ports } = setup({}, ["/.git"])
    await gatherContextBlock(ports, "/a/b", "read-only", 40000)
    expect(environments).toEqual([["/a/b", "/"]])
  })
})
