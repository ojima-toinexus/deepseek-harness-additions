import { useEffect, useMemo, useRef, useState } from "react"
import { CONTEXT_SEQ_KEY, type ContextItem, type ContextView } from "../core/context-view"
import {
  formatTokens,
  groupOf,
  groupShares,
  type ItemKind,
  itemKind,
  sharePercent,
  type TokenGroup,
} from "./context-model"
import type { ContextRead } from "./context-reader"
import type { Translate } from "./types"
import { useClipboardCopy } from "./use-clipboard-copy"

export type PanelState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly view: ContextView }
  | { readonly kind: "failed"; readonly message: string; readonly view: ContextView | null }

export function nextPanelState(current: PanelState, read: ContextRead): PanelState {
  if (read.ok) return { kind: "ready", view: read.view }
  return { kind: "failed", message: read.message, view: viewOf(current) }
}

function viewOf(state: PanelState): ContextView | null {
  switch (state.kind) {
    case "loading":
      return null
    case "ready":
      return state.view
    case "failed":
      return state.view
  }
}

export interface ContextPanelProps {
  readonly sessionId: string
  readonly useProjection: (key: string) => unknown
  readonly t: Translate
  readonly read: (sessionId: string) => Promise<ContextRead>
}

export function ContextPanel({ sessionId, useProjection, t, read }: ContextPanelProps) {
  const seq = useProjection(CONTEXT_SEQ_KEY)
  const [state, setState] = useState<PanelState>({ kind: "loading" })
  const [attempt, setAttempt] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const request = useMemo(() => ({ sessionId, seq, attempt }), [sessionId, seq, attempt])
  useEffect(() => {
    let live = true
    void read(request.sessionId).then((result) => {
      if (live) setState((current) => nextPanelState(current, result))
    })
    return () => {
      live = false
    }
  }, [read, request])
  const path = viewOf(state)?.transcriptPath ?? ""
  const { copied, onCopy } = useClipboardCopy(path, root)
  return (
    <div ref={root} className="fh-ctx">
      <ContextPanelBody
        state={state}
        t={t}
        copied={copied}
        onCopy={onCopy}
        onRetry={() => setAttempt((value) => value + 1)}
      />
    </div>
  )
}

export interface ContextPanelBodyProps {
  readonly state: PanelState
  readonly t: Translate
  readonly copied: boolean
  readonly onCopy: () => void
  readonly onRetry: () => void
}

export function ContextPanelBody({ state, t, copied, onCopy, onRetry }: ContextPanelBodyProps) {
  if (state.kind === "loading") {
    return (
      <div className="fh-ctx-state" role="status">
        {t("context.loading")}
      </div>
    )
  }
  const view = viewOf(state)
  return (
    <>
      {state.kind === "failed" ? (
        <div className="fh-ctx-error" role="alert">
          <span>{t("context.failed", { message: state.message })}</span>
          <button type="button" className="fh-ctx-button" onClick={onRetry}>
            {t("context.retry")}
          </button>
        </div>
      ) : null}
      {view === null ? null : <ViewBody view={view} t={t} copied={copied} onCopy={onCopy} />}
    </>
  )
}

interface ViewBodyProps {
  readonly view: ContextView
  readonly t: Translate
  readonly copied: boolean
  readonly onCopy: () => void
}

function ViewBody({ view, t, copied, onCopy }: ViewBodyProps) {
  const shares = groupShares(view)
  const counts = { items: view.items.length, tokens: formatTokens(view.totalTokens) }
  return (
    <>
      <div className="fh-ctx-head">
        <p className="fh-ctx-lede">
          {view.contextWindow === null
            ? t("context.lede", counts)
            : t("context.ledeWindow", { ...counts, window: formatTokens(view.contextWindow) })}
        </p>
        <p className="fh-ctx-explain">{t("context.explain")}</p>
        {shares.length === 0 ? null : (
          <>
            <div className="fh-ctx-bar" aria-hidden="true">
              {shares.map((share) => (
                <div
                  key={share.group}
                  className={`fh-ctx-segment fh-ctx-tint-${share.group}`}
                  style={{ width: widthOf(share.tokens, view.totalTokens) }}
                />
              ))}
            </div>
            <dl className="fh-ctx-legend">
              {shares.map((share) => (
                <div key={share.group} className="fh-ctx-legend-row">
                  <dt>
                    <span
                      className={`fh-ctx-swatch fh-ctx-tint-${share.group}`}
                      aria-hidden="true"
                    />
                    {t(`group.${share.group}`)}
                  </dt>
                  <dd>
                    {`~${formatTokens(share.tokens)} · ${sharePercent(share.tokens, view.totalTokens)}`}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        )}
        <div className="fh-ctx-path-row">
          <code className="fh-ctx-path" title={view.transcriptPath}>
            {view.transcriptPath}
          </code>
          <button type="button" className="fh-ctx-button" onClick={onCopy}>
            {copied ? t("context.copied") : t("context.copyPath")}
          </button>
        </div>
      </div>
      {view.items.length === 0 ? (
        <div className="fh-ctx-state">{t("context.empty")}</div>
      ) : (
        <ol className="fh-ctx-items" aria-label={t("context.items")}>
          {view.items.map((item) => (
            <ItemRow key={item.id} item={item} total={view.totalTokens} t={t} />
          ))}
        </ol>
      )}
    </>
  )
}

const QUIET_SOURCES: Readonly<Partial<Record<ItemKind, string>>> = {
  system: "system-prompt",
  user: "user",
}

function ItemRow({ item, total, t }: { item: ContextItem; total: number; t: Translate }) {
  const kind = itemKind(item)
  const group: TokenGroup = groupOf(kind)
  const showSource = QUIET_SOURCES[kind] !== item.source
  const preview = item.preview === "" ? t("context.noText") : item.preview
  return (
    <li className="fh-ctx-item" data-group={group}>
      <div className="fh-ctx-item-head">
        <span className={`fh-ctx-swatch fh-ctx-tint-${group}`} aria-hidden="true" />
        <span className="fh-ctx-kind">{t(`kind.${kind}`)}</span>
        <span className="fh-ctx-id">{`#${item.id}`}</span>
        {showSource ? <span className="fh-ctx-source">{item.source}</span> : null}
        {item.edited ? <span className="fh-ctx-badge">{t("context.edited")}</span> : null}
        <span className="fh-ctx-tokens">
          {`~${formatTokens(item.tokens)} · ${sharePercent(item.tokens, total)}`}
        </span>
      </div>
      <div className="fh-ctx-preview" data-empty={item.preview === "" ? "true" : undefined}>
        {preview}
        {item.images === 0 ? null : (
          <span className="fh-ctx-images">{` ${t("context.images", { count: item.images })}`}</span>
        )}
      </div>
    </li>
  )
}

function widthOf(tokens: number, total: number): string {
  return `${Math.round((tokens / total) * 10_000) / 100}%`
}
