import { describe, expect, it } from "vitest"
import { loadedEditOf } from "../src/core/edit-note"
import { editLoadedNote, editRejectedNote } from "../src/core/transcript"

describe("loaded edit note", () => {
  it.each([
    [{ before: 6, after: 1 }, 0],
    [{ before: 12, after: 3 }, 2],
    [{ before: 0, after: 1 }, 1],
  ])("reads back the counts of %j with a tail of %i", (counts, tail) => {
    const note = editLoadedNote(counts, tail)
    expect(loadedEditOf(note)).toEqual({ ...counts, note })
  })

  it.each([
    ["a rejected edit", editRejectedNote("item 4 is not in the transcript")],
    ["a status line", "[harness] turn 2 | context 10 tokens | total in 10 (cached 0) out 1"],
    ["a sync failure", "[harness] syncing transcript.json failed: disk full"],
    ["text around the note", `see ${editLoadedNote({ before: 2, after: 1 }, 0)}`],
  ])("is null for %s", (_name, text) => {
    expect(loadedEditOf(text)).toBeNull()
  })
})
