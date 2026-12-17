import { describe, expect, it } from "vitest"
import { type ClipboardPage, writeClipboard } from "../src/client/clipboard"

function page(secure: boolean, copyWorks = true) {
  const written: string[] = []
  const events: string[] = []
  const host = {
    append: (element: { value: string }) => events.push(`append ${element.value}`),
  }
  const value: ClipboardPage = {
    isSecureContext: secure,
    clipboard: {
      writeText: async (text: string) => {
        written.push(text)
      },
    },
    createTextArea: () => {
      const element = {
        value: "",
        readOnly: false,
        select: () => events.push("select"),
        remove: () => events.push("remove"),
      }
      return element
    },
    copySelection: () => {
      events.push("copy")
      return copyWorks
    },
  }
  return { value, written, events, host: host as unknown as HTMLElement }
}

describe("clipboard", () => {
  it("writes through the clipboard API on a secure page", async () => {
    const { value, written, events, host } = page(true)
    expect(await writeClipboard("out", value, host)).toBe(true)
    expect(written).toEqual(["out"])
    expect(events).toEqual([])
  })

  it("copies a selected text area inside the card on a plain http page", async () => {
    const { value, written, events, host } = page(false)
    expect(await writeClipboard("out", value, host)).toBe(true)
    expect(written).toEqual([])
    expect(events).toEqual(["append out", "select", "copy", "remove"])
  })

  it("says when the page refused to copy", async () => {
    const { value, events, host } = page(false, false)
    expect(await writeClipboard("out", value, host)).toBe(false)
    expect(events.at(-1)).toBe("remove")
  })
})
