# @loutres/dsh-plugin-freehand

Runs DeepSeek Harness agents the way the
[Freehand](https://github.com/microsoft/FreeHand) harness runs its model:
one tool, a short prompt, and a context that the model manages itself by
editing a file.

```sh
dsh plugin add @loutres/dsh-plugin-freehand
```

Or install it with every plugin in the repository through the
[`@loutres/dsh-plugins`](../dsh-plugins) bundle. Enable one or the other: both
insert the same `freehand` row. That row registers two presets, `freehand`
and its Creator variant `freehand-creator` (see
[The Freehand Creator preset](#the-freehand-creator-preset)).

> **Status:** built and covered by unit tests, a scripted run of the real DSH
> agent loop, and a scripted goal round that completes through the tools
> bridge. It has not been tried on a full DSH installation yet.

## What the model sees

An agent of the `freehand` preset sees only four things:

1. **A short system prompt.** It is Freehand's `prompt.md` word for word,
   with the path of the transcript file and the format of an image item filled
   in, one paragraph with the edit rules below, and a `Working directory: ...`
   line with the session's real working directory (so it does not live only in
   the first message, which the model may remove). Interactive sessions also
   get Freehand's note that a reply without a tool call ends the turn, and the
   progress section below.
2. **One tool, `bash(command, description, timeout_s?)`.** The schema is
   Freehand's interactive one: `description` is required in the schema, with
   Freehand's exact text, but a call without it still runs, as in Freehand. It runs the command with
   `bash -c` in the session's working directory under the host sandbox and
   returns stdout and stderr together, followed by `[exit N, T.Ts]` or
   `[killed after Ns timeout]`. `timeout_s` defaults to 120 and must be
   between 1 and 86400 seconds; a bad value runs nothing and says why. A
   timeout kills the command and every process it started. A command killed by
   a signal from outside shows a negative exit code, as in Freehand. Output
   longer than `toolOutputMaxChars` is cut in the middle, and the full output
   is saved to `<DSH home>/freehand/<session id>/output/<call id>.txt`, whose
   path is shown. Under the host sandbox (read-only or workspace-write mode),
   processes started in the background stop when the command returns, because
   the sandbox ends with the command; wait for a long job with a long
   `timeout_s` instead. With full access, a job started with
   `nohup CMD > LOG 2>&1 &` keeps running after the command returns, until
   DSH stops. The tool description tells the model both rules, and that in
   read-only mode commands cannot write files, so `transcript.json` cannot be
   edited then. The first message names the sandbox mode, and a bash result
   adds one `[harness] sandbox mode: ...` line when the mode changed since the
   model was last told (and once after DSH restarts). There is no escalation:
   a denied write is a failed command.
3. **Its own context as `transcript.json`.** The file holds the conversation
   up to the last finished tool round, as Freehand's does. See below.
4. **One status line after each bash result**, in Freehand's format:

   ```text
   [harness] turn 3 | context 12,345 / 1,000,000 tokens | total in 30,000 (cached 20,000) out 1,234 | $0.05 | 2.5 min elapsed
   ```

   `turn` counts the model calls of the session, `context` is the input of the
   latest call, and the time counts from the start of the first turn. The
   window is left out when the model's context window is unknown. The cost
   uses Freehand's built-in price table (copied from Freehand's `agent.py`,
   with its long context prices for calls above a model's limit) and Freehand's
   way of finding a model in it: a gateway or provider prefix such as
   `deepseek/` or `gw-` is ignored. A `prices` entry for the exact
   `provider/model` wins over the table. The cost is left out when a call used
   a model with no price. The line is added to every bash result.

The Creator variant sees the same four, plus the facts of the `<harness>`
section of the first message (see
[The Freehand Creator preset](#the-freehand-creator-preset)).

### Progress updates

With `progressUpdates` on (the default, as in Freehand's interactive sessions),
the system prompt ends with Freehand's `## Progress updates` section: say in one
sentence what you are about to do, give short updates at key moments, and put
the update in the same response as the next tool call while work remains.

The model also gets Freehand's reminder as a note before a model call:
`[harness] The user hasn't heard from you in a while. …`. A reply counts as a
report to the person only when it holds text: a reply with only tool calls or
reasoning, or with empty text, is silent. After five silent replies in a row, or
60 seconds after the turn started (or after the last report or reminder) with at
least one silent reply since, the next model call starts with the reminder. At
most three reminders go out between reports; a reply with text, and each
reminder, starts the count again. A reply with no text and no tool call ends the
turn, so the five-reply rule needs replies that call a tool, or a cut-off reply
that the plugin continues. The reminder is a user item with
`"from": "freehand-progress"` in transcript.json, so the model can remove it
like any other item.

### Cut-off replies

A step that reaches the output-token limit ends the turn in DSH, before it runs
the tool calls of that reply. Freehand gives the model another call instead.
When the last reply of a turn was cut off, the plugin adds Freehand's note
`[harness] the model response was cut off: {"reason": "max-tokens"}` as a
steering message, so the turn continues in the same turn and the next request
starts with the note. Freehand puts the provider's own `incomplete_details`
there; DSH has one finish kind for every route, `max-tokens`, so the note names
that. DSH drops the tool calls of a cut-off reply from the recorded message, so
the model has to ask for them again in the next step.

### Interrupts and model switches

When the person stops a turn, a tool call the stop cancelled carries Freehand's
text `[interrupted by the user before this finished]` in place of DSH's
`Error: tool call aborted`, and the next turn starts with Freehand's note
`[harness] the user interrupted your previous turn.` before the person's
message. The plugin replaces the result text only for its own `bash` calls
and only when the cancel cause is the person, not a parent agent, a hook or a
dispose. Freehand keeps the partial output of a cancelled command on disk but
does not show it to the model, and DSH replaces a cancelled tool result in its
pipeline, so the port shows the fixed text without output.

DSH tells the model about a model switch itself, with its own words:
`[model changed: assistant turns above this point were generated by X; the
session continues with Y]`, source `model-selection`, before the next
request. The port keeps that note. Freehand's own sentence also says that
transcript.json was converted to another API format and that earlier reasoning
was dropped; DSH keeps one message format per session, and its adapters drop
the stored replay state of a route that no longer matches, so there is nothing
to convert and the note does not mention it.

An empty reply, with no text and no tool call, ends the turn and is not retried.
Freehand retries it up to three times without changing the context; DSH can
continue a turn only by adding a message, which would change what the model
sees. The port does not work around that.

The first step of a session also carries Freehand's context block, as its own
user message before the first prompt: the environment, the same instruction
files as DSH's own loader (`AGENTS.md` in the DSH home directory and in
`~/.agents`, then `AGENTS.md`, `CLAUDE.md`, `AGENTS.local.md` and
`CLAUDE.local.md` in each directory from the repository root down to the
working directory, skipping a file whose text repeats one already read in the
same place), and Freehand's
`<skills>` list: the name, description and `SKILL.md` path of each skill the
model may load, from DSH's skill registry (the same places as the standard
preset). A skill with no file on disk is left out.

When the tools bridge is open (the default), the same context block ends with
one `<tools>` note, in Freehand's `<mcp_servers>` style: the three
`freehand-tools` commands, the rule that a call runs inside the bash command,
and one line per reachable MCP server. See [The tools bridge](#the-tools-bridge).
The bash tool description does not mention the bridge.

There are no other tools in the request, no runtime context message, no
automatic compaction, and no pruning of tool results. The other tools are
reached from bash through the bridge. Host notices that are not the result of
a call the model made are dropped (see
[Model-visible text from the mounted rows](#model-visible-text-from-the-mounted-rows)).
If the context grows past
the model's window, the request fails and the error is shown as it is. To get out
of that, edit `transcript.json` between turns, or type `/compact`: the preset
mounts DSH's compaction with `auto: false`, so it runs only when you ask for it
and replaces older history with a summary.

## transcript.json

The file lives at `<DSH home>/freehand/<session id>/transcript.json`:

```json
{
  "items": [
    { "id": 12, "role": "user", "content": [{ "type": "text", "text": "..." }] },
    {
      "id": 13,
      "role": "user",
      "from": "schedule",
      "content": [{ "type": "text", "text": "..." }]
    },
    {
      "id": 14,
      "role": "assistant",
      "content": [
        { "type": "text", "text": "..." },
        { "type": "tool-call", "id": "call_1", "name": "bash", "arguments": "{...}" }
      ]
    },
    {
      "id": 15,
      "role": "tool",
      "toolCallId": "call_1",
      "content": [{ "type": "text", "text": "..." }]
    }
  ]
}
```

`id` is the sequence number of the message in the session log, written as a
number (a string of digits is accepted too). It is a label, not a position and
not an order: after an edit, a replaced item gets a new, larger id but keeps its
place. The system prompt is not in the file.

A user item that the person did not write carries `"from"`: the name of the
sender, such as `"schedule"` for a schedule delivery, `"agent-message"` for
another agent, `"goal"` for a goal round, `"freehand-context"` for the first
message of the session, `"freehand-edit"` for a message the edit made,
`"freehand-revert"` for the note after a rejected edit, and
`"freehand-progress"` for a reminder about progress updates, and
`"freehand-note"` for a `[harness]` note the plugin adds, such as the cut-off
or interrupt note. The
field is missing when the person sent the message. It is read-only: the model
must write it back as it is, and an edit that adds, drops or changes it is
refused with a note. A user item whose content the model rewrites becomes a
message of the edit, so it then shows `"from": "freehand-edit"`.

The plugin writes the file before each model call, before and after each bash
command, and when the agent goes idle. While a command runs, the file does not
hold the assistant item whose call is running, nor the results of the earlier
calls of the same step: those are the current turn. The plugin remembers what
it wrote (a hash and the message ids, in `<DSH home>/freehand/<session id>.state.json`,
where commands cannot write). Before each model call and after each command it
compares the file with that. If the file changed (by the model's command, by
the person, or by another program, also between turns), it checks the edit and
applies it, and keeps the newer items of the current turn after the edited
items, as Freehand does. So "replace everything with one summary" works in the
middle of a turn. An edit made while the agent is idle is read at the next
turn. A sync failure (for example a file that cannot be written) is reported
once and tried again on the next step; the same note is not repeated until the
error changes or the sync works again. A state file that cannot be read is
reported once, then the file is written again from the real conversation and a
fresh state is recorded. Images already in the conversation appear as
`{ "type": "image", "ref": "..." }`; the model adds a new one as
`{ "type": "image", "path": "/absolute/file.png" }` in a user or tool item.

The session log stays the source of truth, so an edit must map to what DSH can
do with it:

- Items keep their order. Every `id` must be known and appear once.
- Assistant and developer items stay as they are. An assistant item may be
  removed; a developer item may not.
- A tool item may change its content. A user item may change its content.
- Removed items need one new user item (with no `id`) in their place, or a
  kept user item right next to them, which then takes their place.
- New user items can also go after the last item.
- The `from` field of a user item is read-only.
- A tool call and its result are removed together. A refusal names both items
  and what to do: keep the call or remove its result. So "keep only the last N
  items" that would cut between a call and its result says which item to remove
  next, and also that the removed run needs a user item next to it.
- A range may hold a system message that DSH added later in the session, for
  example after a prompt change; DSH protects only the first node, the system
  prompt, which is not in the file anyway.

A valid edit adds `[harness] loaded your edited transcript.json (A -> B items).`
to the tool result (or, for an edit made between turns, as a note before the
next model call). An edit that breaks a rule changes nothing, the file is
written again from the real conversation, and the note lists every problem of
the edit at once.

### Limits of transcript edits

- DSH cannot insert a message between two kept ones, so a new item must take
  the place of removed items or go at the end. More than one new item in one
  place is refused; merge them into one.
- New items at the end are added after the result of the command that made the
  edit, not before it.
- A new image must be a PNG, JPEG, GIF or WebP file that the attachment store
  accepts. It is imported when the edit is applied; a file that cannot be read
  refuses the whole edit. A user item and a tool result take a new image the
  same way, and the same check applies to both: the route must list image
  input, and a route that does not refuses the edit.
- An assistant item cannot be shortened, although Freehand allows it. DSH
  cannot replace an assistant message: a replacement event must name the
  messages it shadows, and `assistant/message` refuses to carry that list. The
  only way to rewrite a stored message is a message projection, and DSH has one
  event type for that (`image/offload`); a new one is forbidden, because a
  live `append` cannot mark it safe for older readers, so the session would not
  open again. Even with DSH's help it would cost the provider's replay data:
  both built-in adapters compare the stored signatures and encrypted reasoning
  with the item's blocks and fall back to a plain message when they no longer
  match. Shortening an assistant item needs a DSH change, not a plugin.
- The plugin checks the whole edit before it changes anything, and writes all
  replacements as one batch. An edit that the API rejects is undone as far as
  DSH allows; see [When the API rejects an edited transcript](#when-the-api-rejects-an-edited-transcript).
- The edit changes only what the model sees. The chat in the Web UI keeps
  showing the original messages and tool outputs; items added at the end show
  as one context row each. Each loaded edit adds its own row to the chat, and
  the session header opens the model's current view (see
  [The model's context in the Web client](#the-models-context-in-the-web-client)).
- A replaced range starts a new request series, so the provider's prompt cache
  starts again from that point.
- If the conversation changed after the file was written (for example by
  `/compact`), an edit of the old file is refused and the file is written again.
- If `/compact` or an edit removes the assistant item of the running command,
  the file is written again with the whole conversation.
- If the model details cannot be read when a new image is added, the edit is
  not applied and the next step tries again. A model that lists no image input
  refuses the edit with a note.
- The file and the state file are created with mode `0600` in directories with
  mode `0700`. The plugin writes them through a temporary file and a rename,
  and refuses to read or write through a symbolic link.

### When the API rejects an edited transcript

Freehand keeps the last accepted transcript and puts it back when the API
answers HTTP 400 after an edit. DSH has no way to put a whole transcript back
from inside a plugin: a replacement can only replace one node with one node,
and a range that replaced several items with one cannot be undone at all. A
fork would restore the session, but it moves the person into another session,
so the plugin does not do it.

What the plugin does instead, on a request that the provider rejects with HTTP
400 while an edit has not been accepted yet:

- It undoes the content changes that DSH can undo: a rewritten user item and a
  rewritten tool result get their original content and source back, as one
  atomic set of replacements.
- It adds one note, in Freehand's words where they apply:
  `[harness] the API rejected your edited transcript (HTTP 400); the last accepted transcript was restored. Error: ...`
  and then tries the same request once more. If only some of the edit could be
  undone, the note says what stayed: "these edits cannot be undone: items 3-4
  were replaced by one item" and "only a fork from a message before the edit
  restores the session".
- A reply that the provider accepted ends the window: the memory of the edit
  is dropped, so a later 400 is not answered by undoing an edit that was
  already accepted.
- The memory covers the last edit only. A second edit before the same reply
  replaces it, and the note says that "an earlier edit of this turn was kept".
  The memory lives in the plugin process: a reload or a DSH restart loses it.
- An item that the edit added at the end cannot be removed, because DSH can
  add a node to the conversation but not delete one. It is named in the note.

The note stays a plain note row in the chat: it gets no edit row of its own,
because it has no item counts and its summary already says what happened.

The error text is cut at 1500 characters, as in Freehand. The plugin reacts
to an HTTP 400, as Freehand does, so it also needs the route's adapter to
report the status: the DeepSeek adapter and the claude-subscription relay do,
and a route whose error arrives without a status cannot use this path.

## The tools bridge

The freehand agent keeps one tool in the request: `bash`. Every other tool
of the session is reached from inside a bash command with the
`freehand-tools` command:

```sh
freehand-tools list                     # one line per offered tool: name and first description line
freehand-tools schema <tool>            # the description and the JSON input schema
freehand-tools call <tool> '<JSON>'     # run it; '-' reads the JSON from stdin
```

A result is text on stdout. An image prints its file path. A result longer
than `bridge.maxTextChars` is saved to
`<DSH home>/freehand/<session id>/output/<call id>-bridge-<n>.txt` and cut
after `maxTextChars` characters, with the path printed. The exit code is 0
on success, 1 when the call failed or the bridge is unreachable, and 2 for a
mistake in the command line, the JSON, or the tool name.

### Which tools are offered

The bridge offers every tool of the agent: the tools the preset mounts, the
global tools of the session, and the tools a provider adds to that agent. DSH
decides an agent's tools in the tool registry. A provider adds a conditional
tool only to the agents that meet its condition. The preset does not hide
tools from the registry: it installs a
tool registry root that shows only `bash` in the request, so every other tool
stays registered for the agent and the bridge reaches it there. MCP server
tools and resources, `present`, `task_board`, `ask_user_question`, the
goal tools, the job and schedule tools, the file tools, the browser tools, the
remote tools, the subagent and workflow tools, the document tools, the
`cordis_inspect_*` tools of the Creator preset, the plugin tools, and the
person's own plugins are offered this way. Only `bridge.deny` takes names
away.

A tool the agent was not given is not offered, and a call to it prints
`not reachable through the tools bridge: <name>` and exits 2. The decisions
are the tool plugins' own, so `restart_harness` of
`@loutres/dsh-plugin-restart` works in a `freehand-creator` session and is
refused in a plain `freehand` session, the Web tools of
`@deepseek-ai/dsh-tool-web` (`web_search` and `web_fetch`) are offered
when that plugin adds them to the agent, and `advisor` is offered when it is
configured. `test/bridge-tools.test.ts` runs the real tool registry and
checks the table against the tools of an agent.

`bridge.deny`'s default names cannot work through the bridge:

| Pattern    | Why it is refused                                                    |
| ---------- | -------------------------------------------------------------------- |
| `bash`     | the freehand `bash` itself; a call to it would nest bash in bash     |
| `pwsh`     | DSH's other command tool; the same reason                            |
| `run_code` | the reserved program transport; the bridge is the freehand transport |

A pattern is a whole-name glob where `*` stands for any part of the name, so
`remote_*` refuses every remote tool. A refused name prints
`not reachable through the tools bridge: <name>` and exits 2.

> **A bridged tool runs in the DSH host process, not inside the bash
> sandbox.** The file tools are the exception: `read`, `write`, `edit` and
> `apply_patch` resolve their policy from the calling agent's session and go
> through DSH's file service. In the Web profile that service is the sandboxed
> one, so in `read-only` mode a bridged `write` is refused, and in
> `workspace-write` mode it can write only below the writable roots, exactly
> like a direct call. Tools that do not use that file service are
> not confined by the mode: an MCP server (for example a filesystem server),
> `document_*`, `remote_*`, `browser_*`, `plugin_manager` and `schedule_*`
> run with the DSH user's rights. `present` only declares existing files; it
> writes nothing. This is why the deny list matters. A person who wants a
> strict mode sets `bridge.enabled: false` or adds names to `bridge.deny`.
> A wish to restrict permissions is not a reason for the default list.

### How a call runs

- The host starts a small TCP server on `127.0.0.1` on a random port for the
  life of one bash command. The command learns `FREEHAND_TOOLS_URL`,
  `FREEHAND_TOOLS_TICKET` and a `PATH` entry from its environment. Bash needs
  nothing else: the client script speaks the protocol over `/dev/tcp`. The
  server keeps at most `bridge.maxConnections` connections open and refuses
  more with a clear message. Request headers are limited to 8 KiB, and a
  connection that stays idle for `bridge.requestTimeoutMs` before its request
  is complete is closed. The ticket is checked as soon as the headers are
  read, before the body is accepted.
- The ticket is 32 random bytes in hex. The host drops it and closes the
  server when the command settles, through normal exit, timeout or abort.
  A `nohup` job started by the command keeps the variables but not the
  access: its next call says the bridge is closed and exits 1.
- Each call goes through DSH's own invocation pipeline: `tools/pre-execute`
  and its approval questions, the tool guards, `tools/execute`, the tool body,
  `tools/post-execute`, and `tools/result`. So an approval card, an
  `ask_user_question` card, `present`, the session log, the file masters and
  the Web UI behave exactly as for a call the model made directly. The call
  runs inside the bash call's initiator boundary, so a tool that checks the
  live driver (the goal tools) sees the agent.
- The call is logged as the same `tool/ptc-dispatch-start` and
  `tool/ptc-dispatch` pair that `run_code` uses, with sub-call id
  `<bash call id>:bridge:<n>`. The Web chat therefore shows it as a child
  card under the bash call, with the tool's own card, live and after a reload.
- Calls from one command run one at a time, and up to
  `bridge.maxQueuePerCall` may wait behind the running one. Later calls are
  refused with `too many calls at once`. Different bash calls and different
  sessions have their own port and ticket and do not interfere.
- A tool that declares `timeoutMs` keeps that deadline: the host's tool-call
  timeout policy wraps the dispatch of the bridged call, exactly as it does for
  a direct call. Otherwise the bash `timeout_s` is the bound: give a call that
  waits for a person a large enough `timeout_s`.
- When the command ends, the host aborts the calls still running and waits for
  them for at most the command's remaining `timeout_s` and at most 5 seconds.
  A call that still has not stopped is named in the bash result.
- `test/bridge-approval.test.ts` runs bridged calls through the real
  `ToolExecutionPipeline` with an approval ask and checks the whole path: the
  approval request names the live agent and the bridged call id, an allow runs
  the body, a rejection does not, a missing approval channel fails closed, and
  aborting the bash call cancels the pending question.

### Files and safety

The client script lives at `<DSH home>/freehand/.bridge/bin/freehand-tools`.
The host writes it on startup through a temporary file and a rename, with mode
`0700` in directories with mode `0700`, and refuses a symbolic link or
another non-directory on the way. The sandbox may write only
`<DSH home>/freehand/<session id>`, so a confined command cannot change the
script. The script holds no secret. Every bridged call's ticket and port live
in memory only; a DSH restart or a plugin reload invalidates them.

The bridge never makes bash fail. When the script cannot be written or the
server cannot start, the command still runs, without the environment. The
plugin logs the reason once, names a start failure in the session's first
message, and adds one `[harness] tools bridge: <reason>` line to the first
bash result that needed the bridge. It tries again on the next command, and
reports once when it works again: a log line for the person and one
`[harness]` line in the bash result for the model.

The bridge also reports its own problems instead of hiding them: a call whose
result cannot be saved to the session log is recorded with a note that says
what failed, and a long result that cannot be written to a file fails with
the error text.

Not supported: Windows (the freehand bash tool is `bash -c` and the client is
a bash script), and a sandbox backend that does not share the host network
namespace (a container or microVM provider). In those cases the first call
says the harness is not reachable and bash is unaffected. The port is
reachable by another process of the same user while the command runs; the
ticket is not, and the ticket dies with the command. `env` prints the ticket
into the session log, where it is useless after the call.

Who can call tools: the ticket is in the environment of the command, so every
program the command starts can use the bridge while the command runs, not only
the model. A test runner or an install script of a package can call any
offered tool. Bridged calls get the same approvals and sandbox rules as direct
calls, so with full access this adds little: such a program can already do
anything the user can. Under `read-only` or `workspace-write` it matters
more: a confined program can reach tools that run outside the file sandbox,
such as MCP servers, `remote_*`, `browser_*` and `schedule_*`, and only the
tools that ask for approval stop it. Like Freehand, the plugin leaves this
boundary to the environment. To narrow it, add patterns to `bridge.deny`, or
run untrusted code in a container or a VM.

## The bash card in the Web client

The plugin has a client part that draws freehand bash results in the Web
client. DSH's own bash card reads the exit status from a last
`[exit code: N]` line, which a freehand result does not have, so it would show
every freehand command as successful.

The bash tool records what the card needs as presentation data of the result
(`output.presentationMeta`), which the model never sees: the status (exited
with its exit code, duration and working directory; timed out with its
timeout; or not run because of bad arguments) and the `[harness]` lines. The
text the model sees does not change. The Web client receives this data with
the result, live and after a page reload.

The card looks and works like DSH's terminal card. The row shows "Bash" and the
call's description (or the command when there is none). A failed command has a
red dot and its exit code; a timed-out command says "timed out after Ns"; a
call with bad arguments says "not run". Click the row to open the terminal: the
working directory, the command, the duration, the output without the Freehand
markers, a Copy button, and the `[harness]` lines (status line, transcript
notes, sandbox notes) in a quiet area under the output. If the result text was
changed after the call (for example by another plugin), the card keeps the
recorded status and shows the whole text as the output. On a plain http page,
where the browser has no clipboard API, Copy selects the output in a hidden
text area and copies it.

The card registers for the `bash` tool view in front of DSH's own card, but
only when DSH's card is already registered. It draws a call only when its
result carries the freehand data. Everything else goes to DSH's bash card with
the same props: running calls, error and stopped results, standard bash calls
in other sessions, and freehand results recorded before this card existed. If
DSH's card is missing at startup, the plugin registers nothing, so no bash row
of any session changes, and it logs one error that names the missing entry.
Calls made through the tools bridge appear as child rows under the bash row,
drawn by DSH's tool-call tree with each child tool's own card, exactly as
`run_code` draws its sub-calls; the freehand card draws only the root.

## The model's context in the Web client

The chat keeps the person's history, so after a transcript edit it no longer
shows what the model reads. The client part adds two things, like Freehand's
"Look inside the model's context" view and its rule for each context edit.

**The context view.** In a session of the `freehand` preset, the session
header has a "Show the model's context" button. It opens a "Model's context"
tab in the right sidebar. The tab lists every item the model receives now, in
order, after all transcript edits: the system prompt, the person's messages,
notes from the harness, the model's replies, its commands and their output.
Each item shows its kind, its id (the `id` in `transcript.json`), its
source (the message source, the model route, or the tool name), an "edited"
mark when it replaced earlier items (a transcript edit or `/compact`), about how many tokens it takes and its share
of the whole, and the start of its text. Above the list, one bar and a
legend split the tokens into the system prompt, messages, and commands and
output, with the colors of DSH's context meter, and a button copies the path
of `transcript.json`. The view is for looking; nothing there changes the
context. It follows the session as the model works.

The host computes the view; the client does not read session events for it.
The `freehand` row serves one remote method, `freehandContext.view(sessionId)`.
For a live session it reads the session's surface and DSH's token meter
(`measure()`, so the token counts are the meter's prices for each node under
the session's model route). A session that is not live is read through
`ctx.sessionQuery.readSurface()`, and each node is priced with the meter's
estimator (`estimateMessage()`); the route's image prices apply only to a live
session. The context window of a stored session comes from its
`contextPressure` projection. The row also registers the
`freehandContextSeq` session projection: the
number of the last event that changed what the model receives (a surface
event, a request header, or an image offload). The tab reads the view again
whenever that number changes. The projection is left out of session list
summaries. A tool result whose call is not in the context, or a node the token
meter has no price for, makes the read fail with a message in the tab instead
of a partial list.

**A row for each edit.** When a bash result says
`[harness] loaded your edited transcript.json (A -> B items...)`, the chat
shows a row "The model edited its context · A → B items" right after that
bash card. When an edit made between turns is loaded, its note becomes the row
"The context was edited between turns · A → B items" in place of the plain
note row. Click a row (or press Enter or Space) to read the note the model got
and to open the context view. The rows stand between the command groups of
the turn and fold with the rest of the turn's work. They come from the notes
already in the session log, so sessions recorded before this version show
them too. A refused edit gets no row; its note stays in the bash card.

These parts need DSH's remote API, right sidebar, chat and conversation
services in the browser. Without them the client registers none of the three
parts, and the freehand bash card still works.

## The freehand preset

Pick the `freehand` agent preset when you start a session. The `freehand` row
registers the preset, and the preset mounts this plugin's agent part
(`@loutres/dsh-plugin-freehand/agent`) as its first plugin. The same row also
registers [the Creator variant](#the-freehand-creator-preset), which mounts the
same agent part with one extra flag. The agent part:

- makes Freehand's prompt the complete system prompt and removes the runtime
  context message (the working directory included);
- shows only `bash` in the request and gives each agent its own `bash`; every
  other tool stays registered for the agent and the bridge reaches it there,
  and a direct call to one of them fails as
  `unknown tool "<name>"; tools you can call directly: bash`;
- lets the bash sandbox write to the session's directory under
  `<DSH home>/freehand/`;
- drops the host reminders listed in `droppedReminderSources` before they reach
  the model;
- keeps the numbers of the status line in a session projection;
- runs the `freehand-tools` bridge for every bash command.

The preset also mounts the tool rows of DSH's standard preset, with the same
configs, so the bridge can reach the same tools a standard session has. The
browse rows the freehand preset does not have are left out: `tool-bash` and
`tool-pwsh` (the freehand `bash` replaces them), the `planning` group (plan
mode works through a prompt section, and the complete persona removes every
prompt section), the tool-result pruner, and the persona, agent-instructions
and time-context rows (the freehand prompt replaces them). The mounted rows
are:

- `tool-fs` (`applyPatch: false`)
- `tool-fs-search` (`sampleOverCapGlobResults: false`)
- `tool-jobs`
- `tool-schedule`
- `skill-filesystem` (the skill directories of the standard preset)
- `tool-skill`
- `command-goal` and `tool-goal`
- the manual `compaction` group: `compaction-basic` with `auto: false` and
  `command-compact`, in their own realm (no pruner)
- the `delegation` group: `tool-subagent-control`, `tool-subagent`,
  `tool-subagent-fork`, `workflow-ptc` and `tool-workflow`
- `tool-ask-user`, `tool-todo` (`allowParallelInProgress: true`)
- `tool-web` (`fetch: true`, `searchTimeoutMs: 60000`)
- `present`
- `tool-document`
- `tool-plugin-manager/tools` (enabled only where a profile context exists)
  and `tool-plugin-market/tools` (disabled)

The Creator variant mounts the same rows and adds `tool-cordis` after
`tool-web`; it also enables `tool-plugin-market/tools` wherever a profile
context exists.

These rows stay out of the request because the freehand tool registry root
shows only `bash`. They exist for the bridge, and their own providers still
decide which agents receive a conditional tool. The one exception is `bash`,
which each agent registers for its own scope.

### Model-visible text from the mounted rows

The complete persona removes every prompt section of the mounted rows. The
runtime-context suppression, plus the empty same-name `working-directory:current`
context, removes every context they add. `test/prompt-assembly.test.ts` mounts
the real system-prompt service with the sections and contexts of the mounted
rows and checks that only the freehand persona and no context reach the
assembly.

Some rows reach the model in other ways. The default
`droppedReminderSources` handles the ones that are not the result of a call
the model made:

| Source                 | Where it comes from                                | What the preset does                                              |
| ---------------------- | -------------------------------------------------- | ----------------------------------------------------------------- |
| `repeat-tool-reminder` | DSH's repeat-call reminder                         | dropped (default since before the bridge)                         |
| `tool-jobs`            | a background job of this session finishing         | dropped; the model can call `job_output` itself                   |
| `skill-catalog`        | `tool-skill`'s list of available skills            | dropped; the first message already has Freehand's `<skills>` list |
| `subagent-settled`     | the manager stating that a continuable child ended | dropped; a `subagent` call returns its answer itself              |

Kept, because it is the result of a call the model made or the person's own
input:

| Source                                 | Where it comes from                                                         | What the preset does                                                 |
| -------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `additionalContexts` of a bridged call | `tool-fs-search` notices, the spill policy's preview of an oversized result | passed to the bash call's deferred context, so the next step sees it |
| `tool-goal`                            | the wrap-up note after `update_goal` completes or blocks                    | passed to the bash call's deferred context                           |
| `ptc-mode`                             | the spill policy's retained file for an oversized result                    | passed to the bash call's deferred context                           |
| `skill-invocation`                     | the person invoked a skill by name                                          | kept; it is the person's input                                       |
| `agent-message`                        | another agent sent this one a message                                       | kept; it is content another agent authored                           |
| `user-question-reply`                  | the person answered a question the model asked                              | kept; it is the answer to the model's own question                   |
| `goal`                                 | a goal round                                                                | kept; goals work through the bridge                                  |

`tool-todo` and the file tools of the mounted rows add no message of their
own: the todo tool only registers its tools, and the file tools only add
prompt sections (removed) and post-execute notices for their own calls
(passed through, above).

Host rows the freehand preset does not mount (schedules, approval policy
changes, model switches, session references, action cards) keep doing what
they did before the bridge and are not part of this list.

## The Freehand Creator preset

The `freehand` row registers a second preset, `freehand-creator` ("Freehand
Creator"), right after `freehand`. Pick it when the session works on DeepSeek
Harness itself, the way the shipped `cordis` preset does. It takes the same
config as `freehand` and mounts the same rows, with three differences:

- it adds the `tool-cordis` row, which provides `cordis_inspect_list` and
  `cordis_inspect_query`, as `cordis` does;
- it enables `tool-plugin-market/tools` wherever a profile context exists, as
  `cordis` does; `tool-plugin-manager/tools` keeps the freehand rule (enabled
  only where a profile context exists);
- it passes the variant to the one agent entry in its config:
  `{ creator: true, freehand: <the row config> }`. There is no second agent
  entry, so both presets run the same code.

### The Creator prompt

The prompt is the freehand prompt with one sentence added right after its first
sentence: `You help the user customize DeepSeek Harness itself.` It is worded
as `cordis` words it. The rest of the prompt does not change, and no rule is
added.

### The Creator first message

A Creator session gets the same first message as a freehand session, and its
`<context>` block holds one more section, right after `<environment>`:

```text
<context>
<environment>
...
</environment>
<harness>
Current DeepSeek Harness implementation checkout: "/nix/store/...-dsh-0.3.0-rc.3/lib/node_modules/@deepseek-ai/dsh/".
The checkout location and current working directory are separate values and may differ.
Current DeepSeek Harness Web GUI URL: "https://dsh.example/".
You are interacting with the user through this DeepSeek Harness Web GUI.
When the user refers to "this page", "this GUI", or "this app" without naming another target, they mean this GUI.
The browser provides no implicit DOM, route, or screenshot context.
The client-plugin HMR receiver is active, but client-plugin changes reload without a refresh only while `pnpm run dev:web` is also running from this same checkout to rebuild their bundles.
Every other change — the apps/web shell and plain packages — requires rebuilding the affected Web artifacts and verifying this existing URL after a page refresh.
Starting another server does not update this GUI.
The apps/web Vite entry builds the shell but is not a standalone application because only dsh web injects window.__DSH_BOOT__.
</harness>
...
</context>
```

The checkout path is read the way `@deepseek-ai/dsh-harness-dev-context` reads
its `SOURCE_ROOT` for the other presets: the plugin resolves that package from
the running installation's own package (the `installAnchor` of the
`profileContext` service) and takes the URL four levels above the package
entry. Nothing of the plugin's own is involved, so a copy of a DSH package in a
profile cannot change the value. The Web GUI URL is
`ctx.webApp.getAdvertisedUrl()` while the Web runtime is present, the value
`dsh-harness-dev-context` states in its runtime context. When a value cannot be
known, the section says so plainly
(`The DeepSeek Harness Web GUI URL is not known in this session.`) and no value
is invented: a session without a `profileContext` knows no checkout, and a
session without the Web runtime knows no URL.

#### What the section includes and what it leaves out

`@deepseek-ai/dsh-harness-dev-context` builds its two guidance texts
(`HARNESS_SOURCE_PROMPT` and `WEB_SURFACE_PROMPT`) as constant strings beside
the prompt sections it registers. The package exports only `name`, `inject`
and `apply`, so there is nothing to import. Copying the strings would let them
drift from the installed package, so the port does not copy them. It keeps every
sentence that states how the environment is, and drops the sentences that tell
the model what to do:

- "never infer the working directory from the checkout path" (the fact that the
  two values are separate is kept);
- "Use pwd to determine the current working directory";
- "Use this checkout only to inspect or extend DSH itself";
- "Do not start a replacement server unless the user asks; if one is needed, use
  a managed background job and verify its exact URL".

Everything else is in `<harness>` as a fact: the checkout path, that the
checkout and the working directory are separate values, the Web GUI URL, that
the model and the person meet through this GUI, that "this page", "this GUI" and
"this app" mean this GUI, that the browser gives no DOM, route or screenshot
context, that the client-plugin HMR receiver is active and reloads without a
refresh only while `pnpm run dev:web` runs from the checkout, that every other
change needs rebuilt Web artifacts and a page refresh, that another server does
not update this GUI, and that the apps/web Vite entry is not standalone.

The section gives no instruction. The rest of the first message and the prompt
do not change, and the model can edit the section away like any other item.

## Cleanup

The freehand home grows: one folder and one state file per session, and one
file under `output/` for every bash result that was too long to show. The
plugin sweeps it at startup and then every `cleanup.intervalMinutes` minutes:

- A session folder and its state file are removed when the session no longer
  exists in DSH's session store. A session that is live in this process, or that
  the store still lists, is never touched.
- Output files of the remaining sessions are removed when they are older than
  `cleanup.outputMaxAgeDays`; when all of them together use more than
  `cleanup.maxOutputBytes`, the oldest go first.
- The sweep reads the session list before it removes anything: when the store
  cannot be read, it deletes nothing and reports the error.
- It never follows a symbolic link. Scanning and removal use the same helpers
  as `transcript.json`: a link inside the home is removed as a link and its
  target is left alone, and a session folder that is a link is not touched.
- What it removed goes to the DSH log, as one line with a count and a size; the
  model never sees it.

`cleanup.enabled: false` turns the sweep off. Files the plugin did not write,
such as `.bridge/`, and the transcript files of existing sessions, are left
alone.

## Configuration

The `freehand` row takes these fields. Both presets pass them on to the one
agent part, so a change reloads the presets.

| Field                      | Default                                                                      | Meaning                                                                                                                          |
| -------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `bashTimeoutSeconds`       | `120`                                                                        | Timeout of a bash command when the model gives no `timeout_s`                                                                    |
| `toolOutputMaxChars`       | `40000`                                                                      | Longer bash output is cut in the middle                                                                                          |
| `outputReadMaxBytes`       | `4000000`                                                                    | Bash output read into memory; longer output is read from its file, head and tail                                                 |
| `instructionMaxChars`      | `40000`                                                                      | Longer instruction files are cut in the first message                                                                            |
| `progressUpdates`          | `true`                                                                       | Add Freehand's progress section to the system prompt and send its silence reminders                                              |
| `cleanup.enabled`          | `true`                                                                       | Sweep the freehand home at startup and on a timer                                                                                |
| `cleanup.outputMaxAgeDays` | `30`                                                                         | Remove output files older than this many days                                                                                    |
| `cleanup.maxOutputBytes`   | `2000000000`                                                                 | When all output files use more, the oldest are removed                                                                           |
| `cleanup.intervalMinutes`  | `360`                                                                        | Time between sweeps after the startup one                                                                                        |
| `prices`                   | empty                                                                        | USD per million tokens for `input`, `cacheRead`, `cacheWrite`, `output`, keyed by `provider/model`; wins over the built-in table |
| `droppedReminderSources`   | `["repeat-tool-reminder", "skill-catalog", "tool-jobs", "subagent-settled"]` | Source kinds of host reminders that freehand agents do not receive                                                               |
| `bridge.enabled`           | `true`                                                                       | Let bash reach other tools through `freehand-tools`                                                                              |
| `bridge.deny`              | `["bash", "pwsh", "run_code"]`                                               | Tool name patterns the bridge never offers; `*` stands for any part of a name                                                    |
| `bridge.maxRequestBytes`   | `1000000`                                                                    | Larger arguments JSON is refused                                                                                                 |
| `bridge.maxTextChars`      | `400000`                                                                     | A longer result is saved to a file and its path is printed                                                                       |
| `bridge.maxQueuePerCall`   | `8`                                                                          | Bridged calls that may wait behind the running one in the same bash command                                                      |
| `bridge.maxConnections`    | `16`                                                                         | Loopback connections the bridge keeps open at once; more are refused                                                             |
| `bridge.requestTimeoutMs`  | `30000`                                                                      | Time an idle connection may stay open before its request is complete                                                             |

Example:

```yaml
- id: freehand
  name: "@loutres/dsh-plugin-freehand"
  config:
    bashTimeoutSeconds: 300
    prices:
      deepseek/deepseek-chat:
        input: 0.28
        cacheRead: 0.028
        cacheWrite: 0.28
        output: 0.42
    bridge:
      deny: ["bash", "pwsh", "run_code", "remote_*"]
```
