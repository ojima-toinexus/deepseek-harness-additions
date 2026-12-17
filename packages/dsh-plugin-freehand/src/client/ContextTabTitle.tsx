import { Icon } from "./Icon"
import type { Translate } from "./types"

export function ContextTabTitle({ t }: { readonly t: Translate }) {
  return (
    <>
      <Icon glyph="api-outline" size={16} className="fh-tab-icon" />
      {t("context.tab")}
    </>
  )
}
