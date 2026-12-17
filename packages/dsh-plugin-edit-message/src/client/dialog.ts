import { type RefObject, useEffect } from "react"

/**
 * Focus the dialog's textarea when it opens and return focus when it closes.
 * @param dialog - the mounted dialog element.
 */
export function useModalFocus(dialog: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = dialog.current
    if (element === null) return
    const previous = document.activeElement
    const input = element.querySelector<HTMLTextAreaElement>("textarea")
    input?.focus()
    if (input !== null) input.setSelectionRange(input.value.length, input.value.length)
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [dialog])
}
