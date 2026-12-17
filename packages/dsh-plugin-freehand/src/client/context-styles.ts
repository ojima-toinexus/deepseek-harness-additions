const FOCUS_RING =
  "outline: 1.5px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 2px;"

export const CONTEXT_CSS = `
[data-freehand-plugin] .fh-edit-rows {
  display: flex;
  flex-direction: column;
}
[data-freehand-plugin] .fh-edit-row {
  --fh-edit-height: calc(24px + var(--dsh-content-font-delta, 0px));
  padding: 2px 0;
}
[data-freehand-plugin] .fh-edit-button {
  display: flex;
  align-items: center;
  width: 100%;
  height: var(--fh-edit-height);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: none;
  color: var(--dsw-alias-label-tertiary);
  transition: color 100ms ease;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
[data-freehand-plugin] .fh-edit-button:focus-visible {
  ${FOCUS_RING}
}
[data-freehand-plugin] .fh-edit-leading {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: calc(16px + var(--dsh-content-font-delta, 0px));
  height: calc(16px + var(--dsh-content-font-delta, 0px));
  margin-right: 6px;
  color: inherit;
}
[data-freehand-plugin] .fh-edit-leading svg {
  width: calc(14px + var(--dsh-content-font-delta, 0px));
  height: calc(14px + var(--dsh-content-font-delta, 0px));
}
[data-freehand-plugin] .fh-edit-icon {
  display: inline-flex;
  grid-area: 1 / 1;
  align-items: center;
  justify-content: center;
}
[data-freehand-plugin] .fh-edit-disclosure {
  opacity: 0;
}
[data-freehand-plugin] .fh-edit-button:focus-visible [data-fh-edit-icon],
[data-freehand-plugin] .fh-edit-button[aria-expanded="true"] [data-fh-edit-icon] {
  opacity: 0;
}
[data-freehand-plugin] .fh-edit-button:focus-visible .fh-edit-disclosure,
[data-freehand-plugin] .fh-edit-button[aria-expanded="true"] .fh-edit-disclosure {
  opacity: 1;
}
@media (hover: hover) {
  [data-freehand-plugin] .fh-edit-button:hover {
    color: var(--dsw-alias-label-secondary);
    background: var(--dsw-alias-interactive-bg-hover);
  }
  [data-freehand-plugin] .fh-edit-button:hover [data-fh-edit-icon] {
    opacity: 0;
  }
  [data-freehand-plugin] .fh-edit-button:hover .fh-edit-disclosure {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  [data-freehand-plugin] .fh-edit-button {
    transition: none;
  }
}
[data-freehand-plugin] .fh-edit-title {
  flex: none;
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: var(--fh-edit-height);
  color: inherit;
}
[data-freehand-plugin] .fh-edit-sep {
  flex: none;
  width: 2px;
  height: 2px;
  margin: 0 8px;
  border-radius: 1px;
  background: var(--dsw-alias-label-caption);
}
[data-freehand-plugin] .fh-edit-summary {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  color: inherit;
  font-size: var(--dsh-content-font-size-secondary, 13px);
  font-variant-numeric: tabular-nums;
  line-height: var(--fh-edit-height);
  text-overflow: ellipsis;
  white-space: nowrap;
}
[data-freehand-plugin] .fh-edit-body {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 4px 0 4px calc(22px + var(--dsh-content-font-delta, 0px));
  color: var(--dsw-alias-label-tertiary);
}
[data-freehand-plugin] .fh-edit-note {
  font: var(--dsw-font-markdown-code-block-small);
  font-size: 12px;
  line-height: 18px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
[data-freehand-plugin] .fh-edit-open,
[data-freehand-plugin] .fh-ctx-button {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 4px;
  margin: 0;
  padding: 2px 10px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: 999px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
  cursor: pointer;
}
[data-freehand-plugin] .fh-edit-open:focus-visible,
[data-freehand-plugin] .fh-ctx-button:focus-visible,
[data-freehand-plugin] .fh-header-button:focus-visible {
  ${FOCUS_RING}
}
@media (hover: hover) {
  [data-freehand-plugin] .fh-edit-open:hover,
  [data-freehand-plugin] .fh-ctx-button:hover {
    background: var(--dsw-alias-interactive-bg-hover-solid);
    color: var(--dsw-alias-label-primary);
  }
}
[data-freehand-plugin] .fh-header-button {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin: 0 0 0 4px;
  padding: 0;
  border: 0;
  border-radius: 28px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
}
[data-freehand-plugin] .fh-header-button svg {
  flex: none;
}
[data-freehand-plugin] .fh-header-button:focus-visible {
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-interactive-bg-hover);
}
@media (hover: hover) {
  [data-freehand-plugin] .fh-header-button:hover {
    color: var(--dsw-alias-label-secondary);
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
[data-freehand-plugin] .fh-tab-icon {
  flex: none;
  color: var(--dsw-alias-label-secondary);
}
[data-freehand-plugin] .fh-ctx {
  box-sizing: border-box;
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  padding: 12px 16px 16px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: 1.5;
}
[data-freehand-plugin] .fh-ctx-state {
  padding: 24px 0;
  color: var(--dsw-alias-label-tertiary);
  text-align: center;
}
[data-freehand-plugin] .fh-ctx-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
  padding: 8px 10px;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-state-error-primary);
  overflow-wrap: anywhere;
}
[data-freehand-plugin] .fh-ctx-head {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-bottom: 12px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}
[data-freehand-plugin] .fh-ctx-lede {
  margin: 0;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
[data-freehand-plugin] .fh-ctx-explain {
  margin: 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
}
[data-freehand-plugin] .fh-ctx-bar {
  display: flex;
  gap: 1px;
  margin: 6px 0 4px;
  height: 4px;
  border-radius: 999px;
  background: var(--dsw-alias-interactive-bg-hover);
  overflow: hidden;
}
[data-freehand-plugin] .fh-ctx-segment {
  flex: none;
  min-width: 2px;
  height: 100%;
  border-radius: 1px;
  background: var(--fh-tint);
}
[data-freehand-plugin] .fh-ctx-swatch {
  display: inline-block;
  flex: none;
  width: 8px;
  height: 8px;
  margin-right: 6px;
  border-radius: 2px;
  background: var(--fh-tint);
}
[data-freehand-plugin] .fh-ctx-tint-system {
  --fh-tint: var(--dsw-alias-chart-system);
}
[data-freehand-plugin] .fh-ctx-tint-messages {
  --fh-tint: var(--dsw-alias-chart-messages);
}
[data-freehand-plugin] .fh-ctx-tint-tools {
  --fh-tint: var(--dsw-alias-chart-tools);
}
[data-freehand-plugin] .fh-ctx-legend {
  margin: 0;
  font-size: 12px;
  line-height: 20px;
}
[data-freehand-plugin] .fh-ctx-legend-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
[data-freehand-plugin] .fh-ctx-legend-row dt {
  color: var(--dsw-alias-label-secondary);
}
[data-freehand-plugin] .fh-ctx-legend-row dd {
  margin: 0;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
}
[data-freehand-plugin] .fh-ctx-path-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  margin-top: 4px;
}
[data-freehand-plugin] .fh-ctx-path {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--dsw-font-markdown-code-block-small);
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
[data-freehand-plugin] .fh-ctx-items {
  margin: 0;
  padding: 0;
  list-style: none;
}
[data-freehand-plugin] .fh-ctx-item {
  min-width: 0;
  padding: 8px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}
[data-freehand-plugin] .fh-ctx-item-head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
[data-freehand-plugin] .fh-ctx-item-head .fh-ctx-swatch {
  margin-right: 0;
}
[data-freehand-plugin] .fh-ctx-kind {
  flex: none;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
[data-freehand-plugin] .fh-ctx-id {
  flex: none;
  font-variant-numeric: tabular-nums;
}
[data-freehand-plugin] .fh-ctx-source {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
[data-freehand-plugin] .fh-ctx-badge {
  flex: none;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
}
[data-freehand-plugin] .fh-ctx-tokens {
  flex: none;
  margin-left: auto;
  font-variant-numeric: tabular-nums;
}
[data-freehand-plugin] .fh-ctx-preview {
  display: -webkit-box;
  margin-top: 2px;
  padding-left: 14px;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
[data-freehand-plugin] .fh-ctx-preview[data-empty] {
  color: var(--dsw-alias-label-tertiary);
  font-style: italic;
}
[data-freehand-plugin] .fh-ctx-images {
  color: var(--dsw-alias-label-tertiary);
}
`
