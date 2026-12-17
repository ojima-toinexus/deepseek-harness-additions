import { useId, useState } from "react"
import { createPortal } from "react-dom"
import { EditDialog } from "./EditDialog"
import type { EditOutcome, EditRequest } from "./edit"
import { IconEdit } from "./icons"
import {
  type ChatSnapshot,
  type EditableMessage,
  editableMessage,
  editUnavailable,
  findMessageNode,
} from "./message"
import type { SessionSnapshot, Translate } from "./types"

/** Runs one edit of a sent message. */
export type EditHandler = (request: EditRequest) => Promise<EditOutcome>

/** The props a `conversation.chat.user-actions` entry receives. */
export interface EditActionProps {
  messageId: string
  sessionId: string
  useChat: <T>(selector: (snapshot: ChatSnapshot) => T) => T
  useSession: <T>(selector: (snapshot: SessionSnapshot) => T) => T
  useAccess: (action: string) => boolean
  t: Translate
  edit: EditHandler
}

/**
 * The Edit action for one user message. It opens a dialog and sends its text
 * through the injected edit handler.
 * @param props - the message identity, session hooks, copy, and edit handler.
 * @returns the action, or nothing for a message it cannot edit.
 */
export function EditAction({
  messageId,
  sessionId,
  useChat,
  useSession,
  useAccess,
  t,
  edit,
}: EditActionProps) {
  const node = useChat((snapshot) => findMessageNode(snapshot, messageId))
  const message = node === undefined ? undefined : editableMessage(node)
  const running = useSession((snapshot) => snapshot.running)
  const subagent = useSession(
    (snapshot) => snapshot.subagent !== null && snapshot.subagent !== undefined,
  )
  const forkAllowed = useAccess("session/fork")
  const [target, setTarget] = useState<EditableMessage | null>(null)
  const reasonId = useId()

  const unavailable =
    message === undefined
      ? undefined
      : editUnavailable({ forkAllowed, running, hasFiles: message.parts.hasFiles })
  const visible = message !== undefined && !subagent
  const label = t("edit")
  const reason = unavailable === undefined ? undefined : t(`edit.${unavailable}`)

  const dialog =
    target === null
      ? null
      : createPortal(
          <EditDialog
            t={t}
            message={target}
            onCancel={() => setTarget(null)}
            onSend={async (text) => {
              const outcome = await edit({
                sessionId,
                turn: target.turn,
                turnStartSeq: target.turnStartSeq,
                content: target.content,
                text,
              })
              if (outcome.ok) setTarget(null)
              return outcome
            }}
          />,
          document.body,
        )

  if (!visible && target === null) return null

  return (
    <>
      {visible && message !== undefined ? (
        <button
          type="button"
          className="dsh-em-action"
          aria-label={label}
          aria-disabled={unavailable === undefined ? undefined : true}
          aria-describedby={reason === undefined ? undefined : reasonId}
          data-unavailable={unavailable === undefined ? undefined : ""}
          title={reason ?? label}
          onClick={unavailable === undefined ? () => setTarget(message) : undefined}
        >
          <IconEdit />
        </button>
      ) : null}
      {visible && reason !== undefined ? (
        <span id={reasonId} className="dsh-em-hidden">
          {reason}
        </span>
      ) : null}
      {dialog}
    </>
  )
}
