import { kit } from "./panel.js";

// The kit owns the class names that start with `wm-pv-`.
const CSS = `
.wm-row > .wm-ctl { display: flex; align-items: center; gap: 0.4rem; min-width: 0; }
.wm-row > .wm-ctl > file-picker { flex: 1 1 auto; min-width: 0; }
.wm-row > .wm-ctl :is(input, button) { height: var(--wm-ctl-h); }
.wm-row > .wm-ctl > button { flex: 0 0 auto; width: 28px; padding: 0; margin: 0; }
.wm-section .wm-status { margin: 0.1rem 0 0; }
.wm-section .wm-status.wm-warn { color: var(--color-level-warning, #ee9b3a); opacity: 1; }
.wm-section [hidden] { display: none !important; }
.wm-section.wm-no-anim, .wm-section.wm-no-anim * { transition: none !important; }
.wm-top-locked { opacity: 0.4; pointer-events: none; filter: grayscale(1); }
.wm-top-note { flex: 0 0 100%; margin: 0.15rem 0 0.35rem; font-size: var(--font-size-12, 12px); color: var(--color-level-warning, #ee9b3a); }
.wm-pv-panel .wm-row > :is(select, color-picker, input[type="color"]) { width: 100%; min-width: 0; height: var(--wm-ctl-h); }
.wm-panel-note { margin: 8px 0 0; font-size: var(--font-size-11, 11px); opacity: 0.6; line-height: 1.35; }
`;

export function installStyles() {
  kit.installStyles();
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.append(style);
}
