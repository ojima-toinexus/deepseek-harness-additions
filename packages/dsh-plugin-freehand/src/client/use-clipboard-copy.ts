import { type RefObject, useCallback, useEffect, useState } from "react"
import { browserClipboardPage, writeClipboard } from "./clipboard"

const COPIED_MS = 1000

export function useClipboardCopy(
  text: string,
  host: RefObject<HTMLDivElement | null>,
): { copied: boolean; onCopy: () => void } {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return undefined
    const timer = window.setTimeout(() => setCopied(false), COPIED_MS)
    return () => window.clearTimeout(timer)
  }, [copied])
  const onCopy = useCallback(() => {
    const element = host.current
    if (element === null) return
    writeClipboard(text, browserClipboardPage(), element).then(setCopied, () => setCopied(false))
  }, [text, host])
  return { copied, onCopy }
}
