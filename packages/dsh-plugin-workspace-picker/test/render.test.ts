import { createElement, createRef } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { catalogEntries } from "../src/client/catalog"
import { createDirectoryStore } from "../src/client/directory"
import { createFavoritesStore } from "../src/client/favorites"
import { PickerMenu, type PickerMenuProps, WorkspacePicker } from "../src/client/Picker"
import type { ConfigForm, WorkspacePickerConfig, WorkspaceView } from "../src/client/types"
import { buildView, type ViewInput } from "../src/client/view"

const HOME = "/home/me"

function workspace(id: string, path: string, title: string, sessionIds: string[]): WorkspaceView {
  return { workspaceId: id, path, title, sessionIds, createdAt: "", updatedAt: "" }
}

const entries = catalogEntries({
  workspaces: [
    workspace("plugins", "/home/me/ghq/my-dsh-plugins", "my-dsh-plugins", ["s1"]),
    workspace("day24", "/home/me/Documents/2026/11/24", "24", []),
  ],
  sessions: { s1: { updatedAt: 10, blank: false } },
  home: HOME,
  defaultName: "Default workspace",
})

const t = (key: string, params?: Record<string, unknown>) =>
  params === undefined ? key : `${key} ${JSON.stringify(params)}`

function view(overrides: Partial<ViewInput> = {}) {
  return buildView({
    entries,
    favorites: ["/home/me/Documents/2026/11/24"],
    query: "",
    phase: "ready",
    home: HOME,
    pathAccess: true,
    directory: { status: "idle" },
    ...overrides,
  })
}

function render(overrides: Partial<PickerMenuProps> = {}): string {
  const props: PickerMenuProps = {
    menuId: "m",
    view: view(),
    query: "",
    activeIndex: 0,
    selectedId: "plugins",
    favorites: new Set(["/home/me/Documents/2026/11/24"]),
    pathAccess: true,
    busyPath: undefined,
    error: undefined,
    stale: false,
    t,
    searchRef: createRef<HTMLInputElement>(),
    listRef: createRef<HTMLDivElement>(),
    onQueryChange: () => {},
    onHighlight: () => {},
    onChoose: () => {},
    onToggleFavorite: () => {},
    onOpenFolder: () => {},
    onStartPath: () => {},
    ...overrides,
  }
  return renderToStaticMarkup(createElement(PickerMenu, props))
}

describe("workspace picker", () => {
  it("renders nothing while the owner keeps it closed", () => {
    const form: ConfigForm<WorkspacePickerConfig> = {
      getSnapshot: () => ({
        status: "ready",
        value: { favorites: [] },
        revision: 1,
        writable: true,
      }),
      subscribe: () => () => {},
      set: async () => true,
      unset: async () => true,
    }
    const html = renderToStaticMarkup(
      createElement(WorkspacePicker, {
        open: false,
        onPick: () => {},
        onClose: () => {},
        useWorkspaces: (select) => select({ items: [], phase: "ready" }),
        useSessions: (select) => select({ byId: {}, phase: "ready" }),
        useRemoteAccess: () => true,
        favorites: createFavoritesStore(form),
        directory: createDirectoryStore(async () => {
          throw new Error("unused")
        }),
        host: { getSnapshot: () => ({ home: HOME }), subscribe: () => () => {} },
        createWorkspace: async () => {
          throw new Error("unused")
        },
        t,
      }),
    )
    expect(html).toBe("")
  })
})

describe("picker menu", () => {
  it("shows the sections with their headings", () => {
    const html = render()
    expect(html).toContain("section.favorites")
    expect(html).toContain("section.recent")
    expect(html).toContain("section.all")
  })

  it("shows each workspace with its location, check and star", () => {
    const html = render()
    expect(html).toContain(">my-dsh-plugins<")
    expect(html).toContain(">~/ghq<")
    expect(html).toContain(">~/Documents/2026/11<")
    expect(html).toContain('role="listbox"')
    expect(html).toMatch(
      /role="option" aria-selected="true"[^>]*title="\/home\/me\/ghq\/my-dsh-plugins"/u,
    )
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('aria-label="favorite.remove {&quot;title&quot;:&quot;24&quot;}"')
    expect(html).toContain(
      'aria-label="favorite.add {&quot;title&quot;:&quot;my-dsh-plugins&quot;}"',
    )
  })

  it("marks the active row for assistive technology", () => {
    const html = render({ activeIndex: 1 })
    expect(html).toContain('aria-activedescendant="m-row-1"')
    expect(html).toMatch(/id="m-row-1"[^>]*data-highlighted=""/u)
  })

  it("offers a button that starts typing a path", () => {
    expect(render()).toMatch(/class="dsh-wp-footer-action"[^>]*>.*path\.start<\/button>/u)
    expect(render({ pathAccess: false })).not.toContain("path.start")
    expect(render({ pathAccess: false })).toContain('placeholder="search.placeholderNoPath"')
  })

  it("dims the folders while the next folder is read", () => {
    expect(render({ stale: true })).toContain("dsh-wp-list-stale")
    expect(render()).not.toContain("dsh-wp-list-stale")
  })

  it("lists folders for a path and tells Add from Open", () => {
    const listing = {
      path: "/home/me/ghq",
      home: HOME,
      crumbs: [],
      entries: [
        { name: "my-dsh-plugins", path: "/home/me/ghq/my-dsh-plugins", hidden: false },
        { name: "other", path: "/home/me/ghq/other", hidden: false },
      ],
      truncated: false,
    }
    const html = render({
      query: "~/ghq/",
      view: view({
        query: "~/ghq/",
        directory: { status: "ready", path: "/home/me/ghq", listing },
      }),
    })
    expect(html).toContain("folder.this")
    expect(html).toContain(">other<")
    expect(html).toMatch(/<button[^>]*class="dsh-wp-tag"[^>]*>folder.open<\/button>/u)
    expect(html).toMatch(/<button[^>]*class="dsh-wp-tag"[^>]*>folder.add<\/button>/u)
    expect(html).toMatch(/aria-describedby="m-hint"/u)
    expect(html).toMatch(/id="m-hint"[^>]*>hint.path/u)
  })

  it("shows the status of the list", () => {
    expect(render({ view: view({ query: "zzz" }), query: "zzz" })).toContain("status.noMatch")
    expect(
      render({
        view: view({
          query: "/nope/x",
          directory: { status: "error", path: "/nope", message: "x" },
        }),
        query: "/nope/x",
      }),
    ).toContain("status.pathError {&quot;location&quot;:&quot;/nope&quot;}")
  })

  it("shows a failed action and the folder being added", () => {
    const html = render({ error: "error.favorites", busyPath: "/home/me/ghq/my-dsh-plugins" })
    expect(html).toContain('role="alert"')
    expect(html).toContain("error.favorites")
    expect(html).toContain('aria-busy="true"')
  })
})
