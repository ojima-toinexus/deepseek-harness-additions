import { useMemo, useRef } from "react"
import { failureLabel, numbered, outputLines, promptLabel } from "./card"
import { Icon } from "./Icon"
import type { Disclosure, FreehandBashCard, Translate } from "./types"
import { useClipboardCopy } from "./use-clipboard-copy"

export interface BashCardProps {
  readonly card: FreehandBashCard
  readonly t: Translate
  readonly useDisclosure: () => Disclosure
  readonly inspect?: (() => void) | undefined
}

export function BashCard({ card, t, useDisclosure, inspect }: BashCardProps): React.JSX.Element {
  const { expanded, toggle } = useDisclosure()
  const failure = failureLabel(card.status, t)
  return (
    <div className="fh-card">
      <button
        type="button"
        className="fh-row"
        data-state={failure === null ? "done" : "error"}
        data-expandable="true"
        aria-expanded={expanded}
        onClick={toggle}
      >
        <span className="fh-leading">
          {expanded ? (
            <Icon glyph="chevron-up-outline" size={14} className="fh-chevron" />
          ) : (
            <>
              <span className="fh-icon-idle">
                <Icon glyph="api-outline" size={14} />
              </span>
              <Icon
                glyph="chevron-down-outline"
                size={14}
                className="fh-chevron fh-chevron-hover"
              />
            </>
          )}
        </span>
        {failure === null ? null : <span className="fh-visually-hidden">{t("state.failed")}</span>}
        <span className="fh-text">
          <span className="fh-text-content">
            <span className="fh-title">{t("title")}</span>
            <span className="fh-sep" aria-hidden="true" />
            <span className="fh-summary">{card.description ?? card.command}</span>
            {failure === null ? null : (
              <span className="fh-badge">
                <span className="fh-badge-dot" aria-hidden="true" />
                {failure}
              </span>
            )}
          </span>
        </span>
      </button>
      {expanded ? (
        <div className="fh-body">
          <Terminal card={card} failure={failure} t={t} />
          {inspect === undefined ? null : (
            <button type="button" className="fh-inspect" onClick={inspect}>
              <Icon glyph="inspect-outline" size={12} />
              {t("inspect")}
            </button>
          )}
        </div>
      ) : null}
    </div>
  )
}

interface TerminalProps {
  readonly card: FreehandBashCard
  readonly failure: string | null
  readonly t: Translate
}

function Terminal({ card, failure, t }: TerminalProps): React.JSX.Element {
  const lines = useMemo(() => numbered(outputLines(card.output)), [card.output])
  const commandLines = useMemo(() => numbered(card.command.replace(/\n$/, "").split("\n")), [card])
  const notes = useMemo(() => numbered(card.notes), [card])
  const empty = lines.every((line) => line.text.trim() === "")
  const terminal = useRef<HTMLDivElement>(null)
  const { copied, onCopy } = useClipboardCopy(card.output, terminal)
  const cwd = card.status.kind === "not-run" ? null : card.status.cwd
  const state = failure === null ? "done" : "error"
  return (
    <div ref={terminal} className="fh-terminal" data-body="">
      <div className="fh-terminal-header">
        <div className="fh-prompt">
          <span className="fh-run-state-label">
            {failure === null ? t("state.done") : t("state.failed")}
          </span>
          {commandLines.map((line) => (
            <div key={line.id} className="fh-prompt-line">
              {line.id === 0 ? (
                <span className="fh-dot fh-run-state" data-state={state} aria-hidden="true" />
              ) : null}
              <span className="fh-cwd">{line.id > 0 || cwd === null ? "$" : promptLabel(cwd)}</span>
              <span className="fh-command">{line.text}</span>
            </div>
          ))}
        </div>
        {failure === null ? null : <span className="fh-status">{failure}</span>}
        {card.status.kind === "exited" ? (
          <span className="fh-duration">
            {t("duration", { seconds: (card.status.durationMs / 1000).toFixed(1) })}
          </span>
        ) : null}
        {empty ? null : (
          <button type="button" className="fh-copy" onClick={onCopy}>
            {copied ? t("copied") : t("copy")}
          </button>
        )}
      </div>
      {empty ? (
        <div className="fh-empty">{t("noOutput")}</div>
      ) : (
        <div className="fh-output">
          {lines.map((line) => (
            <div key={line.id} className="fh-line">
              {line.text}
            </div>
          ))}
        </div>
      )}
      {notes.length === 0 ? null : (
        <div className="fh-notes">
          <span className="fh-visually-hidden">{t("notes")}</span>
          {notes.map((note) => (
            <div key={note.id} className="fh-note">
              {note.text}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
