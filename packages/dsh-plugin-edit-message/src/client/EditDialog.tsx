import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react"
import { useModalFocus } from "./dialog"
import type { EditFailure, EditOutcome } from "./edit"
import { IconClose } from "./icons"
import type { EditableMessage } from "./message"
import type { Translate } from "./types"

/** What the Edit dialog shows and does. */
export interface EditDialogProps {
  t: Translate
  message: EditableMessage
  onCancel: () => void
  onSend: (text: string) => Promise<EditOutcome>
}

const FOCUSABLE = "button:not(:disabled), textarea:not(:disabled)"

function failureText(t: Translate, reason: EditFailure, detail: string | undefined): string {
  return t(`error.${reason}`, { detail: detail ?? "" })
}

/**
 * Modal editor for one message. It keeps the draft and the submission state.
 * @param props - copy, the message, and the cancel and send callbacks.
 * @returns the dialog.
 */
export function EditDialog({ t, message, onCancel, onSend }: EditDialogProps) {
  const [text, setText] = useState(message.parts.text)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const mounted = useRef(true)

  useEffect(
    () => () => {
      mounted.current = false
    },
    [],
  )
  useModalFocus(dialog)

  const empty = text.trim().length === 0

  const send = async () => {
    if (busy || empty) return
    setBusy(true)
    setError(null)
    const outcome = await onSend(text)
    if (!mounted.current) return
    setBusy(false)
    if (!outcome.ok) setError(failureText(t, outcome.reason, outcome.detail))
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === "Escape") {
      event.preventDefault()
      event.stopPropagation()
      if (!busy) onCancel()
      return
    }
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      event.stopPropagation()
      void send()
      return
    }
    if (event.key !== "Tab") return
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)]
    const first = items[0]
    const last = items.at(-1)
    if (first === undefined || last === undefined) return
    const active = document.activeElement
    if (event.shiftKey && active === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && active === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const images = message.parts.images.length
  return (
    <div className="dsh-em-dialog-root" role="presentation">
      <div className="dsh-em-mask" aria-hidden="true" onClick={busy ? undefined : onCancel} />
      <div
        ref={dialog}
        className="dsh-em-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
      >
        <div className="dsh-em-head">
          <h2 id={titleId} className="dsh-em-title">
            {t("dialog.title")}
          </h2>
          <button
            type="button"
            className="dsh-em-close"
            aria-label={t("dialog.close")}
            disabled={busy}
            onClick={onCancel}
          >
            <IconClose />
          </button>
        </div>
        <textarea
          className="dsh-em-input"
          aria-label={t("editor.aria")}
          value={text}
          rows={6}
          disabled={busy}
          onChange={(event) => setText(event.target.value)}
        />
        {error === null && images === 0 ? null : (
          <div className="dsh-em-notes">
            {error === null ? null : (
              <span className="dsh-em-error" role="alert">
                {error}
              </span>
            )}
            {images > 0 ? <span>{t("editor.images", { count: images })}</span> : null}
          </div>
        )}
        <div className="dsh-em-footer">
          <button
            type="button"
            className="dsh-em-button dsh-em-cancel"
            disabled={busy}
            onClick={onCancel}
          >
            {t("editor.cancel")}
          </button>
          <button
            type="button"
            className="dsh-em-button dsh-em-send"
            disabled={busy || empty}
            onClick={() => void send()}
          >
            {busy ? t("editor.sending") : t("editor.send")}
          </button>
        </div>
      </div>
    </div>
  )
}
