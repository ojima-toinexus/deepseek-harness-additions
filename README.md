# my-dsh-plugins

Personal plugins for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).
Every plugin is its own npm package and its own bundle, so you can install one
plugin or all of them.

## Harness additions in this branch

Select [Freehand](packages/dsh-plugin-freehand/README.md) in the new-session
menu to let the model edit its working context in `transcript.json`. The Web UI
keeps the original conversation. Freehand uses Bash and a tools bridge.
Automatic compaction is off. Use `/compact` for a manual summary.

To make Freehand the default for new sessions, choose it in the Web UI's
agent preset settings. If [Mode memory](packages/dsh-plugin-mode-memory/README.md)
has saved a different preset for a project, select Freehand once in that
project as well.

To install 13 academic skills on macOS or Linux, run the following command with
Python 3 and Git. Omit `--project .` for a user-wide installation only.

```sh
python3 scripts/install-academic-skills.py --project .
```

The installer fetches pinned revisions of
[voidful/academic-skills](https://github.com/voidful/academic-skills/tree/71e9c42c60636602e87985f4306d134a3b63809e)
(MIT) and
[Imbad0202/academic-research-skills](https://github.com/Imbad0202/academic-research-skills/tree/97ae9e7961b6efd1faf6b3b9161c8460fa3dccd0)
(CC BY-NC 4.0). It keeps their original files under the Harness home
(`~/.dsh` by default), registers the skill directories, and can be run again.
In the composer, try `/paper-reading`, `/deep-research`, or `/academic-paper`.

## Use Codex models in Harness

Enable the built-in `openai-codex` provider in the web profile. Add the row
from the [Codex profile example](examples/openai-codex/cordis.patch.yml) to
`$DSH_HOME/profiles/web/cordis.patch.yml` (`DSH_HOME` defaults to `~/.dsh`).
If your profile already configures `llm-pi-ai`, add only the `openai-codex`
entry to its existing `config.providers` map.

In this checkout, run the following as the same user and with the same
`DSH_HOME` as the Harness server.

```sh
pnpm install --frozen-lockfile
pnpm codex:login
```

Open the URL printed in your terminal and complete the browser sign-in. Harness
stores and refreshes the grant in its local credential store. In the composer,
select **OpenAI Codex** and a model available to your account. Restart Harness
if the provider does not appear after updating the profile.

## Upstream packages

Install a single plugin:

```sh
dsh plugin add @loutres/dsh-plugin-notify
```

Install every plugin in this repository in one step:

```sh
dsh plugin add @loutres/dsh-plugins
```

Enable one or the other for a given plugin: the bundle and the plugin's own
bundle insert the same row id, so selecting both inserts that row twice.

## Plugins

| Plugin                                                                               | Title               | Row id                | What it does                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------ | ------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@loutres/dsh-plugin-advisor`](packages/dsh-plugin-advisor)                         | Advisor             | `advisor`             | Gives the agent an `advisor` tool that asks a stronger model, set in Settings, for a plan, a correction, or a final check, with the whole conversation as context.                                                                          |
| [`@loutres/dsh-plugin-background`](packages/dsh-plugin-background)                   | Background image    | `background`          | Paints an image behind the whole Web UI, with panel opacity, dim and blur controls.                                                                                                                                                         |
| [`@loutres/dsh-plugin-claude-subscription`](packages/dsh-plugin-claude-subscription) | Claude subscription | `claude-subscription` | Unofficial. Adds your own Claude subscription as a model provider, through the official `claude` CLI.                                                                                                                                       |
| [`@loutres/dsh-plugin-claude-usage`](packages/dsh-plugin-claude-usage)               | Claude usage        | `claude-usage`        | Shows the remaining Claude subscription usage in a sidebar footer row or rail ring, when `claude-subscription` is enabled.                                                                                                                  |
| [`@loutres/dsh-plugin-daily-workspace`](packages/dsh-plugin-daily-workspace)         | Daily workspace     | `daily-workspace`     | Creates today's `~/Documents/YYYY/MM/DD` folder and registers its year, month, and day folders as workspaces, so Workspace Tree grouping shows 2026 → 11 → 20 → sessions. **Open today** in the sidebar foot opens it.                      |
| [`@loutres/dsh-plugin-edit-message`](packages/dsh-plugin-edit-message)               | Edit message        | `edit-message`        | Adds Edit beside Copy on your sent messages: the conversation restarts from just before that message with the edited text, and the old version is archived.                                                                                 |
| [`@loutres/dsh-plugin-exa`](packages/dsh-plugin-exa)                                 | Exa web search      | `exa`                 | Adds Exa as the web search and fetch provider, with a Settings page for the API key and the search options.                                                                                                                                 |
| [`@loutres/dsh-plugin-inbox`](packages/dsh-plugin-inbox)                             | Inbox               | `inbox`               | Shows sessions as an inbox in the Workspaces region: Pinned, Active, Working, Snoozed, and Settled. Settle or snooze a session so Active holds only what needs you; the button left of New session switches back to the Workspaces browser. |
| [`@loutres/dsh-plugin-mobile`](packages/dsh-plugin-mobile)                           | Mobile              | `mobile`              | Adds phone refinements to the Web UI (keyboard fit, Enter adds a line, drawer swipes, long press menus, notches) and makes it an installable app with a service worker and an offline page.                                                 |
| [`@loutres/dsh-plugin-model-picker`](packages/dsh-plugin-model-picker)               | Model picker        | `model-picker`        | Replaces the composer model selector with a searchable one: favorites and recent models first, every provider grouped, effort in the same menu.                                                                                             |
| [`@loutres/dsh-plugin-mode-memory`](packages/dsh-plugin-mode-memory)                 | Mode memory         | `mode-memory`         | Remembers the agent preset each project last used and gives it to new blank sessions of that project, so a project keeps its mode.                                                                                                          |
| [`@loutres/dsh-plugin-notify`](packages/dsh-plugin-notify)                           | Notifications       | `notify`              | Notifies you when an approval, a question, or a finished turn needs you: in the browser while the page is in the background, and by Web Push to devices that turn it on.                                                                    |
| [`@loutres/dsh-plugin-playwright`](packages/dsh-plugin-playwright)                   | Playwright          | `playwright`          | Gives each top-level session its own isolated Playwright browser context, with browser automation tools from Playwright MCP.                                                                                                                |
| [`@loutres/dsh-plugin-remote`](packages/dsh-plugin-remote)                           | Remote hosts        | `remote`              | Works on remote SSH hosts and on serial consoles behind `dsh-serial-agent`: commands, files, and interactive shells, with passwords typed in a masked card.                                                                                 |
| [`@loutres/dsh-plugin-restart`](packages/dsh-plugin-restart)                         | Restart             | `restart`             | Gives Creator sessions a `restart_harness` tool that restarts DeepSeek Harness through the service supervisor and resumes the session that asked.                                                                                           |
| [`@loutres/dsh-plugin-scratchpad`](packages/dsh-plugin-scratchpad)                   | Scratchpad          | `scratchpad`          | Opens a session in a new empty directory registered as its own workspace, for work outside any repository; archiving moves the directory aside.                                                                                             |
| [`@loutres/dsh-plugin-task-board`](packages/dsh-plugin-task-board)                   | Task board          | `task-board`          | Adds a task board to each project. `/task` sends a card to the agent, and the agent comments on the card and moves it with the `task_board` tool. Worktree sessions share the main checkout's board.                                        |
| [`@loutres/dsh-plugin-workspace-picker`](packages/dsh-plugin-workspace-picker)       | Workspace picker    | `workspace-picker`    | Replaces the new session workspace menu with a searchable one: favorites and recent workspaces first, each row with its folder, and folders added by typing a path with completion.                                                         |

Row ids are the configuration namespaces. Disable a plugin by setting `disabled: true` on its row in the profile patch, or uninstall the bundle. Each plugin package name in the table is also the install spec for that plugin alone.

## Presets

| Preset id     | Name            | What it is                                                                                                                                                    |
| ------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `creator-ptc` | `Creator (PTC)` | The shipped Creator preset, with PTC tool presentation: the model calls every tool through `run_code` and a generated SDK instead of native function calling. |

A preset is a full copy of a shipped preset, because a preset cannot inherit from another. Re-copy the child list (and keep the single `tool-registry-ptc` row) when a DSH upgrade changes the Creator preset it mirrors.

## Requirements

- DeepSeek Harness `>=0.3.0-rc.3 <0.4.0`. The plugins use the tool
  registries, the client slot markup and the React 19 client runtime that
  `0.3.0` ships, so older releases do not work.
- Node.js 24.22.3 or a newer 24.x release, as DeepSeek Harness 0.3.0-rc.3
  requires.
- pnpm 12 (the repository pins `pnpm@12.9.0` in `package.json`).

On NixOS, `nix develop` provides Node, pnpm and git:

```sh
nix develop
pnpm install
```

## Development

```sh
pnpm install
pnpm build        # builds packages/*/src into packages/*/lib
pnpm dev          # esbuild watch mode
pnpm typecheck
pnpm lint
pnpm test
```

The two halves of a client plugin are unusual and the build script handles the
format for you:

- the host half is an ESM module (`lib/index.js`) that the Loader imports;
- the browser half must be a **classic script** that calls
  `window.__ModuleLoader__.load({ id, factory })` synchronously. `scripts/build.mjs`
  bundles the browser entry as CommonJS (React stays external) and wraps it in
  that factory.
- `packages/*/src/worker/*.ts` build to `lib/<name>.js` as **classic scripts**
  for service workers (the mobile plugin's `src/worker/sw.ts` becomes
  `lib/sw.js`).

To try the working tree against a live profile, link the package instead of
publishing:

```sh
pnpm link-profile web                                    # every plugin
dsh plugin add link:$PWD/packages/dsh-plugin-notify      # just one
```

`pnpm link-profile <profile>` runs
`dsh plugin --profile <profile> add link:$PWD/packages/dsh-plugins link:$PWD`
and refuses a profile name that is not a plain directory name. The second link,
the checkout root, matters as much as the first: DSH sends an import of a
`@deepseek-ai/*` package to its own installation only for files under a linked
directory. The plugins live in the `packages/dsh-plugin-*` directories beside
the `packages/dsh-plugins` bundle, so without the root they load the
repository's own copies of those packages. Two copies of a package such as
`@deepseek-ai/dsh-scope` do not share their state, and tool scoping then breaks
in ways that look unrelated: tool hooks run for every agent, and a vault guard
can block every bash call.

Rebuilding `lib/client.js` is enough for the open page to hot-swap the plugin
(the client HMR watcher polls the artifact); host-half changes need a profile
recomposition or a restart.

## Adding a plugin

```sh
pnpm new-plugin my-thing
```

The generator creates `packages/dsh-plugin-my-thing`, adds it as a workspace
dependency of the bundle, appends its row to
`packages/dsh-plugins/cordis.patch.yml`, and writes the one-row
`cordis.patch.yml` that makes the package installable on its own. It also
writes the display files with TODO text and a grey placeholder icon. Then edit
the generated source, fill in the TODO text, draw the icon, and run
`pnpm build` and `pnpm test`.

### Conventions

[`test/packages.test.ts`](test/packages.test.ts) checks every package against
these rules, so `pnpm test` fails when a plugin drifts:

- **Display text.** `locale/en.json` and `locale/ja.json` hold `meta.title`
  and `meta.description`, which Plugins and Settings show. Titles are sentence
  case (`Model picker`, not `Model Picker`). Japanese text writes
  「セッション」, not `Session`.
- **package.json description.** One sentence that names DeepSeek Harness, for
  npm.
- **Icon.** `icon.svg` is 64×64 with a rounded 60×60 tile as its first shape,
  a white glyph on top, and a `<title>` equal to the English title. Every tile
  color stays clearly apart from the others.
- **Client copy.** `src/client/i18n.ts` exports `en` and `ja` with the same
  keys, and the browser half registers both.
- **Manifest.** Every package exports `./locale/*.json` and `./icon`, lists
  them in `files`, ships `LICENSE`, builds in `prepublishOnly`, and asks for
  the same version range of a shared dependency.
- **DSH imports.** Every `@deepseek-ai/*` package a host source loads at
  runtime is in `peerDependencies` or `dependencies`. Type-only imports do not
  count, and neither do the browser, worker and standalone halves: the page
  module table and the bundler supply those packages.

Each plugin is its own package: the client module loader resolves exactly one
`exports["./client"]` per package, so separate UI plugins must live in separate
packages. The `@loutres/dsh-plugins` bundle stays the one-command install for
everything; each plugin package is also installable alone.

## Serial agent

[`serial-agent/`](serial-agent) holds `dsh-serial-agent`, the Go daemon that
lets the remote plugin reach serial consoles on client PCs. It is not an npm
package; the root flake ships it:

```sh
nix run github:1outres/my-dsh-plugins#dsh-serial-agent -- pubkey
```

The flake also exports `nixosModules.dsh-serial-agent`,
`darwinModules.dsh-serial-agent`, and `homeModules.dsh-serial-agent`. See [`serial-agent/README.md`](serial-agent/README.md).

## Releasing

Keep every package on the same version, then push a `v*` tag:

```sh
git tag v0.2.0
git push origin v0.2.0
```

[`.github/workflows/release.yml`](.github/workflows/release.yml) runs
typecheck, lint, tests and the build, refuses a tag that does not match every
`package.json` version, and publishes the workspace to npm with provenance. It
needs an `NPM_TOKEN` repository secret: an npm automation token allowed to
publish the `@loutres` scope.

To publish from a local checkout instead:

```sh
pnpm release   # build, then pnpm -r publish --access public
```

`pnpm` replaces the bundle's `workspace:*` dependency with the published
version, so the plugins are published before the bundle.

## Layout

```
packages/
  dsh-plugins/            @loutres/dsh-plugins — the bundle (patch + dependencies)
  dsh-plugin-background/  @loutres/dsh-plugin-background — host + browser halves
  dsh-plugin-claude-subscription/
                          @loutres/dsh-plugin-claude-subscription — LLM provider on the `claude` CLI
  dsh-plugin-claude-usage/
                          @loutres/dsh-plugin-claude-usage — Claude usage in the sidebar footer
  dsh-plugin-daily-workspace/
                          @loutres/dsh-plugin-daily-workspace — today's folder and its year/month/day as workspaces, plus the Open today footer button
  dsh-plugin-edit-message/
                          @loutres/dsh-plugin-edit-message — edit a sent message and restart from it
  dsh-plugin-exa/         @loutres/dsh-plugin-exa — Exa web search and fetch provider and its settings page
  dsh-plugin-inbox/       @loutres/dsh-plugin-inbox — inbox view of sessions with settle, snooze and auto-settle
  dsh-plugin-mobile/      @loutres/dsh-plugin-mobile — phone refinements, keyboard fit, PWA service worker
  dsh-plugin-model-picker/
                          @loutres/dsh-plugin-model-picker — searchable composer model picker
  dsh-plugin-mode-memory/ @loutres/dsh-plugin-mode-memory — per-project agent preset memory
  dsh-plugin-notify/      @loutres/dsh-plugin-notify — browser notifications and Host-sent Web Push
  dsh-plugin-playwright/  @loutres/dsh-plugin-playwright — isolated Playwright browser per session
  dsh-plugin-remote/      @loutres/dsh-plugin-remote — remote SSH tools, password cards, interactive sessions
  dsh-plugin-restart/     @loutres/dsh-plugin-restart — Creator tool that restarts the Harness and resumes the asking session
  dsh-plugin-scratchpad/  @loutres/dsh-plugin-scratchpad — scratch directories as workspaces
  dsh-plugin-task-board/  @loutres/dsh-plugin-task-board — per-project task board, /task command and task_board tool
  dsh-plugin-workspace-picker/
                          @loutres/dsh-plugin-workspace-picker — searchable new session workspace menu
serial-agent/             dsh-serial-agent — Go daemon that serves client PC serial ports to the remote plugin (Nix flake)
test/
  packages.test.ts        repository conventions every package follows
  imports.test.ts         every host source declares the DSH packages it loads
  link-profile.test.ts    profile name checks and the links to add
  new-plugin.test.ts      plugin generator
scripts/
  build.mjs               esbuild host/client/standalone build + client wrapper
  link-profile.mjs        links the bundle and the checkout root into a profile
  new-plugin.mjs          plugin generator
```

Every `packages/dsh-plugin-*` directory ships its own one-row
`cordis.patch.yml`, which is what makes the package a bundle that installs
alone.

## License

MIT
