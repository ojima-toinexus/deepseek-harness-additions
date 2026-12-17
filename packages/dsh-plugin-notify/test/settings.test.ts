import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { DEFAULT_CONFIG } from "../src/client/config"
import type { PushController, PushState } from "../src/client/push"
import { type Notifier, SettingsPage } from "../src/client/SettingsPage"
import type { ConfigForm, NotifyConfig } from "../src/client/types"

type Permission = ReturnType<Notifier["permission"]>

function form(overrides: Partial<NotifyConfig> = {}): ConfigForm<NotifyConfig> {
  const value = { ...DEFAULT_CONFIG, ...overrides }
  return {
    getSnapshot: () => ({ status: "ready", value, revision: 1, writable: true }),
    subscribe: () => () => {},
    set: async () => true,
    unset: async () => true,
  }
}

function notifier(permission: Permission): Notifier {
  return {
    permission: () => permission,
    request: async () => permission,
    test: async () => false,
  }
}

function push(state: PushState): PushController {
  return {
    state: { getSnapshot: () => state, subscribe: () => () => {} },
    start: () => () => {},
    refresh: async () => {},
    enable: async () => {},
    disable: async () => {},
    test: async () => "failed",
  }
}

function render(
  state: PushState,
  permission: Permission,
  overrides: Partial<NotifyConfig> = {},
): string {
  return renderToStaticMarkup(
    createElement(SettingsPage, {
      form: form(overrides),
      t: (key: string) => key,
      notifier: notifier(permission),
      push: push(state),
    }),
  )
}

function button(html: string, label: string): string {
  const match = html.match(new RegExp(`<button[^>]*>${label}</button>`))
  if (match === null) throw new Error(`missing the ${label} button`)
  return match[0]
}

function toggle(html: string, label: string): string {
  const match = html.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`))
  if (match === null) throw new Error(`missing the ${label} switch`)
  return match[0]
}

describe("SettingsPage", () => {
  it("shows the subagent switch right after the finished turns switch", () => {
    const html = render("off", "granted")

    const completion = html.indexOf('aria-label="completion"')
    const subagents = html.indexOf('aria-label="skipCompletionWhileSubagentsRun"')
    const detail = html.indexOf('aria-label="showDetail"')
    expect(completion).toBeGreaterThan(-1)
    expect(subagents).toBeGreaterThan(completion)
    expect(detail).toBeGreaterThan(subagents)
    expect(html).toContain("skipCompletionWhileSubagentsRunHint")
    const subagentSwitch = toggle(html, "skipCompletionWhileSubagentsRun")
    expect(subagentSwitch).toContain('aria-checked="true"')
    expect(subagentSwitch).not.toContain("disabled")
  })

  it("disables the subagent switch while finished turns are off", () => {
    const html = render("off", "granted", { completion: false })

    expect(toggle(html, "skipCompletionWhileSubagentsRun")).toContain("disabled")
  })

  it("explains the Home Screen step instead of claiming an unsupported browser", () => {
    const html = render("needs-install", "unsupported")

    expect(html).toContain("permissionNeedsInstall")
    expect(html).not.toContain("permissionUnsupported")
    expect(button(html, "test")).toContain("disabled")
  })

  it("disables the permission buttons while the app needs an install", () => {
    const html = render("needs-install", "default")

    expect(button(html, "allow")).toContain("disabled")
    expect(button(html, "test")).toContain("disabled")
  })

  it("keeps the unsupported message outside a Home Screen case", () => {
    const html = render("unsupported", "unsupported")

    expect(html).toContain("permissionUnsupported")
    expect(html).not.toContain("permissionNeedsInstall")
  })
})
