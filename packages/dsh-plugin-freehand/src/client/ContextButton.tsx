import { CREATOR_PRESET_ID, PRESET_ID } from "../preset"
import { Icon } from "./Icon"
import type { Translate } from "./types"

export interface ContextButtonProps {
  readonly useProjection: (key: string) => unknown
  readonly t: Translate
  readonly open: () => void
}

export function ContextButton({ useProjection, t, open }: ContextButtonProps) {
  const preset = useProjection("agentPreset")
  if (preset !== PRESET_ID && preset !== CREATOR_PRESET_ID) return null
  const label = t("context.button")
  return (
    <button
      type="button"
      className="fh-header-button"
      aria-label={label}
      title={label}
      onClick={open}
    >
      <Icon glyph="api-outline" size={16} />
    </button>
  )
}
