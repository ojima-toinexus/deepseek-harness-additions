import type { ContextFormed } from "@deepseek-ai/dsh-llm"

declare module "@deepseek-ai/dsh-llm" {
  interface MessageSourceMap {
    "freehand-edit": { kind: "freehand-edit" } & ContextFormed
    "freehand-context": { kind: "freehand-context" } & ContextFormed
    "freehand-revert": { kind: "freehand-revert" } & ContextFormed
    "freehand-note": { kind: "freehand-note" } & ContextFormed
    "freehand-progress": { kind: "freehand-progress" } & ContextFormed
  }
}

export const EDIT_SOURCE = "freehand-edit"

export const CONTEXT_SOURCE = "freehand-context"

export const REVERT_SOURCE = "freehand-revert"

export const NOTE_SOURCE = "freehand-note"

export const PROGRESS_SOURCE = "freehand-progress"

export const APPENDED_SUMMARY = "Added from the edited transcript.json"

export const NOTE_SUMMARY = "Note about transcript.json"

export const REVERT_SUMMARY = "The API rejected the edited transcript"

export const HARNESS_NOTE_SUMMARY = "A note from the harness"

export const PROGRESS_SUMMARY = "A reminder about progress updates"
