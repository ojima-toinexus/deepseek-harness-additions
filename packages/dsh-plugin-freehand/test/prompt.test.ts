import { describe, expect, it } from "vitest"
import { PROGRESS_PROMPT } from "../src/core/progress"
import {
  contextBlock,
  FREEHAND_PROMPT,
  IMAGE_PART,
  INTERACTIVE_NOTE,
  instructionDirectories,
  PROJECT_FILE_NAMES,
  renderPrompt,
  TRANSCRIPT_RULES,
} from "../src/core/prompt"
import type { ContextBlockInput } from "../src/core/types"

describe("system prompt", () => {
  it("keeps Freehand's prompt.md word for word", () => {
    expect(FREEHAND_PROMPT).toBe(
      "You are a coding agent. You run inside a minimal framework: one loop that sends this conversation to you, executes the tools you call, and appends their results. Nothing else is decided for you. How you approach the task, how you use your context, and so on are all yours to manage. We do not restrict how you complete the task; your goal is to complete it as efficiently and accurately as possible, giving it your best effort.\n\nTool: bash.\n\nYour editable context is stored in {transcript_path}. The framework writes it after every turn. You can edit it to remove, shorten or reorganize anything; if the file changes, your version is what gets sent next. Good context management should reduce overhead and remove irrelevant information from the context so you can stay more focused and do better work. To view an image, add it as {image_part} to {transcript_path}; you will see it on the next turn.\n\nAfter each turn the framework appends one line with the turn number, the current context size, tokens and cost so far, and elapsed time. When the task is done, reply without calling a tool: that reply ends the task, so say what was produced and where.\n",
    )
  })

  it("fills in the transcript path and the image item format", () => {
    const prompt = renderPrompt({
      transcriptPath: "/home/me/.dsh/freehand/s1/transcript.json",
      interactive: false,
      progressUpdates: false,
      workingDirectory: "/work",
      creator: false,
    })
    expect(prompt).not.toContain("{transcript_path}")
    expect(prompt).not.toContain("{image_part}")
    expect(prompt).toContain(
      "Your editable context is stored in /home/me/.dsh/freehand/s1/transcript.json. ",
    )
    expect(prompt).toContain(
      `To view an image, add it as ${IMAGE_PART} to /home/me/.dsh/freehand/s1/transcript.json; you will see it on the next turn.`,
    )
    expect(IMAGE_PART).toBe(
      'a user or tool item with the block {"type": "image", "path": "/absolute/file.png"}',
    )
  })

  it("keeps a dollar sign in the transcript path as it is", () => {
    const prompt = renderPrompt({
      transcriptPath: "/home/$&me/$1/transcript.json",
      interactive: false,
      progressUpdates: false,
      workingDirectory: "/work",
      creator: false,
    })
    expect(prompt).toContain("stored in /home/$&me/$1/transcript.json. ")
  })

  it("adds the transcript rules as one paragraph after prompt.md", () => {
    const prompt = renderPrompt({
      transcriptPath: "/t.json",
      interactive: false,
      progressUpdates: false,
      workingDirectory: "/work",
      creator: false,
    })
    expect(prompt.endsWith(`where.\n\n${TRANSCRIPT_RULES}\n\nWorking directory: /work\n`)).toBe(
      true,
    )
    expect(TRANSCRIPT_RULES).not.toContain("\n")
  })

  it("says that ids are labels and that the running turn is not in the file", () => {
    expect(TRANSCRIPT_RULES).toContain(
      'An "id" is a label of the item, not its position and not an order.',
    )
    expect(TRANSCRIPT_RULES).toContain(
      "While a command runs, the file does not hold the current turn; its items are kept after your edited items.",
    )
    expect(TRANSCRIPT_RULES).toContain(
      "You can change the content of user and tool items (text, image and file blocks) and remove items.",
    )
    expect(TRANSCRIPT_RULES).toContain(
      'A user item with a "from" field did not come from the person; it names where it came from, so keep it as it is.',
    )
  })

  it("adds Freehand's interactive note in an interactive session", () => {
    const prompt = renderPrompt({
      transcriptPath: "/t.json",
      interactive: true,
      progressUpdates: false,
      workingDirectory: "/work",
      creator: false,
    })
    expect(prompt.endsWith(`Working directory: /work\n${INTERACTIVE_NOTE}`)).toBe(true)
    expect(INTERACTIVE_NOTE).toBe(
      "\nThis is an interactive session with a person. A reply without a tool call ends your turn and is shown to them; their next message continues the session.\n",
    )
  })

  it("appends Freehand's progress section when progress updates are on", () => {
    const prompt = renderPrompt({
      transcriptPath: "/t.json",
      interactive: true,
      progressUpdates: true,
      workingDirectory: "/work",
      creator: false,
    })
    expect(prompt.endsWith(`${INTERACTIVE_NOTE}${PROGRESS_PROMPT}`)).toBe(true)
  })

  it("leaves the progress section out when progress updates are off", () => {
    const prompt = renderPrompt({
      transcriptPath: "/t.json",
      interactive: true,
      progressUpdates: false,
      workingDirectory: "/work",
      creator: false,
    })
    expect(prompt).not.toContain("## Progress updates")
  })

  it("adds the Creator purpose right after the first sentence", () => {
    const input = {
      transcriptPath: "/t.json",
      interactive: false,
      progressUpdates: false,
      workingDirectory: "/work",
    }
    const plain = renderPrompt({ ...input, creator: false })
    const creator = renderPrompt({ ...input, creator: true })
    expect(creator).toBe(
      plain.replace(
        "You are a coding agent. ",
        "You are a coding agent. You help the user customize DeepSeek Harness itself. ",
      ),
    )
    expect(FREEHAND_PROMPT).not.toContain("customize DeepSeek Harness itself")
  })
})

const environment: ContextBlockInput["environment"] = {
  cwd: "/work/app",
  os: "Linux 6.18.0",
  machine: "x86_64",
  shell: "zsh",
  commandShell: "bash -c",
  date: "2026-12-04",
  gitRoot: null,
}

describe("first message context", () => {
  it("holds the environment alone when there are no instructions", () => {
    expect(
      contextBlock({
        environment,
        sandbox: "workspace-write",
        userInstructions: [],
        projectInstructions: [],
        skills: [],
        bridgeNote: null,
        harness: null,
        maxChars: 40000,
      }),
    ).toBe(
      "<context>\n<environment>\ncwd: /work/app\nos: Linux 6.18.0 (x86_64)\nshell: zsh (commands run in bash -c)\ndate: 2026-12-04\nsandbox: workspace-write (commands can write in the workspace and in the folder of transcript.json)\n</environment>\n</context>\n\n",
    )
  })

  it("puts the harness facts right after the environment for a Creator session", () => {
    expect(
      contextBlock({
        environment,
        sandbox: "workspace-write",
        userInstructions: [],
        projectInstructions: [],
        skills: [],
        bridgeNote: null,
        harness: { checkout: "/opt/dsh/", webGuiUrl: "https://gui.test/" },
        maxChars: 40000,
      }),
    ).toBe(
      [
        "<context>",
        "<environment>",
        "cwd: /work/app",
        "os: Linux 6.18.0 (x86_64)",
        "shell: zsh (commands run in bash -c)",
        "date: 2026-12-04",
        "sandbox: workspace-write (commands can write in the workspace and in the folder of transcript.json)",
        "</environment>",
        "<harness>",
        'Current DeepSeek Harness implementation checkout: "/opt/dsh/".',
        "The checkout location and current working directory are separate values and may differ.",
        'Current DeepSeek Harness Web GUI URL: "https://gui.test/".',
        "You are interacting with the user through this DeepSeek Harness Web GUI.",
        'When the user refers to "this page", "this GUI", or "this app" without naming another target, they mean this GUI.',
        "The browser provides no implicit DOM, route, or screenshot context.",
        "The client-plugin HMR receiver is active, but client-plugin changes reload without a refresh only while `pnpm run dev:web` is also running from this same checkout to rebuild their bundles.",
        "Every other change — the apps/web shell and plain packages — requires rebuilding the affected Web artifacts and verifying this existing URL after a page refresh.",
        "Starting another server does not update this GUI.",
        "The apps/web Vite entry builds the shell but is not a standalone application because only dsh web injects window.__DSH_BOOT__.",
        "</harness>",
        "</context>",
        "",
        "",
      ].join("\n"),
    )
  })

  it("leaves out the rules of the harness context texts", () => {
    const block = contextBlock({
      environment,
      sandbox: "workspace-write",
      userInstructions: [],
      projectInstructions: [],
      skills: [],
      bridgeNote: null,
      harness: { checkout: "/opt/dsh/", webGuiUrl: "https://gui.test/" },
      maxChars: 40000,
    })
    for (const rule of [
      "never infer the working directory",
      "Use pwd",
      "Use this checkout only",
      "Do not start a replacement server",
      "use a managed background job",
    ]) {
      expect(block).not.toContain(rule)
    }
  })

  it("keeps the Web GUI facts when only the checkout is not known", () => {
    const block = contextBlock({
      environment,
      sandbox: "workspace-write",
      userInstructions: [],
      projectInstructions: [],
      skills: [],
      bridgeNote: null,
      harness: { checkout: null, webGuiUrl: "https://gui.test/" },
      maxChars: 40000,
    })
    expect(block).toContain(
      [
        "<harness>",
        "The DeepSeek Harness implementation checkout is not known in this session.",
        'Current DeepSeek Harness Web GUI URL: "https://gui.test/".',
        "You are interacting with the user through this DeepSeek Harness Web GUI.",
      ].join("\n"),
    )
    expect(block).not.toContain("separate values")
  })

  it("says plainly when a harness fact is not known", () => {
    const block = contextBlock({
      environment,
      sandbox: "workspace-write",
      userInstructions: [],
      projectInstructions: [],
      skills: [],
      bridgeNote: null,
      harness: { checkout: null, webGuiUrl: null },
      maxChars: 40000,
    })
    expect(block).toContain(
      [
        "<harness>",
        "The DeepSeek Harness implementation checkout is not known in this session.",
        "The DeepSeek Harness Web GUI URL is not known in this session.",
        "</harness>",
      ].join("\n"),
    )
    expect(block).not.toContain("You are interacting with the user")
  })

  it("leaves the harness section out of a freehand session", () => {
    const block = contextBlock({
      environment,
      sandbox: "workspace-write",
      userInstructions: [],
      projectInstructions: [],
      skills: [],
      bridgeNote: null,
      harness: null,
      maxChars: 40000,
    })
    expect(block).not.toContain("<harness>")
  })

  it("names the git repository and adds user and project instructions in order", () => {
    expect(
      contextBlock({
        environment: { ...environment, gitRoot: "/work" },
        sandbox: "workspace-write",
        userInstructions: [{ path: "/home/me/.dsh/AGENTS.md", text: "\nBe brief.\n" }],
        projectInstructions: [
          { path: "/work/AGENTS.md", text: "Use pnpm." },
          { path: "/work/app/CLAUDE.md", text: "Run tests." },
        ],
        skills: [],
        bridgeNote: null,
        harness: null,
        maxChars: 40000,
      }),
    ).toBe(
      [
        "<context>",
        "<environment>",
        "cwd: /work/app",
        "os: Linux 6.18.0 (x86_64)",
        "shell: zsh (commands run in bash -c)",
        "date: 2026-12-04",
        "git repository: /work",
        "sandbox: workspace-write (commands can write in the workspace and in the folder of transcript.json)",
        "</environment>",
        '<user_instructions path="/home/me/.dsh/AGENTS.md">',
        "Be brief.",
        "</user_instructions>",
        '<project_instructions path="/work/AGENTS.md">',
        "Use pnpm.",
        "</project_instructions>",
        '<project_instructions path="/work/app/CLAUDE.md">',
        "Run tests.",
        "</project_instructions>",
        "</context>",
        "",
        "",
      ].join("\n"),
    )
  })

  it("lists skills as Freehand does, after the instructions", () => {
    const block = contextBlock({
      environment,
      sandbox: "workspace-write",
      userInstructions: [],
      projectInstructions: [],
      bridgeNote: null,
      harness: null,
      skills: [
        {
          name: "use-nix",
          description: "  Tools are not on PATH.\n Use nix.  ",
          path: "/u/.agents/skills/use-nix/SKILL.md",
        },
        { name: "long", description: "x".repeat(600), path: "/s/long/SKILL.md" },
      ],
      maxChars: 40000,
    })
    expect(block).toContain(
      [
        "<skills>",
        "Instructions the person keeps for particular kinds of task, one file each. Read a file when your task matches its description.",
        "- use-nix: Tools are not on PATH. Use nix. (/u/.agents/skills/use-nix/SKILL.md)",
        `- long: ${"x".repeat(500)} (/s/long/SKILL.md)`,
        "</skills>",
        "</context>",
      ].join("\n"),
    )
  })

  it("cuts a long instruction file and names the full file", () => {
    const block = contextBlock({
      environment,
      sandbox: "workspace-write",
      userInstructions: [{ path: "/u/AGENTS.md", text: "abcdef" }],
      projectInstructions: [],
      skills: [],
      bridgeNote: null,
      harness: null,
      maxChars: 4,
    })
    expect(block).toContain(
      '<user_instructions path="/u/AGENTS.md">\nabcd\n…[truncated; full file: /u/AGENTS.md]\n</user_instructions>',
    )
  })
})

describe("instruction directories", () => {
  it("lists the directories from the repository root down to cwd", () => {
    expect(instructionDirectories("/work/app/src", "/work")).toEqual([
      "/work",
      "/work/app",
      "/work/app/src",
    ])
  })

  it("uses cwd alone outside a repository", () => {
    expect(instructionDirectories("/work/app/", null)).toEqual(["/work/app"])
  })

  it("handles the file system root as the repository root", () => {
    expect(instructionDirectories("/a", "/")).toEqual(["/", "/a"])
  })

  it("looks for the same files as DSH, the local ones last", () => {
    expect(PROJECT_FILE_NAMES).toEqual([
      "AGENTS.md",
      "CLAUDE.md",
      "AGENTS.local.md",
      "CLAUDE.local.md",
    ])
  })
})
