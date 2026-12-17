import { useState } from "react"
import type { LoadedEdit } from "../core/edit-note"
import type { EditOrigin, EditRowState } from "./edit-rows"
import { Icon } from "./Icon"
import type { Translate } from "./types"

export interface EditRowProps {
  readonly node: { readonly data: EditRowState }
  readonly t: Translate
  readonly openContext: () => void
}

export function EditRowView({ node, t, openContext }: EditRowProps): React.JSX.Element {
  const { origin, edits } = node.data
  return (
    <div className="fh-edit-rows">
      {edits.map((edit) => (
        <EditLine key={edit.position} edit={edit} origin={origin} t={t} openContext={openContext} />
      ))}
    </div>
  )
}

interface EditLineProps {
  readonly edit: LoadedEdit
  readonly origin: EditOrigin
  readonly t: Translate
  readonly openContext: () => void
}

function EditLine(props: EditLineProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return <EditLineView {...props} open={open} onToggle={() => setOpen((value) => !value)} />
}

export interface EditLineViewProps extends EditLineProps {
  readonly open: boolean
  readonly onToggle: () => void
}

export function EditLineView({
  edit,
  origin,
  t,
  openContext,
  open,
  onToggle,
}: EditLineViewProps): React.JSX.Element {
  return (
    <div className="fh-edit-row">
      <button type="button" className="fh-edit-button" aria-expanded={open} onClick={onToggle}>
        <span className="fh-edit-leading" aria-hidden="true">
          <span className="fh-edit-icon" data-fh-edit-icon="context">
            <Icon glyph="api-outline" size={14} />
          </span>
          <span className="fh-edit-icon fh-edit-disclosure">
            <Icon glyph={open ? "chevron-down-outline" : "chevron-right-outline"} size={14} />
          </span>
        </span>
        <span className="fh-edit-title">
          {origin === "command" ? t("edit.byModel") : t("edit.betweenTurns")}
        </span>
        <span className="fh-edit-sep" aria-hidden="true" />
        <span className="fh-edit-summary">
          {t("edit.items", { before: edit.before, after: edit.after })}
        </span>
      </button>
      {open ? (
        <div className="fh-edit-body">
          <div className="fh-edit-note">{edit.note}</div>
          <button type="button" className="fh-edit-open" onClick={openContext}>
            <Icon glyph="api-outline" size={12} />
            {t("edit.open")}
          </button>
        </div>
      ) : null}
    </div>
  )
}
