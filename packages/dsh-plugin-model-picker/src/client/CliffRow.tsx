import { type KeyboardEvent, useState, useSyncExternalStore } from "react"
import { Spinner } from "./icons"
import type { ConfigForm, ModelPickerConfig, Translate } from "./types"

interface CliffRowProps {
  form: ConfigForm<ModelPickerConfig>
  t: Translate
  reportFailure: (message: string) => void
  onKeyDown: (event: KeyboardEvent) => void
}

export function CliffRow({ form, t, reportFailure, onKeyDown }: CliffRowProps) {
  const read = () => form.getSnapshot()
  const snapshot = useSyncExternalStore((listener) => form.subscribe(listener), read, read)
  const enabled = snapshot.value?.cliffAutoCompaction === true
  const writable = snapshot.status === "ready" && snapshot.writable
  const [pending, setPending] = useState(false)

  async function toggle() {
    if (pending || !writable) return
    setPending(true)
    try {
      if (!(await form.set("cliffAutoCompaction", !enabled))) reportFailure(t("cliff.failed"))
    } catch {
      reportFailure(t("cliff.failed"))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="dsh-mp-team" title={t("cliff.description")}>
      <span className="dsh-mp-team-label">{t("cliff.label")}</span>
      {pending && <Spinner size={12} />}
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label={t("cliff.label")}
        tabIndex={-1}
        disabled={!writable || pending}
        className={enabled ? "dsh-mp-switch dsh-mp-switch-on" : "dsh-mp-switch"}
        onKeyDown={onKeyDown}
        onClick={toggle}
      >
        <span className="dsh-mp-switch-knob" aria-hidden="true" />
      </button>
    </div>
  )
}
