# @loutres/dsh-plugin-inbox

An inbox view for the DeepSeek Harness session list, modeled on the T3 Code
sidebar. Every session sits in one flat list, split by what it needs from you:

| Section     | A session is here when                                                 | Order                               |
| ----------- | ---------------------------------------------------------------------- | ----------------------------------- |
| **Pinned**  | you pinned it (the DSH pin)                                            | pin order                           |
| **Active**  | it is your turn: it waits for you, it finished, or nothing is going on | the newest time it came back to you |
| **Working** | the agent or its subagents run and nothing waits for you               | the newest prompt                   |
| **Snoozed** | you snoozed it and the wake time has not come                          | the earliest wake time              |
| **Settled** | you settled it, or nothing happened in it for the auto-settle period   | the newest settle time              |

Another plugin can add its own shelves below **Working** (see
[Gather sessions into a shelf](#gather-sessions-into-a-shelf-from-another-plugin)).

The goal is an empty **Active** section: settle a session when it is done for
now, snooze it when you want to look at it later.

## Use it

The button left of **New session** switches the Workspaces region between
the inbox and the shipped Workspaces browser. The choice is kept per browser.
The Workspaces browser still owns workspace management (add, rename, delete,
reorder, Workspace Tree).

- **Settle**: hover a card and press **Settle**, or use the session menu. The
  session moves to **Settled**. Any new prompt or finished turn brings it back
  to **Active**. **Unsettle** brings it back by hand.
- **Snooze**: hover a card and pick a time. The session hides in **Snoozed**
  and comes back at that time. It comes back early when it asks for an
  approval, a plan review, or an answer, or when a turn fails. A session that
  came back shows **Woke** until you open it.
- **Undo**: settling or snoozing shows a notice with **Undo** for 5 seconds.
- **Search**: the search field filters by title and workspace name, and adds
  sessions whose messages match. Message search needs the DSH full-text index.
  DSH ships it turned off (`openAt: never`). Then the inbox searches only
  titles and workspace names and says so under the results. To turn it on, add
  this to the profile `cordis.patch.yml` and restart DSH:

  ```yaml
  - id: session-query-sqlite
    config:
      path: !!js dshHomePath('cache', 'session-search.db')
      openAt: first-search
  ```

Settle and snooze marks are stored on the Host, so every browser and device
sees the same inbox.

## Settings

| Key              | Default | Meaning                                                                                        |
| ---------------- | ------- | ---------------------------------------------------------------------------------------------- |
| `autoSettleDays` | `7`     | Days without a prompt or a finished turn before a session settles by itself. `0` turns it off. |

Pinned sessions, running sessions, and sessions that wait for you never settle
by themselves.

## Hide sessions from another plugin

A plugin that shows some sessions in its own place can keep them out of the
inbox. The browser half provides an optional Client service,
`inboxVisibility`:

```ts
interface InboxVisibility {
  hide(source: {
    getSnapshot(): ReadonlySet<string>
    subscribe(listener: () => void): () => void
  }): () => void
}
```

`hide` takes a source of session ids and returns its disposer. The inbox
leaves those sessions out of every section, the counts, the search, and the
toggle's attention dot, and follows the source as it changes. Reach the
service with `ctx.inject(["inboxVisibility"], (scope) => ...)` and register
through `scope.effect`, so the plugin keeps working when the inbox is not
installed and unloading either plugin removes the registration. dsh-bots
hides its bot sessions this way.

## Gather sessions into a shelf from another plugin

A plugin can also keep some sessions in the inbox but move them out of the
main list into a shelf of their own. The browser half provides a second
optional Client service, `inboxGroups`:

```ts
interface InboxGroups {
  group(source: {
    getSnapshot(): readonly {
      id: string
      label: string
      sessionIds: readonly string[]
    }[]
    subscribe(listener: () => void): () => void
  }): () => void
}
```

`group` takes a source of groups and returns its disposer. Each group becomes
one shelf below **Working**, with `label` as its title. A shelf starts closed,
and the browser remembers whether you opened it by `id`, so give every group
an id that stays the same and starts with your plugin's name.

- A session of a group moves into the shelf while it would be in **Active**
  or **Working**. Pinned, snoozed and settled sessions stay in **Pinned**,
  **Snoozed** and **Settled**, so settling a session in a shelf moves it to
  **Settled**.
- The shelf title shows how many of its sessions need you, even while the
  shelf is closed. The toggle's attention dot and the search still include
  these sessions.
- When two groups list the same session, the first one wins. Groups with the
  same `id` keep the first. A session that `inboxVisibility` hides stays
  hidden.

Reach the service with `ctx.inject(["inboxGroups"], (scope) => ...)` the same
way as `inboxVisibility`. dsh-bots gathers the Workspace sessions each bot
manages into one shelf per bot this way.

## How it works

- **Host half.** A session projection unit, `inboxActivity`, folds each log
  into three facts: when the open turn started, when the last turn ended, and
  how it ended. The value rides on the Session list rows, so the browser gets
  it without opening a session. Sessions whose cached projections predate the
  plugin have no value until they are opened again; for them the inbox uses
  only the last prompt time, which every list row carries.
- **Marks.** The `inbox` storage domain keeps one record per session with
  `settledAt`, `returnedAt`, `snoozedAt`, and `snoozedUntil`. The Host
  stamps every change with its own clock. A Remote service streams the whole
  mark table and the settings to the browser.
- **Placement.** The browser derives each session's section from the marks,
  the list row, the live status, and the current time. Nothing is written
  back when a session returns to **Active**: a settle mark older than the
  session's latest activity no longer counts.
- **Message search.** When `sessionQuery` is mounted, the Host calls
  `searchSessions` once with an empty query. `SESSION_QUERY_SEARCH_DISABLED`
  means the index is off; `SESSION_QUERY_INVALID_QUERY` means it is on. The
  empty query fails before the index opens, so this check costs nothing. The
  result rides on the snapshot as `capabilities.contentSearch`, and the
  browser calls `session.search` only when it is on.
- **Region.** While the inbox is selected, the plugin registers its own
  component into the `sidebar.workspaces` slot, which shadows the shipped
  browser. Switching back removes the registration. The session menu, the
  rename and archive dialogs, and the workspace picker are the shipped ones.
