import { CONTEXT_CSS } from "./context-styles"

const PLUGIN_ID = "@loutres/dsh-plugin-freehand"
const ROOT_ATTRIBUTE = "data-freehand-plugin"

export const FREEHAND_CSS = `
[data-freehand-plugin] .fh-card {
  display: flex;
  flex-direction: column;
}
[data-freehand-plugin] .fh-row {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  width: 100%;
  margin: 0;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  text-align: left;
  height: calc(24px + var(--dsh-content-font-delta, 0px));
  min-width: 0;
  color: var(--dsw-alias-label-tertiary);
  transition: color 100ms ease;
}
[data-freehand-plugin] .fh-row[data-expandable] {
  cursor: pointer;
}
[data-freehand-plugin] .fh-leading {
  position: relative;
  flex: none;
  width: calc(16px + var(--dsh-content-font-delta, 0px));
  height: calc(16px + var(--dsh-content-font-delta, 0px));
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-right: 6px;
  color: inherit;
}
[data-freehand-plugin] .fh-leading svg {
  width: calc(14px + var(--dsh-content-font-delta, 0px));
  height: calc(14px + var(--dsh-content-font-delta, 0px));
}
[data-freehand-plugin] .fh-chevron {
  color: inherit;
}
[data-freehand-plugin] .fh-icon-idle {
  display: inline-flex;
  opacity: 1;
  transition: opacity 100ms ease;
}
[data-freehand-plugin] .fh-chevron-hover {
  position: absolute;
  inset: 0;
  margin: auto;
  opacity: 0;
  transition: opacity 100ms ease;
}
@media (hover: hover) {
  [data-freehand-plugin] .fh-row:hover {
    color: var(--dsw-alias-label-secondary);
  }
  [data-freehand-plugin] .fh-row:hover .fh-icon-idle {
    opacity: 0;
  }
  [data-freehand-plugin] .fh-row:hover .fh-chevron-hover {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  [data-freehand-plugin] .fh-row {
    transition: none;
  }
}
[data-freehand-plugin] .fh-text {
  position: relative;
  display: inline-grid;
  width: max-content;
  max-width: 100%;
  min-width: 0;
  vertical-align: top;
  color: inherit;
}
[data-freehand-plugin] .fh-text-content {
  display: flex;
  align-items: center;
  min-width: 0;
}
[data-freehand-plugin] .fh-title {
  flex: none;
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: calc(24px + var(--dsh-content-font-delta, 0px));
}
[data-freehand-plugin] .fh-sep {
  flex: none;
  width: 2px;
  height: 2px;
  border-radius: 1px;
  margin: 0 8px;
  background: var(--dsw-alias-label-caption);
}
[data-freehand-plugin] .fh-summary {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: calc(24px + var(--dsh-content-font-delta, 0px));
}
[data-freehand-plugin] .fh-badge {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 5px;
  margin-left: 8px;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 17px;
  font-weight: 500;
  white-space: nowrap;
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-secondary);
}
[data-freehand-plugin] .fh-badge-dot {
  flex: none;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--dsw-alias-state-error-primary);
}
[data-freehand-plugin] .fh-visually-hidden,
[data-freehand-plugin] .fh-run-state-label {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
[data-freehand-plugin] .fh-body {
  display: flex;
  flex-direction: column;
}
[data-freehand-plugin] .fh-terminal {
  --fh-terminal-radius: var(--dsw-radius-lg);
  --fh-terminal-line-height: 18px;
  --fh-terminal-font: var(--dsw-font-markdown-code-block-small);
  --fh-terminal-gutter: 30px;
  position: relative;
  margin: 4px 0 4px 4px;
  padding-left: var(--fh-terminal-gutter);
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--fh-terminal-radius);
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-markdown-code-block);
}
[data-freehand-plugin] .fh-terminal-header {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin-left: calc(-1 * var(--fh-terminal-gutter));
  padding: 9px 14px 9px var(--fh-terminal-gutter);
  max-height: 150px;
  overflow-y: auto;
}
[data-freehand-plugin] .fh-terminal[data-body] .fh-terminal-header {
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}
[data-freehand-plugin] .fh-prompt {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  font: var(--fh-terminal-font);
}
[data-freehand-plugin] .fh-prompt-line {
  position: relative;
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  line-height: var(--fh-terminal-line-height);
}
[data-freehand-plugin] .fh-dot {
  position: relative;
  display: inline-block;
  flex: none;
  width: 10px;
  height: 10px;
}
[data-freehand-plugin] .fh-dot::after {
  content: "";
  position: absolute;
  inset: 20%;
  border-radius: 50%;
  background: currentColor;
}
[data-freehand-plugin] .fh-dot[data-state="done"] {
  color: var(--dsw-alias-state-success-primary);
}
[data-freehand-plugin] .fh-dot[data-state="error"] {
  color: var(--dsw-alias-state-error-primary);
}
[data-freehand-plugin] .fh-run-state {
  position: absolute;
  left: calc(-1 * var(--fh-terminal-gutter) + 8px);
  top: calc(var(--fh-terminal-line-height) / 2);
  transform: translateY(-50%);
}
[data-freehand-plugin] .fh-cwd {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
}
[data-freehand-plugin] .fh-command {
  display: block;
  min-width: 0;
  overflow-x: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--dsw-alias-label-primary);
}
[data-freehand-plugin] .fh-command:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: -2px;
}
[data-freehand-plugin] .fh-status {
  display: inline-flex;
  flex: none;
  align-items: center;
  position: sticky;
  top: 0;
  height: var(--fh-terminal-line-height);
  padding: 0 8px;
  border-radius: 999px;
  font-size: 12px;
  line-height: 18px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-state-error-primary);
}
[data-freehand-plugin] .fh-duration {
  flex: none;
  position: sticky;
  top: 0;
  font: var(--dsw-font-xs-13);
  line-height: var(--fh-terminal-line-height);
  color: var(--dsw-alias-label-tertiary);
}
[data-freehand-plugin] .fh-copy {
  flex: none;
  position: sticky;
  top: 0;
  margin: 0;
  padding: 0;
  border: none;
  background-color: var(--dsw-alias-markdown-code-block);
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  font: var(--dsw-font-xs-13);
  line-height: var(--fh-terminal-line-height);
}
[data-freehand-plugin] .fh-copy-source {
  position: fixed;
  left: -9999px;
}
[data-freehand-plugin] .fh-output {
  max-height: 224px;
  padding: 12px 14px 12px 0;
  font: var(--fh-terminal-font);
  overflow-x: auto;
  overflow-y: auto;
}
[data-freehand-plugin] .fh-line {
  min-height: var(--fh-terminal-line-height);
  line-height: var(--fh-terminal-line-height);
  white-space: pre;
  overflow-wrap: anywhere;
}
[data-freehand-plugin] .fh-empty {
  padding: 12px 14px 12px 0;
  font: var(--fh-terminal-font);
  color: var(--dsw-alias-label-tertiary);
}
[data-freehand-plugin] .fh-notes {
  margin-left: calc(-1 * var(--fh-terminal-gutter));
  padding: 8px 14px 9px var(--fh-terminal-gutter);
  border-top: 0.5px solid var(--dsw-alias-border-l2);
  font: var(--fh-terminal-font);
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
}
[data-freehand-plugin] .fh-note {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
[data-freehand-plugin] .fh-inspect {
  display: inline-flex;
  align-self: flex-start;
  align-items: center;
  gap: 4px;
  margin: 4px 0 2px 4px;
  padding: 2px 8px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: 999px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  cursor: pointer;
  opacity: 0;
  transition: opacity 100ms ease;
}
[data-freehand-plugin] .fh-inspect:focus-visible {
  opacity: 1;
}
@media (hover: hover) {
  [data-freehand-plugin] .fh-card:hover .fh-inspect {
    opacity: 1;
  }
  [data-freehand-plugin] .fh-inspect:hover {
    background: var(--dsw-alias-interactive-bg-hover-solid);
    color: var(--dsw-alias-label-primary);
  }
}
@media (hover: none) {
  [data-freehand-plugin] .fh-inspect {
    opacity: 1;
  }
}
`

export function installStyles(doc: Document): () => void {
  const root = doc.documentElement
  root.setAttribute(ROOT_ATTRIBUTE, "")
  const style = doc.createElement("style")
  style.dataset.plugin = PLUGIN_ID
  style.dataset.pluginCss = `${PLUGIN_ID}/freehand.css`
  style.textContent = `${FREEHAND_CSS}${CONTEXT_CSS}`
  doc.head.append(style)
  return () => {
    style.remove()
    root.removeAttribute(ROOT_ATTRIBUTE)
  }
}
