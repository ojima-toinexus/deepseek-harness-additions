export interface CopyTextArea {
  value: string
  readOnly: boolean
  select(): void
  remove(): void
}

export interface ClipboardPage {
  readonly isSecureContext: boolean
  readonly clipboard: { writeText(text: string): Promise<void> }
  createTextArea(): CopyTextArea
  copySelection(): boolean
}

export function browserClipboardPage(): ClipboardPage {
  return {
    isSecureContext: window.isSecureContext,
    clipboard: navigator.clipboard,
    createTextArea: () => {
      const area = document.createElement("textarea")
      area.className = "fh-copy-source"
      return area
    },
    copySelection: () => document.execCommand("copy"),
  }
}

export async function writeClipboard(
  text: string,
  page: ClipboardPage,
  host: HTMLElement,
): Promise<boolean> {
  if (page.isSecureContext) {
    await page.clipboard.writeText(text)
    return true
  }
  const area = page.createTextArea()
  area.value = text
  area.readOnly = true
  host.append(area as unknown as Node)
  try {
    area.select()
    return page.copySelection()
  } finally {
    area.remove()
  }
}
