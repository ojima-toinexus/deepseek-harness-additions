export const INBOX_CSS = `
.dsh-inbox {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
}

.dsh-inbox:not([data-rail]) {
  flex: none;
  max-height: 100cqh;
}

.dsh-inbox:not([data-rail])[data-searching] {
  height: 100cqh;
}

.dsh-inbox-header {
  flex: none;
  display: flex;
  align-items: center;
  height: 36px;
  box-sizing: border-box;
}

.dsh-inbox-search {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 4px 0 6px;
  box-sizing: border-box;
  border: 0.5px solid transparent;
  border-radius: var(--dsw-radius-md);
  color: var(--dsw-alias-label-tertiary);
  cursor: text;
}

.dsh-inbox-search:focus-within,
.dsh-inbox[data-searching] .dsh-inbox-search {
  border-color: var(--dsw-alias-border-l4);
}

@media (hover: hover) {
  .dsh-inbox-search:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsh-inbox-search input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  font: inherit;
  font-size: 13px;
  line-height: 18px;
  color: var(--dsw-alias-label-primary);
}

.dsh-inbox-search input::placeholder {
  color: var(--dsw-alias-label-tertiary);
}

@media (pointer: coarse) {
  .dsh-inbox-search input {
    font-size: 16px;
  }
}

.dsh-inbox-list {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-bottom: 16px;
}

.dsh-inbox:not([data-rail]) .dsh-inbox-list {
  display: flex;
  margin-left: -4px;
  margin-right: calc(2px - var(--dsh-sidebar-inline-padding));
  padding-left: 4px;
  padding-right: calc(var(--dsh-sidebar-inline-padding) - var(--dsh-scrollbar-width) - 2px);
  overflow-x: hidden;
  overflow-y: auto;
  scrollbar-gutter: stable;
}

@container scroll-state(scrollable: bottom) {
  .dsh-inbox:not([data-rail]) .dsh-inbox-list {
    overflow-y: hidden;
  }
}

.dsh-inbox-rail-button,
.dsh-inbox-icon-button {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  padding: 0;
  background: transparent;
  cursor: pointer;
  color: var(--dsw-alias-label-tertiary);
}

.dsh-inbox-rail-button {
  width: 36px;
  height: 36px;
  border-radius: var(--dsw-radius-md);
  color: var(--dsw-alias-label-primary);
}

.dsh-inbox-icon-button {
  width: 24px;
  height: 24px;
  margin: -2px;
  border-radius: var(--dsw-radius-xs);
}

.dsh-inbox-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.dsh-inbox-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-inline-size: 0;
  margin: 0;
  padding: 0;
  border: none;
}

.dsh-inbox-icon-button:focus-visible,
.dsh-inbox-rail-button:focus-visible,
.dsh-inbox-text-button:focus-visible,
.dsh-inbox-shelf:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: -2px;
}

@media (hover: hover) {
  .dsh-inbox-icon-button:hover,
  .dsh-inbox-text-button:hover {
    color: var(--dsw-alias-label-primary);
  }

  .dsh-inbox-rail-button:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsh-inbox-label {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 24px;
  margin-top: 6px;
  padding: 0 var(--dsh-sidebar-row-padding);
  font-size: 12px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
}

.dsh-inbox-label:first-child {
  margin-top: 0;
}

.dsh-inbox-label::after {
  content: "";
  flex: 1;
  height: 0.5px;
  background: var(--dsw-alias-border-l1);
}

.dsh-inbox-shelf {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  height: 28px;
  margin-top: 6px;
  padding: 0 var(--dsh-sidebar-row-padding);
  box-sizing: border-box;
  border: none;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  line-height: 16px;
  text-align: left;
  color: var(--dsw-alias-label-tertiary);
}

@media (hover: hover) {
  .dsh-inbox-shelf:hover {
    color: var(--dsw-alias-label-secondary);
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsh-inbox-shelf-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dsh-inbox-shelf-attention {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-state-warn-primary);
}

.dsh-inbox-shelf-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsw-alias-state-warn-primary);
}

.dsh-inbox-shelf-count {
  margin-left: auto;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.dsh-inbox-shelf-attention + .dsh-inbox-shelf-count {
  margin-left: 8px;
}

.dsh-inbox-chevron {
  transition: transform 150ms var(--ds-ease-in-out);
}

.dsh-inbox-shelf[aria-expanded="true"] .dsh-inbox-chevron {
  transform: rotate(90deg);
}

.dsh-inbox-empty {
  padding: 10px var(--dsh-sidebar-row-padding);
  font-size: 13px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}

.dsh-inbox-error {
  margin: 4px 0;
  padding: 8px var(--dsh-sidebar-row-padding);
  border-radius: var(--dsw-radius-md);
  font-size: 12px;
  line-height: 16px;
  color: var(--dsw-alias-state-error-primary);
}

.dsh-inbox-row {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  box-sizing: border-box;
  border-radius: var(--dsw-radius-md);
  border-inline: var(--dsh-sidebar-paint-inset) solid transparent;
  background-clip: padding-box;
  padding: 0 8px 0 calc(var(--dsh-sidebar-row-padding) - var(--dsh-sidebar-paint-inset));
  cursor: pointer;
  -webkit-user-select: none;
  user-select: none;
  outline: none;
}

.dsh-inbox-row:focus-visible {
  box-shadow: inset 0 0 0 2px var(--dsw-alias-state-business-primary);
}

.dsh-inbox-row[data-selected] {
  background-color: var(--dsw-alias-interactive-bg-hover);
}

@media (hover: hover) {
  .dsh-inbox-row:hover {
    background-color: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsh-inbox-card {
  min-height: 52px;
  padding-top: 6px;
  padding-bottom: 6px;
  gap: 2px;
}

.dsh-inbox-line {
  height: 32px;
}

.dsh-inbox-line[data-detail] {
  height: auto;
  min-height: 32px;
  padding-top: 4px;
  padding-bottom: 4px;
}

.dsh-inbox-meta,
.dsh-inbox-main {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.dsh-inbox-meta {
  height: 20px;
  font-size: 12px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
}

.dsh-inbox-workspace {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dsh-inbox-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  line-height: 20px;
  font-weight: 400;
  color: var(--dsw-alias-label-secondary);
}

.dsh-inbox-row[data-attention] .dsh-inbox-title,
.dsh-inbox-row[data-selected] .dsh-inbox-title {
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}

.dsh-inbox-line .dsh-inbox-title {
  color: var(--dsw-alias-label-tertiary);
}

@media (hover: hover) {
  .dsh-inbox-row:hover .dsh-inbox-title {
    color: var(--dsw-alias-label-primary);
  }
}

.dsh-inbox-untitled {
  font-style: italic;
}

.dsh-inbox-resting {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-tertiary);
}

.dsh-inbox-actions {
  flex: none;
  display: none;
  align-items: center;
  gap: 8px;
}

@media (hover: hover) {
  .dsh-inbox-row:hover .dsh-inbox-actions,
  html[data-input-modality="keyboard"] .dsh-inbox-row:focus-within .dsh-inbox-actions,
  .dsh-inbox-row[data-menu-open] .dsh-inbox-actions {
    display: inline-flex;
  }

  .dsh-inbox-row:hover .dsh-inbox-resting,
  html[data-input-modality="keyboard"] .dsh-inbox-row:focus-within .dsh-inbox-resting,
  .dsh-inbox-row[data-menu-open] .dsh-inbox-resting {
    display: none;
  }
}

@media (hover: none) {
  .dsh-inbox-actions {
    display: inline-flex;
  }

  .dsh-inbox-actions .dsh-inbox-quick:not([data-primary]),
  .dsh-inbox-quick-text {
    display: none;
  }
}

.dsh-inbox-text-button {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 22px;
  margin: -1px 0;
  padding: 0 6px;
  border: none;
  border-radius: var(--dsw-radius-xs);
  background: transparent;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  line-height: 16px;
  color: var(--dsw-alias-label-secondary);
}

.dsh-inbox-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 500;
}

.dsh-inbox-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.dsh-inbox-status[data-tone="warn"] {
  color: var(--dsw-alias-state-warn-primary);
}

.dsh-inbox-status[data-tone="busy"] {
  color: var(--dsw-alias-state-business-primary);
}

.dsh-inbox-status[data-tone="error"] {
  color: var(--dsw-alias-state-error-primary);
}

.dsh-inbox-status[data-tone="done"] {
  color: var(--dsw-alias-state-success-primary);
}

.dsh-inbox-status[data-tone="busy"] .dsh-inbox-dot {
  animation: dsh-inbox-pulse 1.4s var(--ds-ease-in-out) infinite;
}

@keyframes dsh-inbox-pulse {
  50% {
    opacity: 0.35;
  }
}

.dsh-inbox-pin {
  flex: none;
  display: inline-flex;
  color: var(--dsw-alias-label-caption);
}

.dsh-inbox-more {
  margin: 4px var(--dsh-sidebar-row-padding);
}

.dsh-inbox-snippet {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  line-height: 16px;
  color: var(--dsw-alias-label-secondary);
}

.dsh-inbox-toggle {
  position: relative;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: var(--dsw-radius-md);
  padding: 0;
  background: transparent;
  cursor: pointer;
  color: var(--dsw-alias-label-secondary);
}

.dsh-inbox-toggle[data-rail] {
  width: 36px;
  height: 36px;
  color: var(--dsw-alias-label-primary);
}

.dsh-inbox-toggle[aria-pressed="true"] {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}

@media (hover: hover) {
  .dsh-inbox-toggle:hover {
    color: var(--dsw-alias-label-primary);
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsh-inbox-toggle:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: -2px;
}

.dsh-inbox-badge {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsw-alias-state-warn-primary);
}

@media (prefers-reduced-motion: reduce) {
  .dsh-inbox-chevron {
    transition: none;
  }

  .dsh-inbox-status[data-tone="busy"] .dsh-inbox-dot {
    animation: none;
  }
}
`
