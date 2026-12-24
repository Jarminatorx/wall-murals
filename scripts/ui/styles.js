import { kit } from "./panel.js";

// The kit owns the class names that start with `pwm-pv-`.
const CSS = `
.pwm-row > .pwm-ctl { display: flex; align-items: center; gap: 0.4rem; min-width: 0; }
.pwm-row > .pwm-ctl > file-picker { flex: 1 1 auto; min-width: 0; }
.pwm-row > .pwm-ctl :is(input, button) { height: var(--pwm-ctl-h); }
.pwm-row > .pwm-ctl > button { flex: 0 0 auto; width: 28px; padding: 0; margin: 0; }
.pwm-section .pwm-status { margin: 0.1rem 0 0; }
.pwm-section .pwm-status.pwm-warn { color: var(--color-level-warning, #ee9b3a); opacity: 1; }
.pwm-section [hidden] { display: none !important; }
.pwm-section.pwm-no-anim, .pwm-section.pwm-no-anim * { transition: none !important; }
.pwm-top-locked { opacity: 0.4; pointer-events: none; filter: grayscale(1); }
.pwm-top-note { flex: 0 0 100%; margin: 0.15rem 0 0.35rem; font-size: var(--font-size-12, 12px); color: var(--color-level-warning, #ee9b3a); }
.pwm-pv-panel .pwm-row > :is(select, color-picker, input[type="color"]) { width: 100%; min-width: 0; height: var(--pwm-ctl-h); }
.pwm-panel-note { margin: 8px 0 0; font-size: var(--font-size-11, 11px); opacity: 0.6; line-height: 1.35; }
`;

export function installStyles() {
  kit.installStyles();
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.append(style);
}
