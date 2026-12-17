/**
 * Styles. The action button copies the shipped message action. The dialog
 * copies the shipped modal and small buttons, renamed under `dsh-em-`; only
 * theme tokens are shared with the host.
 */
export const EDIT_CSS = [
  ".dsh-em-action{width:calc(28px + var(--dsh-content-font-delta,0px));height:calc(28px + var(--dsh-content-font-delta,0px));border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-tertiary);cursor:pointer;background:0 0;border:none;justify-content:center;align-items:center;padding:6px;display:inline-flex}",
  ".dsh-em-action svg{width:calc(15px + var(--dsh-content-font-delta,0px));height:calc(15px + var(--dsh-content-font-delta,0px))}",
  ".dsh-em-action:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}",
  ".dsh-em-action:focus-visible{outline:none;box-shadow:0 0 0 2px var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary))}",
  ".dsh-em-action[data-unavailable]{cursor:default;opacity:.4}",
  ".dsh-em-action[data-unavailable]:hover{color:var(--dsw-alias-label-tertiary);background:0 0}",
  ".dsh-em-hidden{clip:rect(0 0 0 0);white-space:nowrap;width:1px;height:1px;position:absolute;overflow:hidden}",
  ".dsh-em-dialog-root{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px;pointer-events:auto}",
  ".dsh-em-mask{position:absolute;inset:0;background:var(--dsw-alias-bg-mask-1);backdrop-filter:var(--dsw-mask-blur)}",
  ".dsh-em-dialog{box-sizing:border-box;position:relative;z-index:1;display:flex;flex-direction:column;gap:16px;width:min(480px,100%);max-height:100%;overflow:auto;padding:20px 24px 24px;border-radius:var(--dsw-radius-panel);background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-prominent);animation:dsh-em-enter var(--ds-transition-duration) var(--ds-ease-in-out)}",
  "@keyframes dsh-em-enter{0%{opacity:0}to{opacity:1}}",
  ".dsh-em-head{display:flex;align-items:center;justify-content:space-between;gap:8px}",
  ".dsh-em-title{margin:0;font-size:16px;line-height:24px;font-weight:500;color:var(--dsw-alias-label-primary)}",
  ".dsh-em-close{flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:none;border-radius:var(--dsw-radius-sm);background:transparent;cursor:pointer;color:var(--dsw-alias-label-secondary)}",
  ".dsh-em-close:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}",
  ".dsh-em-close:disabled{cursor:not-allowed;opacity:.4}",
  ".dsh-em-close:focus-visible{outline:none;box-shadow:0 0 0 2px var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary))}",
  ".dsh-em-input{box-sizing:border-box;width:100%;min-height:140px;max-height:45vh;margin:0;padding:10px 12px;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);outline:none;resize:vertical;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:var(--dsh-content-font-size,14px);line-height:calc(22px + var(--dsh-content-font-delta,0px));white-space:pre-wrap;word-break:break-word}",
  ".dsh-em-input:focus{border-color:var(--dsw-alias-state-business-primary)}",
  ".dsh-em-input:disabled{color:var(--dsw-alias-label-secondary)}",
  ".dsh-em-notes{display:flex;flex-direction:column;gap:2px;color:var(--dsw-alias-label-tertiary);font-size:var(--dsh-content-font-size-secondary,13px);line-height:calc(18px + var(--dsh-content-font-delta-secondary,0px))}",
  ".dsh-em-error{color:var(--dsw-alias-state-error-primary)}",
  ".dsh-em-footer{display:flex;align-items:center;justify-content:flex-end;gap:8px}",
  ".dsh-em-button{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;height:32px;padding:0 14px;border:none;border-radius:var(--dsw-radius-md);cursor:pointer;font:inherit;font-size:14px;line-height:22px;color:var(--dsw-alias-label-primary);background:transparent}",
  ".dsh-em-button:disabled{cursor:not-allowed;opacity:.4}",
  ".dsh-em-button:focus-visible{outline:none;box-shadow:0 0 0 2px var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary))}",
  ".dsh-em-cancel{border:.5px solid var(--dsw-alias-border-l3)}",
  ".dsh-em-cancel:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}",
  ".dsh-em-send{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}",
  ".dsh-em-send:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}",
  "@media (prefers-reduced-motion:reduce){.dsh-em-dialog{animation:none}}",
].join("\n")
