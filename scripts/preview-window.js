/**
 * Penumbra – Wall Murals: the preview window (0.17.0).
 *
 * A Foundry window (ApplicationV2, resizable; its place and size remembered per client) with a big card and the
 * controls you reach for while placing a picture: Image, Placement (Fit, Tile, Scale, Offset, Rotation, Fill) and
 * Colour. One window for every wall sheet: it follows the wall sheet used last (rendered, clicked or focused), unless
 * pinned. With no wall sheet open it says so and waits.
 *
 * It keeps no values. Its controls mirror the sheet's fields (the same names): a change here is set on the sheet's
 * field with the same event, as if typed there (card-control.js), and the sheet's changes come back here. So the
 * live preview, the status line, revert-on-close and saving stay the sheet's.
 *
 * The card: drawCard with the wall fitted to the window, in a frame round it. Its view (per client): lit from behind
 * or the image's colours, the eye line, the image past the wall (Outside), and Snap. It's a handle as the sheet's card:
 * drag moves Offset, scroll scales, Shift + scroll turns; arrows nudge Offset (0.5 scene units; Shift: a grid
 * square), + / − scale, [ / ] turn (1°; Shift: 15°). Snap (Alt: off for that move) lands the image's middle on the
 * wall's middle and its edges on the wall's ends, top and bottom (the doorway's, on a door), Scale on 1 as it passes,
 * and Shift + scroll turns 15° a notch (5° without Snap).
 *
 * Cost: drawn at most FULL_MAX px a side and CSS-scaled; DRAFT_MAX while dragging, scrolling, resizing or playing,
 * then once at full size 150 ms after. Nothing is drawn while the window is minimised.
 */

import { MODULE_ID, FITS, LOOK_DEFAULTS, ALPHA_GAMMA } from "./mural-geometry.js";
import { drawCard } from "./card-preview.js";
import { kit, localize as L, fieldName, esc, val } from "./wall-sheet.js";
import { activeControl, onActiveControl } from "./card-control.js";

/** Longest side the card is drawn at (px), at rest and while something moves. */
export const FULL_MAX = 640, DRAFT_MAX = 320;
const SETTLE_MS = 150;
const SNAP_PX = 6;
const VIEW_KEY = `${MODULE_ID}.preview.view`, POS_KEY = `${MODULE_ID}.preview.position`, COLLAPSE_KEY = `${MODULE_ID}.panel.collapsed`;
export const VIEW_DEFAULTS = Object.freeze({ mode: "lit", eye: true, outside: true, snap: true });

const store = {
  get(key, dflt) { try { const v = JSON.parse(localStorage.getItem(key) ?? "null"); return v && typeof v === "object" ? { ...dflt, ...v } : { ...dflt }; } catch { return { ...dflt }; } },
  set(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* not remembered */ } }
};

let instance = null;

/** The wall sheet the open window shows (null: closed, minimised or none). The sheet's card stops playing for it. */
export function previewTarget() { return instance?.rendered && !instance.minimized ? instance.ctl : null; }

/** The window, if it exists (tests). */
export function previewWindow() { return instance; }

/** Open the window on a wall sheet's controller (or bring it to the front, now showing that wall). */
export async function openPreview(ctl) {
  const Cls = previewClass();
  if (!Cls) { console.warn(`${MODULE_ID} | no ApplicationV2: the preview window needs Foundry v13 or later`); return null; }
  if (instance) {
    instance.retarget(ctl);
    if (instance.minimized) await instance.maximize?.();
    instance.bringToFront?.();
    if (!instance.rendered) await instance.render({ force: true });
    return instance;
  }
  const pos = store.get(POS_KEY, {});
  const position = {};
  for (const k of ["left", "top", "width", "height"]) if (Number.isFinite(pos[k])) position[k] = pos[k];
  instance = new Cls(Object.keys(position).length ? { position } : {});
  instance.retarget(ctl);
  await instance.render({ force: true });
  return instance;
}

// Follow the wall sheet used last.
onActiveControl(ctl => { if (instance && !instance.pinned) instance.retarget(ctl); });

const CSS = `
.pwm-preview-app .window-content { padding: 0; overflow: hidden; display: flex; flex-direction: column; }
.pwm-pv { flex: 1; min-height: 0; display: flex; flex-direction: column; container-type: inline-size; }
.pwm-pv-bar { display: flex; align-items: center; gap: 6px; padding: 6px 8px; flex-wrap: wrap; border-bottom: 1px solid var(--color-border, rgba(0,0,0,0.4)); }
.pwm-pv-bar button { flex: 0 0 auto; width: auto; height: 24px; line-height: 22px; margin: 0; padding: 0 7px; font-size: var(--font-size-12, 12px); display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.pwm-pv-bar button[aria-pressed="true"] { box-shadow: inset 0 0 0 1px var(--color-warm-2, #ee9b3a); color: var(--color-warm-2, #ee9b3a); }
.pwm-pv-bar button[aria-pressed="false"] { opacity: 0.7; }
.pwm-pv-seg { display: inline-flex; }
.pwm-pv-seg > button:first-child { border-top-right-radius: 0; border-bottom-right-radius: 0; }
.pwm-pv-seg > button:last-child { border-top-left-radius: 0; border-bottom-left-radius: 0; margin-left: -1px; }
.pwm-pv-sep { width: 1px; height: 18px; background: currentColor; opacity: 0.25; }
.pwm-pv-follow { margin-left: auto; font-size: var(--font-size-12, 12px); opacity: 0.8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 45%; }
.pwm-pv-body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 260px; gap: 10px; padding: 8px; }
.pwm-pv-cardcol { display: flex; flex-direction: column; gap: 4px; min-width: 0; min-height: 0; }
.pwm-pv-area { flex: 1; min-height: 120px; display: flex; align-items: center; justify-content: center; background: #000; border-radius: 4px; overflow: hidden; }
.pwm-pv-canvas { display: block; image-rendering: pixelated; cursor: grab; touch-action: none; }
.pwm-pv-stage { position: relative; line-height: 0; }
.pwm-pv-dims { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; font-family: var(--font-body, Signika, sans-serif); }
.pwm-pv-dims text { font-size: 14px; font-weight: 600; dominant-baseline: central; text-anchor: middle; }
.pwm-pv-snap { position: absolute; left: 6px; top: 6px; padding: 2px 7px; border-radius: 3px; background: rgba(0, 0, 0, 0.8); color: #fff; font-size: var(--font-size-12, 12px); line-height: 1.4; pointer-events: none; white-space: nowrap; }
.pwm-pv-canvas:active { cursor: grabbing; }
.pwm-pv-canvas:focus-visible { outline: 2px solid var(--color-warm-2, #ee9b3a); outline-offset: -2px; }
.pwm-pv-line { display: flex; gap: 10px; align-items: baseline; margin: 0; font-size: var(--font-size-11, 11px); }
.pwm-pv-tip { opacity: 0.6; flex: 1; min-width: 0; }
.pwm-pv-readout, .pwm-pv-size { opacity: 0.8; white-space: nowrap; font-variant-numeric: tabular-nums; }
.pwm-section.pwm-pv-panel { overflow: auto; min-height: 0; margin: 0; padding: 0 2px 0 0; border: 0; --pwm-label-w: 40%; }
.pwm-pv-panel .pwm-sub { margin-top: 6px; }
.pwm-pv-pair { display: flex; align-items: center; gap: 4px; min-width: 0; }
.pwm-pv-pair > input { flex: 1 1 0; min-width: 0; width: 100%; height: var(--pwm-ctl-h); text-align: center; }
.pwm-pv-pair > .pwm-axis { flex: 0 0 auto; opacity: 0.7; font-size: 0.9em; }
.pwm-pv-pair > button, .pwm-pv-img > button { flex: 0 0 26px; width: 26px; height: var(--pwm-ctl-h); padding: 0; margin: 0; line-height: 1; }
.pwm-pv-pair > .pwm-pv-link[aria-pressed="false"] { opacity: 0.45; }
.pwm-pv-img { display: flex; align-items: center; gap: 4px; min-width: 0; }
.pwm-pv-img > :is(file-picker, input) { flex: 1 1 auto; min-width: 0; }
.pwm-pv-panel .pwm-row > :is(select, color-picker, input[type="color"]) { width: 100%; min-width: 0; height: var(--pwm-ctl-h); }
.pwm-pv-note { margin: 8px 0 0; font-size: var(--font-size-11, 11px); opacity: 0.6; line-height: 1.35; }
.pwm-pv-empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; text-align: center; padding: 20px; }
.pwm-pv-empty p { margin: 0; max-width: 340px; }
.pwm-pv-empty .pwm-pv-tip { flex: 0 0 auto; }
@container (max-width: 560px) {
  .pwm-pv-body { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(160px, 1fr) auto; overflow: auto; }
  .pwm-section.pwm-pv-panel { overflow: visible; }
}
`;

function injectCSS() {
  kit.installStyles();
  if (document.getElementById("pwm-preview-css")) return;
  const style = document.createElement("style");
  style.id = "pwm-preview-css";
  style.textContent = CSS;
  document.head.append(style);
}

const F = k => fieldName(k);   // read at call time (wall-sheet.js imports this module too)
const round = v => Math.round(v * 1000) / 1000;
const r1 = v => Math.round(v * 10) / 10;
const fmt = v => String(round(v));
const icon = cls => `<i class="${cls}" aria-hidden="true"></i>`;

/** The window's content for a controller (or the empty state). */
function contentFor(app) {
  const ctl = app.ctl?.alive ? app.ctl : null;
  const root = document.createElement("div");
  root.className = "pwm-pv";
  if (!ctl) {
    root.innerHTML = `<div class="pwm-pv-empty">${icon("fa-regular fa-square fa-2x")}<p>${esc(L("PreviewNoWall"))}</p><p class="pwm-pv-tip">${esc(L("PreviewNoWallHint"))}</p></div>`;
    return root;
  }
  const v = app.view;
  const raw = k => ctl.field(k)?.value ?? "";
  const on = k => !!ctl.field(k)?.checked;
  const door = ctl.isDoor();
  const units = esc(canvas?.scene?.grid?.units || "ft");
  const btn = (cls, label, hint, pressed = null, ic = "") => `<button type="button" class="${cls}"${pressed === null ? "" : ` aria-pressed="${pressed}"`}${label ? "" : ` aria-label="${esc(hint)}"`} data-tooltip="${esc(hint)}">${ic ? icon(ic) : ""}${esc(label)}</button>`;
  const range = (k, min, max, step, dflt, unit = "") => kit.ui.range(F(k), val(raw(k)), min, max, step, unit, { placeholder: String(dflt) });
  const colour = (k, dflt) => globalThis.customElements?.get?.("color-picker")
    ? `<color-picker name="${F(k)}" value="${esc(raw(k) || dflt)}"></color-picker>`
    : `<input type="color" name="${F(k)}" value="${esc(raw(k) || dflt)}">`;
  const image = globalThis.customElements?.get?.("file-picker")
    ? `<file-picker name="${F("image")}" type="image" value="${esc(raw("image"))}"></file-picker>`
    : `<input type="text" name="${F("image")}" value="${esc(raw("image"))}">`;
  const pair = (kx, ky, extra = "") => `<div class="pwm-pv-pair">${[kx, ky].map(k => `<span class="pwm-axis">${k.endsWith("X") ? "X" : "Y"}</span><input type="number" name="${F(k)}" value="${esc(raw(k))}" step="any" placeholder="${esc(LOOK_DEFAULTS[k])}" aria-label="${esc(`${L(k.startsWith("scale") ? "Scale" : "Offset")} ${k.slice(-1)}`)}">`).join("")}${extra}</div>`;
  const row = (label, hint, control, cls = "") => kit.ui.row(label, hint, control, { cls });
  root.innerHTML = `
    <div class="pwm-pv-bar">
      ${btn("pwm-pv-reset", L("PreviewReset"), L("ResetPlacement"), null, "fa-solid fa-arrow-rotate-left")}
      ${btn("pwm-pv-play", L("PreviewPlay"), L("PlayCard"), ctl.playing, "fa-solid fa-film")}
      <span class="pwm-pv-sep"></span>
      <span class="pwm-pv-seg" role="group" aria-label="${esc(L("PreviewView"))}">
        ${btn("pwm-pv-mode", L("ViewLit"), L("ViewLitHint"), v.mode !== "image")}${btn("pwm-pv-mode", L("ViewImage"), L("ViewImageHint"), v.mode === "image")}
      </span>
      ${btn("pwm-pv-eye", L("EyeLine"), L("EyeLineHint"), v.eye, "fa-solid fa-eye")}
      ${btn("pwm-pv-outside", L("Outside"), L("OutsideHint"), v.outside, "fa-regular fa-square")}
      ${btn("pwm-pv-snap", L("Snap"), L("SnapHint"), v.snap, "fa-solid fa-magnet")}
      <span class="pwm-pv-follow">${esc(game.i18n.format(`PENUMBRA_MURALS.Sheet.${app.pinned ? "PreviewPinned" : "PreviewFollowing"}`, { wall: wallLabel(ctl) }))}</span>
      ${btn("pwm-pv-pin", "", L(app.pinned ? "PreviewUnpin" : "PreviewPin"), app.pinned, "fa-solid fa-thumbtack")}
    </div>
    <div class="pwm-pv-body">
      <div class="pwm-pv-cardcol">
        <div class="pwm-pv-area"><div class="pwm-pv-stage"><canvas class="pwm-pv-canvas" tabindex="0" role="img" aria-label="${esc(L("PreviewCardLabel"))}"></canvas><svg class="pwm-pv-dims" aria-hidden="true"></svg><div class="pwm-pv-snap" hidden></div></div></div>
        <p class="pwm-pv-line"><span class="pwm-pv-tip">${esc(L("PreviewTip"))}</span><span class="pwm-pv-readout"></span><span class="pwm-pv-size"></span></p>
      </div>
      <div class="pwm-section pwm-pv-panel">
        ${row(L("Image"), L("ImageHint"), `<div class="pwm-pv-img">${image}${door ? `<button type="button" class="pwm-pv-door" data-tooltip="${esc(L("UseDoorImage"))}">${icon("fa-solid fa-door-closed")}</button>` : ""}</div>`)}
        ${kit.ui.sub("pwm:pv:placement", L("PlacementLegend"), `
          ${row(L("Fit"), L("FitHint"), kit.ui.select(F("fit"), raw("fit") || "stretch", FITS.map(k => [k, esc(L(`Fit_${k}`))])))}
          ${row(L("Repeat"), L("RepeatHint"), `<input type="checkbox" name="${F("repeat")}" ${on("repeat") ? "checked" : ""}>`)}
          ${row(L("Scale"), L("ScaleHint"), pair("scaleX", "scaleY", `<button type="button" class="pwm-pv-link" aria-pressed="${ctl.linked}" data-tooltip="${esc(L("LinkScale"))}">${icon("fa-solid fa-link")}</button>`))}
          ${row(L("Offset"), L("OffsetHint"), pair("offsetX", "offsetY"))}
          ${row(L("Rotation"), L("RotationHint"), range("rotation", -180, 180, 1, 0, "°"))}
          ${row(L("Fill"), L("FillHint"), colour("fillColor", LOOK_DEFAULTS.fillColor), "pwm-pv-fill")}
          ${row(L("FillOpacity"), L("FillOpacityHint"), range("fillOpacity", 0, 1, 0.05, door ? 1 : 0), "pwm-pv-fill")}
        `)}
        ${kit.ui.sub("pwm:pv:colour", L("ColourLegend"), `
          ${row(L("Brightness"), L("BrightnessHint"), range("brightness", 0, 2, 0.05, LOOK_DEFAULTS.brightness))}
          ${row(L("Saturation"), L("SaturationHint"), range("saturation", 0, 2, 0.05, LOOK_DEFAULTS.saturation))}
          ${row(L("Contrast"), L("ContrastHint"), range("contrast", 0, 2, 0.05, LOOK_DEFAULTS.contrast))}
          ${row(L("Vivid"), L("VividHint"), range("vivid", 0, 1, 0.05, LOOK_DEFAULTS.vivid))}
          ${row(L("Tint"), L("TintHint"), colour("tint", LOOK_DEFAULTS.tint))}
          ${row(L("Glow"), L("GlowHint"), range("glow", 0, 2, 0.05, LOOK_DEFAULTS.glow))}
        `, { note: " " })}
        ${kit.ui.sub("pwm:pv:alpha", L("AlphaLegend"), `
          ${row(L("AlphaInvert"), L("AlphaInvertHint"), `<input type="checkbox" name="${F("alphaInvert")}" ${on("alphaInvert") ? "checked" : ""}>`)}
          ${row(L("AlphaLift"), L("AlphaLiftHint"), range("alphaLift", 0, 1, 0.05, LOOK_DEFAULTS.alphaLift))}
          ${row(L("AlphaGain"), L("AlphaGainHint"), range("alphaGain", 0, 1, 0.05, LOOK_DEFAULTS.alphaGain))}
          ${row(L("AlphaGamma"), L("AlphaGammaHint"), range("alphaGamma", ALPHA_GAMMA[0], ALPHA_GAMMA[1], 0.05, LOOK_DEFAULTS.alphaGamma))}
        `, { note: " " })}
        <p class="pwm-pv-note">${esc(L("PreviewNote"))}</p>
      </div>
    </div>`;
  return root;
}

/** How the title and the toolbar name a wall. */
function wallLabel(ctl) { return game.i18n.format("PENUMBRA_MURALS.Sheet.PreviewWall", { id: ctl?.doc?.id ?? "" }); }

let Cls = null;
/** The window's class, made once ApplicationV2 is there (Foundry's, at runtime). */
function previewClass() {
  if (Cls) return Cls;
  const AV2 = globalThis.foundry?.applications?.api?.ApplicationV2;
  if (!AV2) return null;
  Cls = class MuralPreview extends AV2 {
    static DEFAULT_OPTIONS = {
      id: "pwm-preview",
      classes: ["pwm-preview-app"],
      window: { title: "PENUMBRA_MURALS.Sheet.PreviewTitle", icon: "fa-solid fa-image", resizable: true },
      position: { width: 820, height: 520 }
    };

    constructor(options = {}) {
      super(options);
      this.ctl = null;
      this.pinned = false;
      this.view = store.get(VIEW_KEY, VIEW_DEFAULTS);
      this.guides = null; this.snapText = "";
      this.dragging = false; this.moving = false;
      this.lastDraw = null;
      this._frame = 0; this._draft = false; this._settle = 0; this._anim = 0; this._lastAnim = 0; this._posTimer = 0;
      this.draws = { full: 0, draft: 0 };
    }

    get title() {
      const t = game.i18n.localize("PENUMBRA_MURALS.Sheet.PreviewTitle");
      return this.ctl?.alive ? `${t}: ${wallLabel(this.ctl)}` : t;
    }

    /** Show another wall sheet (null: none). */
    retarget(ctl) {
      if (ctl === this.ctl) return;
      this._unsub?.();
      this.ctl = ctl ?? null;
      this._unsub = this.ctl?.subscribe(kind => this._onControl(kind)) ?? null;
      this.guides = null; this.dragging = false;
      if (this.rendered) this.render();
    }

    _onControl(kind) {
      if (kind === "values") { this._refresh(); this.request(); }
      else if (kind === "bind") { if (this.rendered) this.render(); }
      else if (kind === "close") {
        // The wall's sheet closed (pinned or not): on to the sheet used last, or none.
        this.pinned = false;
        this.retarget(activeControl());
      }
    }

    async _renderHTML() {
      injectCSS();
      // Colour starts folded (its values show in its title line), once per client; then as left.
      try {
        const all = JSON.parse(localStorage.getItem(COLLAPSE_KEY) ?? "{}") ?? {};
        if (!("pwm:pv:colour" in all)) kit.saveCollapsed("pwm:pv:colour", true);
      } catch { /* not remembered */ }
      return contentFor(this);
    }

    _replaceHTML(result, content) { content.replaceChildren(result); }

    async _onRender(context, options) {
      await super._onRender?.(context, options);
      this._wire();
    }

    _onPosition(position) {
      super._onPosition?.(position);
      clearTimeout(this._posTimer);
      this._posTimer = setTimeout(() => this._savePosition(), 300);
    }

    _savePosition() {
      const p = this.position ?? {};
      const out = {};
      for (const k of ["left", "top", "width", "height"]) if (Number.isFinite(p[k])) out[k] = p[k];
      if (Object.keys(out).length) store.set(POS_KEY, out);
    }

    _onClose(options) {
      super._onClose?.(options);
      this._savePosition();
      this._teardown();
      this._unsub?.(); this._unsub = null;
      if (instance === this) instance = null;
    }

    _teardown() {
      this._ac?.abort(); this._ac = null;
      this._resize?.disconnect(); this._resize = null;
      cancelAnimationFrame(this._frame); this._frame = 0;
      cancelAnimationFrame(this._anim); this._anim = 0;
      clearTimeout(this._settle); clearTimeout(this._posTimer);
    }

    /** After each render: the toolbar, the panel's mirror, the card's handle, resizing. */
    _wire() {
      this._teardown();
      const el = this.element;
      const root = el?.querySelector(".pwm-pv");
      if (!root || !this.ctl?.alive) return;
      const ac = this._ac = new AbortController(), sig = { signal: ac.signal };
      const ctl = this.ctl;
      const panel = root.querySelector(".pwm-pv-panel");
      // Kit wiring (sliders, collapsing sub-heads). Folding a sub-head mustn't resize a window the user sized.
      kit.ui.finish({ element: el, setPosition() {} }, root, panel);
      this.canvas = root.querySelector(".pwm-pv-canvas");
      this.area = root.querySelector(".pwm-pv-area");
      // Toolbar.
      const view = (k, v) => { this.view = { ...this.view, [k]: v }; store.set(VIEW_KEY, this.view); };
      const press = (b, v) => b.setAttribute("aria-pressed", String(!!v));
      root.querySelector(".pwm-pv-reset")?.addEventListener("click", ev => { ev.preventDefault(); ctl.reset(); }, sig);
      const play = root.querySelector(".pwm-pv-play");
      play?.addEventListener("click", ev => { ev.preventDefault(); ctl.playing = !ctl.playing; press(play, ctl.playing); this.request(); }, sig);
      const modes = [...root.querySelectorAll(".pwm-pv-mode")];
      modes.forEach((b, i) => b.addEventListener("click", ev => {
        ev.preventDefault();
        view("mode", i === 1 ? "image" : "lit");
        modes.forEach((m, j) => press(m, j === i));
        this.request();
      }, sig));
      for (const [cls, k] of [[".pwm-pv-eye", "eye"], [".pwm-pv-outside", "outside"], [".pwm-pv-snap", "snap"]]) {
        const b = root.querySelector(cls);
        b?.addEventListener("click", ev => { ev.preventDefault(); view(k, !this.view[k]); press(b, this.view[k]); this.request(); }, sig);
      }
      root.querySelector(".pwm-pv-pin")?.addEventListener("click", ev => {
        ev.preventDefault();
        this.pinned = !this.pinned;
        // Unpinned: on to the sheet used last.
        if (!this.pinned && activeControl() && activeControl() !== this.ctl) this.retarget(activeControl());
        else this.render();
      }, sig);
      // The panel mirrors the sheet: a change here goes into the sheet's field, with the same event.
      const onField = ev => {
        if (this._syncing) return;
        const t = ev.target?.closest?.("[name]");
        if (!t || !panel.contains(t) || !t.getAttribute("name").startsWith(`flags.${MODULE_ID}.`)) return;
        const name = t.getAttribute("name");
        ctl.setRaw(name, t.type === "checkbox" ? t.checked : t.value, ev.type);
        // Scale's link (the sheet's link listens only to typing in the sheet itself).
        const axis = name === F("scaleX") ? "scaleY" : name === F("scaleY") ? "scaleX" : null;
        if (axis && ctl.linked && t.value !== "") {
          const other = ctl.num(axis);
          ctl.setRaw(F(axis), fmt(Math.abs(Number(t.value)) * (other < 0 ? -1 : 1)), ev.type);
        }
      };
      panel.addEventListener("input", onField, sig);
      panel.addEventListener("change", onField, sig);
      root.querySelector(".pwm-pv-door")?.addEventListener("click", ev => { ev.preventDefault(); ctl.setRaw(F("image"), "@door", "input"); ctl.setRaw(F("image"), "@door", "change"); }, sig);
      const link = root.querySelector(".pwm-pv-link");
      link?.addEventListener("click", ev => { ev.preventDefault(); ctl.linked = !ctl.linked; press(link, ctl.linked); }, sig);
      this._wireCard(sig);
      // Resizing: a draft while it changes, then the full card.
      if (globalThis.ResizeObserver) {
        this._resize = new ResizeObserver(() => this.request({ draft: true }));
        this._resize.observe(this.area);
      }
      this._refresh();
      this.request();
    }

    /** The panel's fields from the sheet's (all but the one being typed in), and what's dimmed there. */
    _refresh() {
      const panel = this.element?.querySelector(".pwm-pv-panel");
      const ctl = this.ctl;
      if (!panel || !ctl?.alive) return;
      this._syncing = true;
      try {
        for (const el of panel.querySelectorAll("[name]")) {
          const src = ctl.field(el.getAttribute("name"));
          if (!src) continue;
          if (el !== document.activeElement && !el.contains(document.activeElement)) {
            if (el.type === "checkbox") el.checked = !!src.checked;
            else if (String(el.value ?? "") !== String(src.value ?? "")) el.value = src.value ?? "";
            const slider = el.closest(".pwm-slide")?.querySelector(".pwm-slider");
            if (slider && document.activeElement !== slider) slider.value = el.value !== "" ? el.value : (el.placeholder || slider.value);
          }
          el.disabled = !!src.disabled;
          const na = !!src.closest(".pwm-prow, .pwm-row")?.classList.contains("pwm-na");
          el.closest(".pwm-row")?.classList.toggle("pwm-na", na);
        }
        const link = panel.querySelector(".pwm-pv-link");
        link?.setAttribute("aria-pressed", String(ctl.linked));
        this.element.querySelector(".pwm-pv-play")?.setAttribute("aria-pressed", String(ctl.playing));
        // Colour's and Alpha's title lines: their values, so they can stay folded.
        const v = ctl.values();
        const note = this.element.querySelector('[data-pwm-key="pwm:pv:colour"] .pwm-sub-note');
        if (note) note.textContent = `${L("Brightness")} ${fmt(v.brightness ?? LOOK_DEFAULTS.brightness)} · ${L("Tint")} ${v.tint || LOOK_DEFAULTS.tint}`;
        const an = this.element.querySelector('[data-pwm-key="pwm:pv:alpha"] .pwm-sub-note');
        if (an) an.textContent = `${L("AlphaLift")} ${fmt(v.alphaLift ?? LOOK_DEFAULTS.alphaLift)} · ${L("AlphaGain")} ${fmt(v.alphaGain ?? LOOK_DEFAULTS.alphaGain)}${Number(v.alphaGamma ?? 1) !== 1 ? ` · ${L("AlphaGamma")} ${fmt(v.alphaGamma)}` : ""}${v.alphaInvert === true || v.alphaInvert === "true" ? ` · ${L("AlphaInvert")}` : ""}`;
      } finally { this._syncing = false; }
    }

    /** Draw on the next frame (a draft now and the full card SETTLE_MS later, when asked or while dragging). */
    request({ draft = false } = {}) {
      draft = draft || this.dragging;
      this._draft = this._frame ? this._draft && draft : draft;
      if (!this._frame) this._frame = requestAnimationFrame(() => { this._frame = 0; this.draw(null, this._draft); });
      clearTimeout(this._settle);
      if (draft) this._settle = setTimeout(() => this.request(), SETTLE_MS);
    }

    /** Draw the card: `now`, an animation frame's time; `draft`, at DRAFT_MAX. */
    draw(now = null, draft = false) {
      const ctl = this.ctl, cv = this.canvas, area = this.area;
      if (!ctl?.alive || !cv?.isConnected || this.minimized) return null;
      const aw = area.clientWidth, ah = area.clientHeight;
      if (aw < 24 || ah < 24) return null;
      const got = ctl.opts(now);
      if (!got) return null;
      const { opts, size, moving } = got;
      const cap = draft ? DRAFT_MAX : FULL_MAX;
      const s = Math.min(1, cap / Math.max(aw, ah));
      // 0.21.0: room round the wall for its length and height marks (_overlay).
      const margin = Math.max(40, Math.round(Math.min(aw, ah) * 0.08));
      const r = drawCard(cv, {
        ...opts, sight: this.view.eye ? opts.sight : null,
        width: Math.max(24, Math.floor(aw * s)), maxHeight: Math.max(24, Math.floor(ah * s)), frame: Math.round(margin * s),
        mode: this.view.mode, outside: this.view.outside, guides: this.guides, snapText: ""
      });
      cv.style.width = `${Math.round(r.w / s)}px`; cv.style.height = `${Math.round(r.h / s)}px`;
      this._overlay(r, s, size, this.view.eye ? opts.sight : null);
      this.lastDraw = { ...r, s, size };
      this.draws[draft ? "draft" : "full"]++;
      const sz = this.element?.querySelector(".pwm-pv-size");
      const text = size.length > 0 ? `${r1(size.length)} × ${r1(size.height)} ${size.units ?? ""}`.trim() : "";
      if (sz && sz.textContent !== text) sz.textContent = text;
      const ro = this.element?.querySelector(".pwm-pv-readout");
      if (ro) {
        const n = k => fmt(ctl.num(k));
        const t = `${L("Offset")} ${n("offsetX")}, ${n("offsetY")} · ${L("Scale")} ${n("scaleX")} × ${n("scaleY")} · ${L("Rotation")} ${n("rotation")}°`;
        if (ro.textContent !== t) ro.textContent = t;
      }
      // Moving (Sway, Spin, Drift, Ripple) and playing: drafts at about 15 frames a second.
      this.moving = moving;
      if (moving && ctl.playing && !this._anim) this._anim = requestAnimationFrame(t => this._tick(t));
      return r;
    }

    /**
     * The card's marks over it, in the window's own pixels so they stay crisp at any card size (0.21.0, the user: the
     * length "bigger and using a line that resembles a wall on the canvas", the height "a different treatment
     * (dotted)", the snap text "very lowres"): the wall's length as a wall (a thick line, a handle at each end) under
     * the card, its height as a dotted line beside it, the eye line's height, and the snap chip.
     */
    _overlay(r, s, size, sight) {
      const svg = this.element?.querySelector(".pwm-pv-dims"), chip = this.element?.querySelector(".pwm-pv-snap");
      if (chip) { const t = this.snapText || ""; if (chip.textContent !== t) chip.textContent = t; chip.hidden = !t; }
      if (!svg) return;
      const q = 1 / s, W = r.w * q, H = r.h * q;
      const x0 = r.inner.x * q, y0 = r.inner.y * q, w = r.inner.w * q, h = r.inner.h * q;
      const gap = Math.max(8, Math.min((H - y0 - h) * 0.5, 22)), side = Math.max(8, Math.min((W - x0 - w) * 0.5, 22));
      const units = size?.units ? ` ${esc(size.units)}` : "";
      const pill = (x, y, text, fg, { turn = false, bg = "rgba(0,0,0,0.85)" } = {}) => {
        const tw = 10 + 7.6 * String(text).replace(/&[a-z]+;/g, "x").length;
        const body = `<rect x="${x - tw / 2}" y="${y - 10}" width="${tw}" height="20" rx="4" fill="${bg}"/><text x="${x}" y="${y}" fill="${fg}">${text}</text>`;
        return turn ? `<g transform="rotate(-90 ${x} ${y})">${body}</g>` : body;
      };
      let out = "";
      if (size?.length > 0 && w > 4) {
        // The length: like a Foundry wall, a light line with a dark edge and a round handle at each end.
        const y = Math.min(H - 6, y0 + h + gap), xa = x0, xb = x0 + w;
        out += `<line x1="${xa}" y1="${y}" x2="${xb}" y2="${y}" stroke="#111" stroke-width="9" stroke-linecap="round"/>`;
        out += `<line x1="${xa}" y1="${y}" x2="${xb}" y2="${y}" stroke="#f2eccc" stroke-width="5" stroke-linecap="round"/>`;
        for (const x of [xa, xb]) out += `<circle cx="${x}" cy="${y}" r="7.5" fill="#f2eccc" stroke="#111" stroke-width="2.5"/>`;
        out += pill((xa + xb) / 2, y, `${r1(size.length)}${units}`, "#f2eccc");
      }
      if (size?.height > 0 && h > 4) {
        // The height: dotted, with ticks at the top and bottom, so it doesn't read as another wall.
        const x = Math.min(W - 6, x0 + w + side), ya = y0, yb = y0 + h;
        out += `<line x1="${x}" y1="${ya}" x2="${x}" y2="${yb}" stroke="#d8d8d8" stroke-width="1.5" stroke-dasharray="2 4" stroke-linecap="round"/>`;
        for (const y of [ya, yb]) out += `<line x1="${x - 5}" y1="${y}" x2="${x + 5}" y2="${y}" stroke="#d8d8d8" stroke-width="1.5"/>`;
        out += pill(x, (ya + yb) / 2, `${r1(size.height)}${units}`, "#e6e6e6", { turn: true });
      }
      if (sight && Number.isFinite(sight.eye) && Number.isFinite(r.eyeY)) {
        // The eye line's height (whose eyes: the selected token, else the one selected last).
        const who = sight.who ? ` · ${esc(sight.who)}` : "";
        const text = `${esc(L("EyeLine"))} ${r1(sight.eye)}${units}${who}`;
        const tw = 8 + 7.2 * text.length, x = Math.max(tw / 2 + 2, x0 + tw / 2 + 4), y = Math.max(11, r.eyeY * q - 13);
        out += pill(x, y, text, "#3ddc84");
      }
      svg.setAttribute("width", String(Math.round(W))); svg.setAttribute("height", String(Math.round(H)));
      svg.setAttribute("viewBox", `0 0 ${Math.round(W)} ${Math.round(H)}`);
      if (svg.innerHTML !== out) svg.innerHTML = out;
    }

    _tick(now) {
      this._anim = 0;
      if (!this.rendered || !this.ctl?.alive || !this.moving || !this.ctl.playing) return;
      if (!this.minimized && now - this._lastAnim >= 66 && !this.dragging) { this._lastAnim = now; this.draw(now, true); return; }
      this._anim = requestAnimationFrame(t => this._tick(t));
    }

    /** The card as a handle: drag, scroll, Shift + scroll, keys; snapping. */
    _wireCard(sig) {
      const cv = this.canvas, ctl = this.ctl;
      let drag = null;
      const geom = () => {
        const d = this.lastDraw;
        if (!d) return null;
        const k = cv.width / (cv.getBoundingClientRect().width || cv.width);
        const bh = Math.max(1e-6, d.b1 - d.b0);
        return { d, k, w: d.inner.w, h: d.inner.h * bh, bh };
      };
      const snapOn = ev => this.view.snap && !ev.altKey;
      cv.addEventListener("pointerdown", ev => {
        if (ev.button !== 0) return;
        const g = geom();
        if (!g) return;
        ev.preventDefault();
        cv.focus?.({ preventScroll: true });
        try { cv.setPointerCapture?.(ev.pointerId); } catch { /* no active pointer (a synthetic event) */ }
        drag = { x: ev.clientX, y: ev.clientY, ox: ctl.num("offsetX"), oy: ctl.num("offsetY"), g };
        this.dragging = true;
      }, sig);
      cv.addEventListener("pointermove", ev => {
        if (!drag) return;
        const { g } = drag;
        let ox = drag.ox + (ev.clientX - drag.x) * g.k / g.w, oy = drag.oy + (ev.clientY - drag.y) * g.k / g.h;
        this.guides = null; this.snapText = "";
        if (snapOn(ev)) {
          const L0 = g.d.look, rotated = Math.abs(Number(L0.rotation) || 0) > 1e-6 || L0.repeat;
          const sx = snapAxis(ox, Math.abs(L0.scaleX) / 2, rotated, SNAP_PX * g.k / g.w, ["SnapMiddle", "SnapStart", "SnapEnd"]);
          const sy = snapAxis(oy, Math.abs(L0.scaleY) / 2, rotated, SNAP_PX * g.k / g.h, ["SnapMiddle", "SnapTop", "SnapBottom"]);
          const guides = [], said = [];
          if (sx) { ox = sx.to; guides.push({ axis: "x", at: sx.at }); said.push(L(sx.label)); }
          if (sy) { oy = sy.to; guides.push({ axis: "y", at: g.d.b0 + sy.at * g.bh }); said.push(L(sy.label)); }
          if (guides.length) { this.guides = guides; this.snapText = `${L("Snapped")}: ${said.join(" · ")}`; }
        }
        ctl.set({ offsetX: round(ox), offsetY: round(oy) });
      }, sig);
      const end = () => {
        if (!drag) return;
        drag = null; this.dragging = false; this.guides = null; this.snapText = "";
        this.request();
      };
      cv.addEventListener("pointerup", end, sig);
      cv.addEventListener("pointercancel", end, sig);
      cv.addEventListener("wheel", ev => {
        ev.preventDefault();
        const delta = ev.deltaY || ev.deltaX;
        if (!delta) return;
        const dir = delta < 0 ? 1 : -1;
        if (ev.shiftKey) ctl.set({ rotation: turn(ctl.num("rotation"), dir * (ev.altKey ? 1 : this.view.snap ? 15 : 5), this.view.snap && !ev.altKey) });
        else ctl.set(scaled(ctl, dir > 0 ? 1.05 : 1 / 1.05, snapOn(ev)));
        this.request({ draft: true });
      }, { ...sig, passive: false });
      cv.addEventListener("keydown", ev => {
        const size = this.lastDraw?.size;
        const d = this.lastDraw;
        if (!size || !d) return;
        const bh = Math.max(1e-6, d.b1 - d.b0);
        const grid = Number(canvas?.scene?.grid?.distance) || 5;
        const step = ev.shiftKey ? grid : 0.5;
        const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
        let patch = null;
        if (move && size.length > 0 && size.height > 0) {
          patch = {};
          if (move[0]) patch.offsetX = round(ctl.num("offsetX") + move[0] * step / size.length);
          if (move[1]) patch.offsetY = round(ctl.num("offsetY") + move[1] * step / (size.height * bh));
        } else if (ev.key === "+" || ev.key === "=") patch = scaled(ctl, 1.05, false);
        else if (ev.key === "-" || ev.key === "_") patch = scaled(ctl, 1 / 1.05, false);
        else if (ev.key === "[" || ev.key === "]" || ev.key === "{" || ev.key === "}") {
          const dir = ev.key === "]" || ev.key === "}" ? 1 : -1;
          patch = { rotation: turn(ctl.num("rotation"), dir * (ev.shiftKey ? 15 : 1), ev.shiftKey) };
        }
        if (!patch) return;
        ev.preventDefault(); ev.stopPropagation();
        ctl.set(patch);
        this.request({ draft: true });
      }, sig);
    }
  };
  return Cls;
}

/**
 * Snapping one axis of Offset (0.17.0): the image's middle onto the wall's middle (Offset 0), and, when it isn't
 * turned or tiled, its near edge onto the wall's start (top) and its far edge onto the wall's end (bottom). `half`:
 * half the image's size as a share of the wall. `thr`: how near counts. → { to (the Offset), at (the wall's share
 * where it lines up), label } or null.
 */
export function snapAxis(v, half, rotated, thr, labels) {
  const c = [{ to: 0, at: 0.5, label: labels[0] }];
  if (!rotated) c.push({ to: half - 0.5, at: 0, label: labels[1] }, { to: 0.5 - half, at: 1, label: labels[2] });
  let best = null;
  for (const t of c) { const dd = Math.abs(v - t.to); if (dd <= thr && (!best || dd < best.dd)) best = { ...t, dd }; }
  return best ? { to: round(best.to), at: best.at, label: best.label } : null;
}

/** Rotation turned by `by` degrees, kept within ±180; snapped to multiples of `by` when asked. */
export function turn(r, by, snap) {
  let n = snap ? Math.round((r + by) / Math.abs(by)) * Math.abs(by) : r + by;
  if (n > 180) n -= 360;
  if (n < -180) n += 360;
  return round(n);
}

/** Scale × f on both axes, mirroring kept; with snap, landing on ±1 when it passes it. */
function scaled(ctl, f, snap) {
  const out = {};
  for (const k of ["scaleX", "scaleY"]) {
    const s = ctl.num(k);
    let n = s * f;
    if (snap && (Math.abs(s) - 1) * (Math.abs(n) - 1) < 0) n = Math.sign(s || 1);
    out[k] = round(n);
  }
  return out;
}

/** For tests. */
export const _test = { snapAxis, turn, scaled, VIEW_KEY, POS_KEY };
