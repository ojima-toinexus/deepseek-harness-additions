import { createInterface } from "node:readline/promises"
import { Context } from "@deepseek-ai/cordis"
import Authorization from "@deepseek-ai/dsh-authorization"
import { credentialKey } from "@deepseek-ai/dsh-credentials"
import Credentials from "@deepseek-ai/dsh-credentials-local"
import Llm from "@deepseek-ai/dsh-llm"
import * as pi from "@deepseek-ai/dsh-llm-pi-ai"

// Use the same OAuth flow and locked credential store as the running Harness.
const ctx = new Context()
const terminal = createInterface({ input: process.stdin, output: process.stdout })
const controller = new AbortController()
terminal.on("SIGINT", () => controller.abort())

try {
  await ctx.plugin(Credentials, { watch: false })
  await ctx.plugin(Authorization)
  await ctx.plugin(Llm)
  await ctx.plugin(pi, {})

  const result = await ctx.authorization.begin({
    key: credentialKey(pi.name, "openai-codex"),
    method: "oauth",
    signal: controller.signal,
    interaction: {
      notify({ message, url, code }) {
        const instruction = url ? "Open this URL to sign in to Codex for Harness." : message
        console.log([instruction, url, code].filter(Boolean).join("\n"))
      },
      async prompt(prompt) {
        if (prompt.kind === "select") {
          const browser = prompt.options.find((option) => option.id === "browser")
          if (browser) return browser.id
          throw new Error("The installed Codex provider does not offer browser login.")
        }
        return terminal.question(`${prompt.message}\n> `, { signal: prompt.signal })
      },
    },
  })
  if (result.status === "authorized") {
    console.log("Signed in to OpenAI Codex for DeepSeek Harness.")
  } else {
    console.error("Codex sign-in cancelled.")
    process.exitCode = 1
  }
} catch {
  // Upstream token-exchange errors can contain the raw response body.
  console.error("Codex sign-in failed. Run pnpm codex:login to start a new browser login.")
  process.exitCode = 1
} finally {
  terminal.close()
  await ctx.fiber.dispose()
}
