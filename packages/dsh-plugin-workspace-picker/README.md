# @loutres/dsh-plugin-workspace-picker

Replace the workspace menu of the new session screen in the DeepSeek Harness
Web UI with one that stays easy to use when you have many workspaces: it opens
straight into search, keeps favorite and recent workspaces at the top, shows
the folder of every workspace, and adds a new folder when you type its path.

Install just this plugin:

```sh
dsh plugin add @loutres/dsh-plugin-workspace-picker
```

Or install it with every plugin in the repository through the
[`@loutres/dsh-plugins`](../dsh-plugins) bundle. Enable one or the other: both
insert the same `workspace-picker` row.

## Using the picker

Click the workspace name above the composer on the new session screen. The
menu opens below it with the search field focused (on a touch screen, tap the
field to search, so the on-screen keyboard does not cover the list).

- **Empty search**: ★ Favorites, then the five workspaces whose sessions you
  used most recently (favorites excluded), then every workspace in the sidebar
  order. A favorite or recent workspace also stays in the full list.
- **Each row** shows the workspace name and where it lives, with your home
  folder written as `~`. When the name is the folder name, the row shows the
  parent folder (`24  ~/Documents/2026/11`); otherwise it shows the whole path.
- **Typing a search**: one ranked list. Every space-separated word must appear
  in the name or in the path as the row writes it (with `~` for home), so
  `dsh plug` finds `my-dsh-plugins` and `11/24` finds `~/Documents/2026/11/24`,
  while `home` does not match every workspace under your home folder. An exact name comes first, then prefixes,
  word starts, and other matches; ties go to favorites, then recent use, then
  the sidebar order.
- **Typing a path**: a query that starts with `/` or `~/` lists the folders
  in the folder you are typing in. **Add a folder by path…** at the bottom of
  the menu starts one with `~/`. Click a folder (or press `Tab`) to go into
  it; a path that ends with `/` also offers **This folder**. Each folder has a
  button on the right: **Open** for a folder that is already a workspace,
  **Add** for any other folder, which registers the folder as a workspace and
  selects it. `Enter` does the same for the highlighted folder. While the next
  folder is read, the previous list stays, dimmed. Hidden folders appear when
  the name you type starts with `.`. The menu stays open while a folder is
  being added, and shows the reason if adding fails.

| Key                 | Action                                                 |
| ------------------- | ------------------------------------------------------ |
| `↑` `↓`             | Move the highlight (wraps around)                      |
| `PageUp` `PageDown` | Move by one page                                       |
| `Enter`             | Open the highlighted workspace, or add the folder      |
| `Tab`               | Go into the highlighted folder in a path; else close   |
| `Ctrl+D` / `⌘D`     | Add or remove the highlighted workspace from favorites |
| `Shift+Tab` / `Esc` | Close and return focus to the workspace button         |

`Ctrl+D` replaces the browser's bookmark shortcut only while the menu is open.

## Settings

There is no Settings page. Favorites are saved as workspace paths in the
plugin's settings entry, so they follow you to every browser that opens this
profile; the star buttons write them. To edit the list by hand, change the
`workspace-picker` row in the profile patch:

```yaml
- id: workspace-picker
  name: "@loutres/dsh-plugin-workspace-picker"
  config:
    favorites:
      - /home/me/ghq/github.com/me/my-dsh-plugins
```

A favorite whose workspace is gone disappears from the menu but stays saved,
and comes back when a workspace with the same path is added again.

## How it works

1. The browser half registers the `conversation.hero.workspace` seat at
   priority `-100`, above the shipped picker at `0`. The new session screen
   still owns the workspace button and what a pick means; the plugin only
   draws the menu. Disabling the plugin brings the shipped menu back.
2. Workspaces and sessions come from the seat's `useWorkspaces` and
   `useSessions` hooks. Recent use is the latest update time of a workspace's
   sessions that are not blank.
3. Folder listing goes through `ctx.uiWorkspace.listDirectory`, the same Host
   call the shipped folder dialog uses, and adding a folder calls
   `ctx.workspaces.create`. Path input is offered only while the connection
   may call `directoryPicker/list` and `workspace/create`.
4. The host half only declares the `favorites` schema and turns off the
   generated Settings page.

## Limits

- The shipped **Add workspace…** folder dialog is not in this menu. Only the
  shipped picker can show it, so add folders by typing their path here, or use
  the sidebar's add button for the dialog.
- The menu does not create new folders; create the folder first, then type its
  path.
- Paths are read as POSIX paths (`/` separated), so a Windows Host is not
  supported.
- The workspace button itself still shows only the workspace name.
