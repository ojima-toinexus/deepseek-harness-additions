import { type FormEvent, useCallback, useState, useSyncExternalStore } from "react"
import type { Translate } from "../types"
import type { TrustedDestinationsController } from "./controller"

export interface TrustedDestinationsPageProps {
  readonly controller: TrustedDestinationsController
  readonly t: Translate
}

const INPUT_ID = "dsh-remote-trusted-destination"
const HINT_ID = "dsh-remote-trusted-destination-hint"
const ERROR_ID = "dsh-remote-trusted-destination-error"

export function TrustedDestinationsPage({ controller, t }: TrustedDestinationsPageProps) {
  const subscribe = useCallback(
    (listener: () => void) => controller.subscribe(listener),
    [controller],
  )
  const getSnapshot = useCallback(() => controller.getSnapshot(), [controller])
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const [draft, setDraft] = useState("")
  const [busy, setBusy] = useState(false)

  if (snapshot.status === "unavailable") {
    return <p className="remote-settings-muted">{t("settings.unavailable")}</p>
  }

  const disabled = !snapshot.writable || busy

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    setBusy(true)
    const added = await controller.add(draft)
    setBusy(false)
    if (added) setDraft("")
  }

  const remove = async (entry: string): Promise<void> => {
    setBusy(true)
    await controller.remove(entry)
    setBusy(false)
  }

  return (
    <div className="remote-settings">
      <h2 className="remote-settings-title">{t("settings.title")}</h2>
      <p className="remote-settings-intro">{t("settings.description")}</p>
      <ul className="remote-settings-notes">
        <li>{t("settings.noteHostKey")}</li>
        <li>{t("settings.notePasswords")}</li>
        <li>{t("settings.noteCard")}</li>
      </ul>
      {snapshot.status === "loading" ? (
        <p className="remote-settings-muted">{t("settings.loading")}</p>
      ) : null}

      <section className="remote-settings-group">
        <h3 className="remote-settings-group-title">{t("settings.listTitle")}</h3>
        {snapshot.entries.length === 0 ? (
          <p className="remote-settings-muted">{t("settings.empty")}</p>
        ) : (
          <ul className="remote-settings-list">
            {snapshot.entries.map((entry) => (
              <li key={entry} className="remote-settings-row">
                <code className="remote-settings-entry">{entry}</code>
                <button
                  type="button"
                  className="remote-button remote-button-danger"
                  disabled={disabled}
                  aria-label={t("settings.removeLabel", { entry })}
                  onClick={() => void remove(entry)}
                >
                  {t("settings.remove")}
                </button>
              </li>
            ))}
          </ul>
        )}

        <form className="remote-settings-add" onSubmit={(event) => void submit(event)}>
          <label htmlFor={INPUT_ID} className="remote-settings-label">
            {t("settings.inputLabel")}
          </label>
          <div className="remote-settings-add-row">
            <input
              id={INPUT_ID}
              className="remote-input"
              type="text"
              autoComplete="off"
              spellCheck={false}
              placeholder="10.0.0.0/8"
              disabled={disabled}
              value={draft}
              aria-describedby={snapshot.problem === undefined ? HINT_ID : `${HINT_ID} ${ERROR_ID}`}
              aria-invalid={snapshot.problem !== undefined}
              onChange={(event) => {
                setDraft(event.target.value)
                controller.clearProblem()
              }}
            />
            <button
              type="submit"
              className="remote-button remote-button-primary"
              disabled={disabled}
            >
              {t("settings.add")}
            </button>
          </div>
          <p id={HINT_ID} className="remote-settings-hint">
            {t("settings.inputHint")}
          </p>
          {snapshot.problem === undefined ? null : (
            <p id={ERROR_ID} className="remote-error" role="alert">
              {t(`settings.problem.${snapshot.problem}`)}
            </p>
          )}
        </form>
      </section>

      {snapshot.writable ? null : <p className="remote-settings-muted">{t("settings.readOnly")}</p>}
      {snapshot.writeError ? <p className="remote-error">{t("settings.writeError")}</p> : null}
    </div>
  )
}
