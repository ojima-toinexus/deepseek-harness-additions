export const PROGRESS_PROMPT = [
  "",
  "## Progress updates",
  "Before your first tool call, state in one sentence what you are about to do. While working, give short updates at",
  "key moments: when you find something, change direction, or hit a blocker. Brief is good; silent is not. One sentence",
  "per update is almost always enough. Use the person's language.",
  "Share useful findings, decisions and next steps, not your internal deliberation. Group related operations into one",
  "update rather than narrating each tool call. Do not invent progress or repeat an update when nothing has changed.",
  "Before a lengthy operation, briefly say what you are doing and why. If work remains, include your update with the",
  "next tool call in the same response: a reply without a tool call ends your turn. Finish with the result, not a promise",
  "to keep working.",
  "",
].join("\n")

export const PROGRESS_REMINDER =
  "[harness] The user hasn't heard from you in a while. As you continue, keep them updated when there's " +
  "something to tell: a finding, a change of plan, or a blocker. One short sentence is enough; don't " +
  "narrate internal deliberation or invent progress. If work remains, include the update with your next " +
  "tool call in the same response."

export const SILENT_RESPONSES = 5

export const SILENT_SECONDS = 60

export const MAX_REMINDERS = 3

export interface ProgressState {
  readonly silent: number
  readonly sent: number
  readonly since: number
}

export type ProgressEvent =
  | { readonly kind: "turn-start"; readonly time: number }
  | { readonly kind: "reply"; readonly time: number; readonly text: boolean }
  | { readonly kind: "reminder"; readonly time: number }

export function emptyProgress(): ProgressState {
  return { silent: 0, sent: 0, since: 0 }
}

export function foldProgress(state: ProgressState, event: ProgressEvent): ProgressState {
  switch (event.kind) {
    case "turn-start":
      return { silent: 0, sent: 0, since: event.time }
    case "reply":
      return event.text
        ? { silent: 0, sent: 0, since: event.time }
        : { ...state, silent: state.silent + 1 }
    case "reminder":
      return { silent: 0, sent: state.sent + 1, since: event.time }
  }
}

export function reminderDue(state: ProgressState, now: number): boolean {
  if (state.silent === 0 || state.sent >= MAX_REMINDERS) return false
  return state.silent >= SILENT_RESPONSES || now - state.since >= SILENT_SECONDS * 1000
}
