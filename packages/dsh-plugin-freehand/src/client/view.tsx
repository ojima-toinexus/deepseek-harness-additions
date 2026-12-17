import { useMemo } from "react"
import { BashCard } from "./BashCard"
import { freehandCardOf } from "./card"
import type { BashViewProps, ToolResultBlock, Translate } from "./types"

const sameTranslate = (t: Translate): Translate => t

export function FreehandBashView(props: BashViewProps): React.JSX.Element {
  const { useFreehandText, standardView: Standard, ...standardProps } = props
  const t = useFreehandText(sameTranslate)
  const card = useMemo(
    () => (props.phase === "result" ? freehandCardOf(props.block as ToolResultBlock) : null),
    [props.phase, props.block],
  )
  if (card === null) return <Standard {...standardProps} />
  return <BashCard card={card} t={t} useDisclosure={props.useDisclosure} inspect={props.inspect} />
}
