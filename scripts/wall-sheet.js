/**
 * Penumbra – Wall Murals: the Mural section of the Wall config sheet (0.12.0).
 *
 * One panel-kit section (kit/kit.js, prefix "pwm"), as Slow Doors' panel: its legend carries the on/off box (after
 * the word "Mural", 0.12.0; flag `enabled`) and collapses it; inside, four collapsible sub-heads, each remembered per client:
 * - Image: Image (empty = no mural), Thickness, Height from image, Turn to face each light, Sight (0.12.0: as the
 *   wall, or from the image; the card shows the eye line and what sight does along the wall);
 * - Colour (0.19.0, the colour grade): Brightness, Saturation, Contrast, Vivid, Tint, Glow;
 * - Alpha (0.19.0, the alpha grade): Invert (bars ↔ gaps), Lift, Gain: how dense each pixel is, for light and sight;
 * - Effects: Frost %, Ripple % (a hidden `blend` marks the look's version);
 * - Placement: the card (two columns: card | Fit, Tile, Scale, Offset, Rotation, Fill + Opacity);
 * - Motion: Sway, Speed, Gust, Spin, Drift, Direction (the card moves with them).
 * A status line under the legend says why there's no shadow when there isn't one.
 * The pop-out button opens the preview window (0.17.0, preview-window.js), which works through this sheet's card
 * controller (card-control.js): the sheet stays the one source of truth.
 * Where: on a door, straight after Slow Doors' section (else after core's Door Animation); elsewhere after core's
 * restrictions. Every change shows on the canvas at once (the live preview); closing without saving puts the
 * wall's own values back. Turning the mural on sets the wall's Light restriction to None (a mural casts its own
 * shadow, so the wall must let light by); off puts back what it was. Either stays the user's to change.
 */

import { MODULE_ID, LOOK_DEFAULTS, FITS, LOOK_VERSION, ALPHA_GAMMA, heightFromImageOn } from "./mural-geometry.js";
import { drawCard, pixelsFor, imageState } from "./card-preview.js";
import { swayOffset, phaseOf, swaying } from "./mural-motion.js";
import { createKit } from "../kit/kit.js";
import { controlFor, touchControl, dropControl } from "./card-control.js";
import { openPreview, previewTarget } from "./preview-window.js";

export const kit = createKit({ prefix: "pwm", storeKey: `${MODULE_ID}.panel.collapsed` });

const L = k => game.i18n.localize(`PENUMBRA_MURALS.Sheet.${k}`);

/**
 * A door's own pictures (0.15.7): "@door" is its Door Animation texture; "@bars" is Slow Doors' Bars Image for it
 * (doorPieces' `barsImage`, 1.47.23: a front view across the whole doorway, see-through parts as gaps), while Bars
 * from Image is on for it. Read live, never kept. "" when there's none.
 */
export function doorImageOf(doc, img) {
  if (img === "@door") return String(doc?.animation?.texture ?? "").trim();
  if (img !== "@bars") return img;
  try {
    const sd = game.modules?.get?.("slow-doors");
    if (!sd || sd.active === false || typeof sd.api?.doorPieces !== "function") return "";
    return String(sd.api.doorPieces(doc)?.barsImage ?? "").trim();
  } catch { return ""; }
}

/** The image a mural starts with (0.13.3): the Mural box ticked with the Image slot empty fills it with this. */
export const DEFAULT_IMAGE = `modules/${MODULE_ID}/assets/stained-glass.webp`;
const field = k => `flags.${MODULE_ID}.mural.${k}`;
const esc = v => String(v ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const val = v => (v === null || v === undefined ? "" : v);
/** The fields, in the order they're read back for the preview. */
const KEYS = ["enabled", "image", "sight", "blend", "thickness", "heightFromImage", "face", "brightness", "saturation", "contrast", "vivid", "tint", "glow", "alphaInvert", "alphaLift", "alphaGain", "alphaGamma", "frost", "ripple", "fit", "repeat", "scaleX", "scaleY", "offsetX", "offsetY", "rotation", "fillColor", "fillOpacity", "spin", "drift", "driftAngle"];
const TEXT = new Set(["image", "sight", "fit", "fillColor", "tint"]);
const BOOL = new Set(["enabled", "repeat", "heightFromImage", "face", "alphaInvert"]);

/**
 * A Placement row (0.10.1): the label (its hint behind a (?)) and the controls, in Placement's own two-column
 * grid beside the card, so labels sit close to their boxes.
 */
function prow(label, hint, control, cls = "") {
  return `<div class="pwm-prow ${cls}"><span class="pwm-label">${label}${hint ? kit.helpIcon(hint) : ""}</span><div class="pwm-pfields">${control}</div></div>`;
}

/** The card's box: as tall as a wall this high (scene units), whatever the wall's own top (0.10.2). */
const CARD_BOX_HEIGHT = 20;

/** Only what the kit doesn't have (kit 1.6 has the sub-heads, the legend's box and % rows): the card and Placement's two columns. */
const CSS = `
.pwm-section .pwm-row > .pwm-ctl { display: flex; align-items: center; gap: 0.4rem; min-width: 0; }
.pwm-section .pwm-row > .pwm-ctl > :is(file-picker, input[type="text"]) { flex: 1 1 auto; min-width: 0; }
.pwm-section .pwm-row > .pwm-ctl :is(input, button) { height: var(--pwm-ctl-h); }
.pwm-section .pwm-row > .pwm-ctl > button { flex: 0 0 auto; width: 28px; padding: 0; margin: 0; }
.pwm-section .pwm-status { margin: 0.1rem 0 0; }
.pwm-section .pwm-status.pwm-warn { color: var(--color-level-warning, #ee9b3a); opacity: 1; }
.pwm-section .pwm-place { display: grid; grid-template-columns: minmax(150px, 5fr) 7fr; gap: 10px; align-items: start; padding: 2px 0 4px; }
.pwm-section .pwm-card { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.pwm-section .pwm-card-canvas { display: block; max-width: 100%; align-self: center; image-rendering: pixelated; border-radius: 4px; cursor: grab; touch-action: none; }
.pwm-section .pwm-card-canvas:active { cursor: grabbing; }
.pwm-section .pwm-card-bar { display: flex; align-items: center; gap: 6px; }
.pwm-section .pwm-card-bar button { flex: 0 0 auto; width: 28px; height: 26px; padding: 0; line-height: 1; margin: 0; }
.pwm-section .pwm-card-bar button[aria-pressed="false"] { opacity: 0.45; }
.pwm-section .pwm-card-size { margin-left: auto; font-size: var(--font-size-12, 12px); opacity: 0.75; white-space: nowrap; font-variant-numeric: tabular-nums; }
.pwm-section .pwm-card-tip { margin: 0; font-size: var(--font-size-11, 11px); opacity: 0.55; line-height: 1.3; }
.pwm-section .pwm-height-warning { margin: 0; font-size: var(--font-size-11, 11px); line-height: 1.3; color: var(--color-level-warning, #ee9b3a); }
.pwm-section .pwm-pgrid { display: grid; grid-template-columns: max-content minmax(0, 1fr); column-gap: 10px; row-gap: var(--pwm-row-gap); align-items: center; min-width: 0; }
.pwm-section .pwm-prow { display: contents; }
.pwm-section .pwm-prow > .pwm-label { white-space: nowrap; line-height: var(--pwm-ctl-h); }
.pwm-section .pwm-pfields { display: flex; align-items: center; gap: 6px; min-width: 0; min-height: var(--pwm-ctl-h); }
.pwm-section .pwm-pfields > :is(select, color-picker, input[type="color"], .pwm-slide) { flex: 1 1 auto; min-width: 0; height: var(--pwm-ctl-h); }
.pwm-section .pwm-pfields input[type="number"]:not(.pwm-slide-num) { flex: 1 1 0; min-width: 0; width: 100%; text-align: center; height: var(--pwm-ctl-h); }
.pwm-section .pwm-pfields .pwm-slide > .pwm-unit { flex-basis: 0.9rem; width: 0.9rem; }
.pwm-section .pwm-axis { flex: 0 0 auto; opacity: 0.7; font-size: 0.9em; }
.pwm-section .pwm-link { flex: 0 0 auto; width: 26px; height: var(--pwm-ctl-h); padding: 0; margin: 0; line-height: 1; opacity: 0.45; }
.pwm-section .pwm-link[aria-pressed="true"] { opacity: 1; }
.pwm-section .pwm-prow.pwm-na > * { opacity: 0.45; }
@container (max-width: 380px) { .pwm-section .pwm-place { grid-template-columns: 1fr; } }
`;

function injectCSS() {
  kit.installStyles();
  if (document.getElementById("pwm-sheet-css")) return;
  const style = document.createElement("style");
  style.id = "pwm-sheet-css";
  style.textContent = CSS;
  document.head.append(style);
}

function imageControl(value) {
  if (globalThis.customElements?.get?.("file-picker")) return `<file-picker name="${field("image")}" type="image" value="${esc(value)}"></file-picker>`;
  return `<input type="text" name="${field("image")}" value="${esc(value)}"><button type="button" class="pwm-browse" data-tooltip="${esc(L("Browse"))}"><i class="fa-solid fa-file-import fa-fw"></i></button>`;
}

/** A kit slider (slider + number box; the box saves, blank = the default shown as its placeholder). */
const range = (name, value, min, max, step, dflt, unit = "") => kit.ui.range(name, val(value), min, max, step, unit, { placeholder: String(dflt) });
const lookRange = (key, f, min, max, step, dflt = LOOK_DEFAULTS[key] ?? 0, unit = "") => range(field(key), f[key], min, max, step, dflt, unit);
/**
 * A 0–1 flag shown as 0–100 % in steps of 5, as Slow Doors' glass rows (0.13.1). Kit 1.6: the kit's % row (the
 * named field holds 0–1 itself; the box and slider show it × 100).
 */
const pctRange = (key, f, dflt = LOOK_DEFAULTS[key] ?? 0) => kit.ui.range(field(key), val(f[key]), 0, 100, 5, "%", { scale: 100, placeholder: Math.round(dflt * 100) });

/** A colour (Fill's, Glass's Tint): Foundry's color-picker when there, else the browser's. */
function colourControl(value, key = "fillColor") {
  if (globalThis.customElements?.get?.("color-picker")) return `<color-picker name="${field(key)}" value="${esc(value)}"></color-picker>`;
  return `<input type="color" name="${field(key)}" value="${esc(value)}">`;
}

/** Two number boxes on one row (X, Y), blank = the default. */
function pair(kx, ky, f, step) {
  // step "any": the card's drag and scroll set values like 0.137 or 1.1025, which a 0.05 step would refuse when the
  // sheet is saved (the browser's "nearest valid values" error). The arrows still step by `step` (data-step).
  const box = k => `<label class="pwm-axis">${k.endsWith("X") ? "X" : "Y"}</label><input type="number" name="${field(k)}" value="${esc(val(f[k]))}" step="any" data-step="${step}" placeholder="${esc(LOOK_DEFAULTS[k])}">`;
  return `${box(kx)}${box(ky)}`;
}

/** Sway's fields (mural-motion.js), saved in the wall's motion flag. */
const SWAY = ["amount", "speed", "gust"];
const swayField = k => `flags.${MODULE_ID}.motion.sway.${k}`;

/** The section's current values (for the live preview), typed as the module reads them. */
function readValues(form) {
  const out = {};
  const sway = {};
  for (const k of SWAY) {
    const el = form.querySelector(`[name="${swayField(k)}"]`);
    if (el) sway[k] = el.value === "" || el.value === null || el.value === undefined ? null : Number(el.value);
  }
  if (Object.keys(sway).length) out.motion = { sway };
  for (const k of KEYS) {
    const el = form.querySelector(`[name="${field(k)}"]`);
    if (!el) continue;
    if (BOOL.has(k)) out[k] = !!el.checked;
    else if (TEXT.has(k)) out[k] = String(el.value ?? "");
    else out[k] = el.value === "" || el.value === null || el.value === undefined ? null : Number(el.value);
  }
  return out;
}

/** Whether a wall's mural is on: its flag; a mural saved before 0.11.0 (no flag) is on when it has an image. */
export function enabledOf(saved) {
  if (saved?.enabled === true || saved?.enabled === false) return saved.enabled;
  return typeof saved?.image === "string" && !!saved.image.trim();
}

/**
 * Where the section goes (0.11.0): on a door straight after Slow Doors' section, else after core's Door Animation;
 * elsewhere (and failing those) after core's restrictions; failing all, before the footer.
 */
function placeSection(form, section) {
  // 0.13.1 (the user): always at the bottom of the wall's own sections, under Wall Height, and below Slow Doors (also
  // when Door Type is None: Slow Doors' section is still there, hidden). Slow Doors orders Door Configuration, the
  // height section, Door Animation, then its own; ours goes after whichever of those (or core's restrictions) is
  // last, so Slow Doors' reordering never lands below it.
  const top = el => { while (el && el.parentElement && el.parentElement !== form && !el.parentElement.matches?.(".tab, .standard-form")) el = el.parentElement; return el; };
  const of = sel => { const el = form.querySelector(sel); return el ? top(el.closest("fieldset") ?? el.closest(".form-group") ?? el) : null; };
  const marks = [
    ["restrictions", of('[name="light"]')],
    ["wall-height", of('fieldset.sd-height') ?? of('input[name="flags.wall-height.top"], input[name="flags.wall-height.bottom"]')],
    ["door", of('select[name="door"]')],
    ["door-animation", of('[name="animation.type"], [name="animation.texture"]')],
    ["slow-doors", of("fieldset.sd-section:not(.pwm-section), fieldset.slow-doors-config-fieldset")]
  ].filter(([, el]) => el && el !== section && !el.contains(section) && !section.contains(el));
  let last = null;
  for (const m of marks) if (!last || (last[1].compareDocumentPosition(m[1]) & Node.DOCUMENT_POSITION_FOLLOWING)) last = m;
  if (last) { if (last[1].nextElementSibling !== section) last[1].after(section); return last[0]; }
  const footer = form.querySelector(":scope > footer, .form-footer");
  if (footer) { if (footer.previousElementSibling !== section) footer.before(section); } else form.append(section);
  return "footer";
}

/** Keep the section in place while Foundry and other modules redraw or move theirs (idempotent: it settles). */
function keepPlaced(form, section) {
  if (section._pwmObserver || !globalThis.MutationObserver) return;
  const obs = new MutationObserver(() => { if (!section.isConnected) return obs.disconnect(); placeSection(form, section); });
  obs.observe(form, { childList: true });
  section._pwmObserver = obs;
}

/** Add the Mural section to a Wall config sheet (once per render). `preview(id, values | null)`: the live preview. */
export function addWallSection(app, element, { preview, sizeOf, castersOf, sightOf } = {}) {
  try {
    const doc = app?.document;
    if (!doc || !game.user?.isGM) return;
    const root = element instanceof HTMLElement ? element : element?.[0] ?? app.element;
    if (!root || root.querySelector("fieldset.pwm-mural")) return;
    const form = root.tagName === "FORM" ? root : root.querySelector("form") ?? root;
    // 0.17.0: one controller per sheet, kept across its re-renders (the preview window works through it). A
    // re-render rebuilt the form's content, so the last render's listeners and hooks go first: on v14's sheets the
    // window element (and so `win` below) stays, and they would pile up, each edit handled once per render.
    const ctl = controlFor(app);
    try { app._pwmCleanup?.(); } catch { /* the last render's own */ }
    const ac = new AbortController(), sig = { signal: ac.signal };
    const saved = doc.flags?.[MODULE_ID]?.mural ?? {};
    // 0.19.0: the flags as saved (no reading of older looks).
    const f = saved;
    const isDoorWall = () => Number(form.querySelector('select[name="door"]')?.value ?? doc.door) > 0;
    const sw = doc.flags?.[MODULE_ID]?.motion?.sway ?? {};
    const units = esc(canvas?.scene?.grid?.units || "ft");
    const door = Number(doc.door) > 0;
    const on = enabledOf(saved);
    injectCSS();
    const row = kit.ui.row;
    const ctlBox = html => `<div class="pwm-ctl">${html}</div>`;
    const check = (k, extra = "") => `<input type="checkbox" name="${field(k)}" ${f[k] === true ? "checked" : ""} ${extra}>`;
    // Kit 1.6: sub-heads are the kit's (ui.sub; the same keys, so remembered state carries over).
    const sub = (key, title, rows, opts) => kit.ui.sub(key, title, rows, opts);
    const section = document.createElement("fieldset");
    section.className = "pwm-section pwm-mural";
    section.dataset.pwmKey = "pwm:main";
    // 0.21.0: Height From Image is a Fit now ("height"); a wall saved with the old box shows it, and saving clears the box.
    const fitNow = f.heightFromImage === true || f.heightFromImage === "true" ? (f.fit && f.fit !== "stretch" ? f.fit : "height") : (FITS.includes(f.fit) ? f.fit : "stretch");
    section.innerHTML = `
      ${kit.ui.legend(L("Legend"), { toggle: { name: field("enabled"), checked: on, hint: L("EnabledHint") } })}
      <p class="pwm-note pwm-status" hidden></p>
      <input type="hidden" name="${field("blend")}" value="${LOOK_VERSION}">
      ${sub("pwm:image", L("ImageLegend"), `
        ${door ? row(L("Bars3D"), L("Bars3DHint"), '<input type="checkbox" class="pwm-bars3d">', { cls: "pwm-bars3d-row" }) : ""}
        ${row(L("Image"), door ? `${L("ImageHint")} ${L("DoorImageHint")}` : L("ImageHint"), ctlBox(`${imageControl(val(f.image))}${door ? `<button type="button" class="pwm-door-image" data-tooltip="${esc(L("UseDoorImage"))}"><i class="fa-solid fa-door-closed"></i></button><button type="button" class="pwm-bars-image" data-tooltip="${esc(L("UseBarsImage"))}"><i class="fa-solid fa-bars-staggered"></i></button>` : ""}`))}
        ${row(L("Thickness"), L("ThicknessHint"), kit.ui.number(field("thickness"), val(f.thickness), { min: 0, step: 0.5, placeholder: "0", unit: units }))}
        <input type="hidden" name="${field("heightFromImage")}" value="false">
        ${row(L("Face"), L("FaceHint"), check("face", 'class="pwm-face"'), { cls: "pwm-face-row" })}
        ${row(L("Sight"), L("SightHint"), `<select name="${field("sight")}" class="pwm-sight">${["wall", "image"].map(k => `<option value="${k}" ${(f.sight ?? "wall") === k ? "selected" : ""}>${esc(L(`Sight_${k}`))}</option>`).join("")}</select>`, { cls: "pwm-sight-row" })}
      `)}
      ${sub("pwm:colour", L("ColourLegend"), `
        ${row(L("Brightness"), L("BrightnessHint"), lookRange("brightness", f, 0, 2, 0.05))}
        ${row(L("Saturation"), L("SaturationHint"), lookRange("saturation", f, 0, 2, 0.05))}
        ${row(L("Contrast"), L("ContrastHint"), lookRange("contrast", f, 0, 2, 0.05))}
        ${row(L("Vivid"), L("VividHint"), pctRange("vivid", f))}
        ${row(L("Tint"), L("TintHint"), colourControl(val(f.tint) || LOOK_DEFAULTS.tint, "tint"))}
        ${row(L("Glow"), L("GlowHint"), lookRange("glow", f, 0, 2, 0.05))}
      `, { hint: L("ColourSectionHint") })}
      ${sub("pwm:alpha", L("AlphaLegend"), `
        ${row(L("AlphaInvert"), L("AlphaInvertHint"), check("alphaInvert"))}
        ${row(L("AlphaLift"), L("AlphaLiftHint"), lookRange("alphaLift", f, 0, 1, 0.05))}
        ${row(L("AlphaGain"), L("AlphaGainHint"), lookRange("alphaGain", f, 0, 1, 0.05))}
        ${row(L("AlphaGamma"), L("AlphaGammaHint"), lookRange("alphaGamma", f, ALPHA_GAMMA[0], ALPHA_GAMMA[1], 0.05))}
      `, { hint: L("AlphaSectionHint") })}
      ${sub("pwm:effects", L("EffectsLegend"), `
        ${row(L("Frost"), L("FrostHint"), pctRange("frost", f))}
        ${row(L("Ripple"), L("RippleHint"), pctRange("ripple", f))}
      `)}
      ${sub("pwm:placement", L("PlacementLegend"), `<div class="pwm-place">
        <div class="pwm-card">
          <canvas class="pwm-card-canvas"></canvas>
          <div class="pwm-card-bar">
            <button type="button" class="pwm-popout" data-tooltip="${esc(L("PopOut"))}"><i class="fa-solid fa-up-right-from-square"></i></button>
            <button type="button" class="pwm-reset" data-tooltip="${esc(L("ResetPlacement"))}"><i class="fa-solid fa-arrow-rotate-left"></i></button>
            <button type="button" class="pwm-play" aria-pressed="true" data-tooltip="${esc(L("PlayCard"))}"><i class="fa-solid fa-film"></i></button>
            <span class="pwm-card-size"></span>
          </div>
          <p class="pwm-card-tip">${L("CardTip")}</p>
          <p class="pwm-height-warning" hidden></p>
        </div>
        <div class="pwm-pgrid">
          ${prow(L("Fit"), L("FitHint"), `<select name="${field("fit")}" class="pwm-fit">${FITS.map(k => `<option value="${k}" ${fitNow === k ? "selected" : ""}>${esc(L(`Fit_${k}`))}</option>`).join("")}</select>`)}
          ${prow(L("Repeat"), L("RepeatHint"), `<input type="checkbox" name="${field("repeat")}" ${f.repeat === true ? "checked" : ""}>`)}
          ${prow(L("Scale"), L("ScaleHint"), `${pair("scaleX", "scaleY", f, 0.05)}<button type="button" class="pwm-link" data-tooltip="${esc(L("LinkScale"))}" aria-pressed="${(f.scaleX ?? 1) === (f.scaleY ?? 1)}"><i class="fa-solid fa-link"></i></button>`)}
          ${prow(L("Offset"), L("OffsetHint"), pair("offsetX", "offsetY", f, 0.05))}
          ${prow(L("Rotation"), L("RotationHint"), lookRange("rotation", f, -180, 180, 1, 0, "°"))}
          ${prow(L("Fill"), L("FillHint"), colourControl(val(f.fillColor) || LOOK_DEFAULTS.fillColor), "pwm-fill")}
          ${prow(L("FillOpacity"), L("FillOpacityHint"), lookRange("fillOpacity", f, 0, 1, 0.05, door ? 1 : 0), "pwm-fill")}
        </div>
      </div>`, { grid: false })}
      ${sub("pwm:motion", L("MotionLegend"), `
        ${row(L("Sway"), L("SwayHint"), range(swayField("amount"), sw.amount, 0, 5, 0.1, 0, units))}
        ${row(L("SwaySpeed"), L("SwaySpeedHint"), range(swayField("speed"), sw.speed ?? (Number(sw.period) > 0 ? Math.round(100 / Number(sw.period)) / 100 : ""), 0.05, 2, 0.05, 0.25))}
        ${row(L("Gust"), L("GustHint"), range(swayField("gust"), sw.gust, 0, 1, 0.05, 0.5))}
        ${row(L("Spin"), L("SpinHint"), lookRange("spin", f, -90, 90, 0.5, 0, "°/s"))}
        ${row(L("Drift"), L("DriftHint"), lookRange("drift", f, 0, 2, 0.01), { cls: "pwm-drift" })}
        ${row(L("DriftAngle"), L("DriftAngleHint"), lookRange("driftAngle", f, 0, 360, 5, 0, "°"), { cls: "pwm-drift" })}
      `)}`;
    placeSection(form, section);
    // Slow Doors and Wall Height may add theirs after ours (hook order): look again once every module has had its
    // turn, and whenever the form's sections move.
    setTimeout(() => { if (section.isConnected) { placeSection(form, section); keepPlaced(form, section); kit.refit(app); } }, 0);
    // Kit 1.6: the legend and the sub-heads collapse, and the legend's box dims the body while it's off (pwm-off).
    kit.ui.finish(app, root, section);
    // Kit 1.6.4: right-click a row for Copy, Paste and Reset to default (Placement's rows too); the legend or a
    // sub-group title resets all of it. One clipboard with Slow Doors. Colours (Tint, Fill) reset to their defaults;
    // other fields that show their default as a placeholder reset to blank.
    kit.menu.basic(section, {
      enabled: () => game.user?.isGM, rows: ".pwm-prow",
      defaultOf: el => {
        const key = String(el?.name ?? el?.getAttribute?.("name") ?? "").split(".").pop();
        if (key === "tint" || key === "fillColor") return LOOK_DEFAULTS[key];
        const box = el?.matches?.("input, select") ? el : null;
        return el?.hasAttribute?.("placeholder") || box?.placeholder ? "" : undefined;
      }
    });

    // The fallback browse button (no <file-picker> element).
    // A door: one click puts "@door" in the Image field (the door's own image, whatever it's changed to later).
    // 0.15.7: and "@bars", Slow Doors' Bars Image for the door (set once there; both modules read the same picture).
    for (const [sel, token] of [[".pwm-door-image", "@door"], [".pwm-bars-image", "@bars"]]) form.querySelector(sel)?.addEventListener("click", ev => {
      ev.preventDefault();
      const input = form.querySelector(`[name="${field("image")}"]`);
      input.value = token;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    form.querySelector(".pwm-browse")?.addEventListener("click", ev => {
      ev.preventDefault();
      const input = form.querySelector(`[name="${field("image")}"]`);
      const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
      new FP({ type: "image", current: input.value, callback: p => { input.value = p; input.dispatchEvent(new Event("change", { bubbles: true })); } }).render(true);
    });

    // Turn to face each light: not on doors (a door's leaves stand where the door puts them), following the door type.
    const face = section.querySelector(".pwm-face");
    // 0.21.0: on a door, Fit's "Wall height from image" is off (a door is its wall); a door set to it reads as Stretch.
    const lockFitHeight = () => {
      const opt = section.querySelector('.pwm-fit option[value="height"]');
      if (!opt) return;
      opt.disabled = isDoorWall();
      if (opt.disabled && opt.selected) { const sel = opt.parentElement; sel.value = "stretch"; }
    };
    lockFitHeight();
    const lockFace = () => {
      lockFitHeight();
      if (!face) return;
      const locked = isDoorWall();
      face.disabled = locked;
      const r = face.closest(".pwm-row");
      r?.classList.toggle("pwm-na", locked);
      if (locked) r?.setAttribute("data-tooltip", L("FaceDoorLocked")); else r?.removeAttribute("data-tooltip");
    };
    // Sight from the image (0.12.0): regular walls; on doors (0.15.5) only Slow Doors' image bars: with Slow Doors
    // and Image @door, the eye shadow hides what the door's picture hides (its edges stay Slow Doors'). Otherwise the
    // row dims on a door, with a note saying why (still settable: it takes effect once those hold).
    const sightSel = section.querySelector(".pwm-sight");
    const lockSight = () => {
      if (!sightSel) return;
      const sd = game.modules?.get?.("slow-doors");
      const img = String(section.querySelector(`[name="${field("image")}"]`)?.value ?? "").trim();
      // 0.16.1: any picture of the mural's own (Slow Doors 1.47.28 reads no door pictures for bars any more).
      const off = isDoorWall() && !(sd && sd.active !== false && typeof sd.api?.doorPieces === "function" && !!img);
      sightSel.disabled = false;
      const r = sightSel.closest(".pwm-row");
      r?.classList.toggle("pwm-na", off);
      if (isDoorWall()) r?.setAttribute("data-tooltip", L(off ? "SightDoorOff" : "SightDoor")); else r?.removeAttribute("data-tooltip");
    };
    lockFace();
    lockSight();
    // 3D bars (0.15.19, Slow Doors' simpler setup; 0.16.1 for Slow Doors 1.47.28, which has no Bars Image any more):
    // on a door with Slow Doors running, one switch for what 3D bars need: the mural on, Sight from the image, and a
    // picture of its own (the Image field; empty, the door's own image, else the default). Off: the mural off. Ticked
    // while all three hold; not saved itself (the fields are).
    const bars3d = section.querySelector(".pwm-bars3d");
    const enabledBox = () => section.querySelector(`:scope > legend [name="${field("enabled")}"]`) ?? section.querySelector(".pwm-legend-toggle");
    const sdRuns = () => { const sd = game.modules?.get?.("slow-doors"); return !!sd && sd.active !== false && typeof sd.api?.doorPieces === "function"; };
    const barsImageNow = () => { try { return sdRuns() ? game.modules.get("slow-doors").api.doorPieces(doc)?.barsImage ?? null : null; } catch { return null; } };
    const pictureNow = () => { const img = String(section.querySelector(`[name="${field("image")}"]`)?.value ?? "").trim(); return img ? doorImageOf(doc, img) : ""; };
    const sync3d = () => {
      if (!bars3d) return;
      const r = bars3d.closest(".pwm-row");
      if (r) r.hidden = !(isDoorWall() && sdRuns());
      bars3d.checked = !!enabledBox()?.checked && !!pictureNow() && sightSel?.value === "image";
      // @bars only while an older Slow Doors still has a Bars Image for the door.
      const bb = section.querySelector(".pwm-bars-image");
      if (bb) bb.hidden = !barsImageNow();
    };
    bars3d?.addEventListener("change", () => {
      const fire = (el, ...types) => types.forEach(t => el?.dispatchEvent(new Event(t, { bubbles: true })));
      const en = enabledBox();
      if (bars3d.checked) {
        const input = section.querySelector(`[name="${field("image")}"]`);
        if (input && !pictureNow()) { input.value = String(doc?.animation?.texture ?? "").trim() ? "@door" : DEFAULT_IMAGE; fire(input, "input", "change"); }
        if (sightSel && sightSel.value !== "image") { sightSel.value = "image"; fire(sightSel, "change"); }
        if (en && !en.checked) { en.checked = true; fire(en, "change"); }
      } else if (en?.checked) { en.checked = false; fire(en, "change"); }
      sync3d();
    });
    sync3d();
    form.addEventListener("change", () => sync3d(), sig);
    form.addEventListener("input", () => sync3d(), sig);
    form.querySelector('select[name="door"]')?.addEventListener("change", () => { lockFace(); lockSight(); sync3d(); placeSection(form, section); kit.refit(app); }, sig);

    // On / off (0.11.0). On: the wall's Light restriction goes to None (the mural casts the shadow, so the wall must
    // let light by). Off: back to what it was before (Normal if it was saved on). The user can still set Light.
    const SENSE = CONST.EDGE_SENSE_TYPES ?? CONST.WALL_SENSE_TYPES ?? {};
    const NONE = SENSE.NONE ?? 0, NORMAL = SENSE.NORMAL ?? 20;
    const enable = section.querySelector(".pwm-legend-toggle");
    let lightBefore = null;
    const setLight = v => {
      const sel = form.querySelector('[name="light"]');
      if (!sel || String(sel.value) === String(v)) return;
      kit.setFieldValue(sel, String(v));
    };
    enable.addEventListener("change", () => {
      const sel = form.querySelector('[name="light"]');
      // 0.13.3 (the user): an empty Image slot gets the default stained glass, not "No image yet".
      const img = imageInput();
      if (enable.checked && img && !String(img.value ?? "").trim()) {
        img.value = DEFAULT_IMAGE;
        hadImage = true;
        img.dispatchEvent(new Event("change", { bubbles: true }));
      }
      if (!sel) return;
      if (enable.checked) {
        if (Number(sel.value) !== NONE) { lightBefore = sel.value; setLight(NONE); }
      } else if (Number(sel.value) === NONE) {
        setLight(lightBefore ?? NORMAL);
        lightBefore = null;
      }
    });

    // Picking an image for a wall that had none turns the mural on (the box can still turn it off again).
    const imageInput = () => section.querySelector(`[name="${field("image")}"]`);
    let hadImage = !!String(imageInput()?.value ?? "").trim();
    const imageEdited = () => {
      const has = !!String(imageInput()?.value ?? "").trim();
      if (has && !hadImage && !enable.checked) { enable.checked = true; enable.dispatchEvent(new Event("change", { bubbles: true })); }
      hadImage = has;
    };

    const status = section.querySelector(".pwm-status");
    const fillRows = [...section.querySelectorAll(".pwm-fill")], repeatBox = section.querySelector(`[name="${field("repeat")}"]`);
    const sync = () => {
      // Fill is the wall outside the image: none with Tile (the image covers the wall).
      const tiled = !!repeatBox?.checked;
      for (const r of fillRows) r.classList.toggle("pwm-na", tiled);
      section.querySelectorAll(".pwm-fill :is(input, color-picker)").forEach(el => { el.disabled = tiled; });
      // Drift only moves an image that tiles (as Penumbra's gobos).
      section.querySelectorAll(".pwm-drift").forEach(r => r.classList.toggle("pwm-na", !tiled));
    };

    /**
     * Why no shadow? (0.11.0): the first thing in the way, under the legend; when nothing is, how many lights cast
     * it. Lights pick a change up a frame or two later, so it looks again shortly after an edit.
     */
    const showStatus = () => {
      const v = readValues(form);
      const img = String(v.image ?? "").trim();
      const src = doorImageOf(doc, img);
      const light = form.querySelector('[name="light"]');
      const blocks = Number(light ? light.value : doc.light) !== NONE;
      const fo = v.fillOpacity ?? (isDoorWall() ? 1 : 0);
      const n = castersOf?.(doc.id);
      let msg = "", warn = true, icon = "fa-circle-info";
      if (!v.enabled) { msg = L("StatusOff"); warn = false; }
      else if (!img) msg = L("StatusNoImage");
      else if (img === "@door" && !src) msg = L("StatusNoDoorImage");
      else if (img === "@bars" && !src) msg = L("StatusNoBarsImage");
      else if (src && imageState(src) === "error") msg = L("StatusImageError");
      else if (blocks) msg = L("LightNote");
      else if ((v.alphaGain ?? 1) <= 0 && (v.alphaLift ?? 0) <= 0 && (v.repeat || fo <= 0)) msg = L("StatusClear");
      else if (n === 0) msg = L("StatusNoLight");
      else if (n > 0) { msg = game.i18n.format("PENUMBRA_MURALS.Sheet.StatusCasting", { n }); warn = false; icon = "fa-circle-check"; }
      if (warn && msg) icon = "fa-triangle-exclamation";
      const html = msg ? `<i class="fa-solid ${icon}"></i>${esc(msg)}` : "";
      if (status.innerHTML !== html) {
        const was = status.hidden;
        status.innerHTML = html; status.hidden = !msg;
        status.classList.toggle("pwm-warn", warn && !!msg && v.enabled);
        if (was !== status.hidden) kit.refit(app);
      }
    };
    let statusTimer = 0;
    const statusSoon = () => { clearTimeout(statusTimer); statusTimer = setTimeout(showStatus, 300); };

    // The card: the mural as it stands on its wall (in Placement, and a bigger one popped out).
    const card = section.querySelector(".pwm-card-canvas"), sizeLabel = section.querySelector(".pwm-card-size");
    let lastDraw = null;
    // The wall's heights as the sheet has them (0.10.1): Wall Height's top / bottom fields, found by name anywhere in
    // the window, used only once edited (a field that hasn't changed since the sheet opened may be a stand-in a
    // compact layout keeps; the saved heights are the truth until then). "" or a word: no top (endless).
    const heightFields = () => {
      const all = [...(app.element ?? root).querySelectorAll?.("[name]") ?? []].filter(el => /wall.?height/i.test(el.name));
      return { top: all.find(el => /top$/i.test(el.name)), bottom: all.find(el => /bottom$/i.test(el.name)) };
    };
    const opened = (() => { const h = heightFields(); return { top: h.top?.value, bottom: h.bottom?.value }; })();
    const editedHeights = () => {
      const h = heightFields(), out = {};
      for (const k of ["top", "bottom"]) {
        const el = h[k];
        if (!el || el.value === opened[k]) continue;
        const n = el.value === "" ? NaN : Number(el.value);
        out[k === "top" ? "wallTop" : "wallBottom"] = Number.isFinite(n) ? n : k === "top" ? Infinity : undefined;
      }
      return out;
    };
    // Moving (0.11.0): with Sway, Spin or Drift set, the card plays them (about 15 frames a second, only while it's
    // on screen). The film button pauses it; the shadows on the canvas move either way.
    const play = section.querySelector(".pwm-play");
    const phase = phaseOf(doc.id ?? "");
    let anim = 0, lastFrame = 0, moving = false;
    const motionNow = v => {
      const sway = v.motion?.sway ?? {};
      const spin = Number(v.spin) || 0, drift = Number(v.drift) || 0;
      return { sway, on: swaying(sway) || !!spin || (!!drift && !!v.repeat) || Number(v.ripple) > 0 };
    };
    const playing = () => play.getAttribute("aria-pressed") === "true";
    /**
     * What the card shows now (0.17.0: shared with the preview window, through the controller): drawCard's options
     * without the sheet's box and size, the wall's size, whether it moves. `now`: an animation frame's time.
     */
    const cardOpts = (now = null) => {
      const values = readValues(form);
      // The wall's heights as the sheet has them now (Wall Height's fields, before saving).
      const size = sizeOf?.(doc, { ...values, ...editedHeights(), door: isDoorWall() }) ?? { length: 0, height: 0, units: "" };
      // "@door": the door's own image (core's door animation texture), as the shadows use it.
      const img = String(values.image ?? "").trim();
      const pixels = pixelsFor(doorImageOf(doc, img), () => { drawCards(); showStatus(); });
      // Height from the image (0.8.0): the card as tall as the image is for the wall's length.
      if (heightFromImageOn(values) && pixels && !isDoorWall() && size.length > 0) size.height = size.length * pixels.h / pixels.w;
      const fillDefault = isDoorWall() && (values.fillOpacity === null || values.fillOpacity === undefined) ? { fillOpacity: 1 } : {};
      const look = { ...values, ...fillDefault };
      const m = motionNow(values);
      const t = m.on && playing() ? (now ?? performance.now()) / 1000 : null;
      const sway = t !== null && size.length > 0 ? swayOffset(m.sway, t * 1000, phase) / size.length : 0;
      const gridUnits = Number(canvas?.scene?.grid?.distance) || 5;
      // Sight from the image (0.12.0): the eye line and what sight does along the wall, under the card.
      const sight = values.sight === "image" && !isDoorWall() ? sightOf?.(doc, { ...values, ...editedHeights() }) ?? null : null;
      return { opts: { pixels, look, length: size.length, height: size.height, band: size.band, t, sway, gridUnits, sight }, size, moving: m.on, values };
    };
    const drawCards = (now = null) => {
      const { opts, size, moving: m } = cardOpts(now);
      moving = m;
      // No top (an endless wall or doorway): the world's Mural height stands in. Say so.
      const warn = section.querySelector(".pwm-height-warning");
      const msg = size.endless === "door" ? L("DoorEndless") : size.endless === "wall" ? game.i18n.format("PENUMBRA_MURALS.Sheet.WallEndless", { height: size.height }) : "";
      if (warn && warn.textContent !== msg) { warn.textContent = msg; warn.hidden = !msg; }
      // A fixed box (0.10.2): the card is the size a 20 ft wall of this length would be; the wall drawn in it to scale.
      lastDraw = { ...drawCard(card, { ...opts, box: { length: size.length, height: CARD_BOX_HEIGHT }, width: 260, maxHeight: 320, frame: 6 }), band: size.band };
      const r = v => Math.round(v * 10) / 10;
      const text = size.length > 0 ? `${r(size.length)} × ${r(size.height)} ${size.units ?? ""}`.trim() : "";
      if (sizeLabel.textContent !== text) sizeLabel.textContent = text;
      play.hidden = !moving;
      if (moving && !anim) anim = requestAnimationFrame(tick);
      // The preview window follows any change (not the card's own animation frames: it plays its own).
      if (now === null) ctl.notify("values");
    };
    const tick = now => {
      anim = 0;
      if (!section.isConnected || !moving || !playing()) return;
      // Only while someone can see it, and not while the preview window shows this wall (0.17.0: it plays it).
      const seen = card.offsetParent !== null && !section.classList.contains("pwm-collapsed") && previewTarget() !== ctl;
      if (seen && now - lastFrame >= 66) { lastFrame = now; drawCards(now); return; }
      anim = requestAnimationFrame(tick);
    };
    play.addEventListener("click", ev => {
      ev.preventDefault();
      play.setAttribute("aria-pressed", String(play.getAttribute("aria-pressed") !== "true"));
      drawCards();
    });
    // Reset Placement: Fit, Tile, Scale, Offset and Rotation back to the image as it is, on the whole wall.
    const resetPlacement = () => confirmReset().then(ok => { if (ok) setFields(form, { fit: "stretch", repeat: false, scaleX: "", scaleY: "", offsetX: "", offsetY: "", rotation: "" }); return ok; });
    section.querySelector(".pwm-reset")?.addEventListener("click", ev => { ev.preventDefault(); resetPlacement(); });
    // 0.17.0: the preview window (a Foundry window of its own), showing this wall.
    section.querySelector(".pwm-popout")?.addEventListener("click", ev => { ev.preventDefault(); touchControl(ctl); openPreview(ctl); });
    // The wall itself changed (its heights saved, Slow Doors' door fields, which save at once): the card again.
    let closed = false;
    // 0.21.0 (the user): with the Mural box off, nothing outside the section redraws the card or the window (Wall
    // Height's fields, the wall saving); ticking the box on is an edit in the section, so it draws then.
    const muralOn = () => section.querySelector(".pwm-legend-toggle")?.checked !== false;
    const wallHook = Hooks.on("updateWall", changed => { if (changed?.id === doc.id) requestAnimationFrame(() => { if (muralOn()) drawCards(); statusSoon(); }); });
    // 0.13.1: a light's mask redrawn (an image finished loading, a light reached it): the status line again. It used
    // to look only once, 300 ms after an edit, so a new image still loading left "No light casts it" standing.
    const maskHook = Hooks.on("penumbraWallMurals.maskChanged", () => { if (section.isConnected) statusSoon(); });
    // 0.21.0: the eye line follows the selected token (its eyes), so a token selected redraws the card.
    const eyeHook = Hooks.on("controlToken", (t, on) => { if (on && section.isConnected && muralOn()) requestAnimationFrame(() => drawCards()); });
    // The card window goes with the sheet.
    // This render's listeners, hooks and timers, gone on the next render or the close (0.17.0).
    const cleanup = () => {
      // 0.13.1: an edit's preview still waiting for its frame is dropped (it landed after the close had cleared the
      // preview, and stuck to the wall).
      closed = true;
      cancelAnimationFrame(frame); frame = 0;
      cancelAnimationFrame(anim); anim = 0; moving = false;
      clearTimeout(statusTimer);
      ac.abort();
      section._pwmObserver?.disconnect();
      Hooks.off("closeWallConfig", hookId);
      Hooks.off("updateWall", wallHook);
      Hooks.off("penumbraWallMurals.maskChanged", maskHook);
      Hooks.off("controlToken", eyeHook);
      if (app._pwmCleanup === cleanup) app._pwmCleanup = null;
    };
    app._pwmCleanup = cleanup;
    // The preview window follows the sheet used before this one.
    const hookId = Hooks.on("closeWallConfig", closing => {
      if (closing !== app) return;
      cleanup();
      dropControl(app);
    });

    // Live: every change to the mural's fields shows at once (at most once a frame), on the canvas and the card.
    let frame = 0;
    const onEdit = ev => {
      if (ev?.target?.name === field("image") || ev?.target?.closest?.("file-picker")) { imageEdited(); lockSight(); }
      ctl.edits++;
      sync();
      statusSoon();
      // Any field of the sheet (the wall's heights, its door type, its Light…): the card follows at once.
      if (!section.contains(ev?.target)) { if (muralOn()) requestAnimationFrame(() => drawCards()); return; }
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; if (closed) return; preview?.(doc.id, readValues(form)); drawCards(); });
    };
    const win = app.element && app.element !== form && app.element.contains?.(form) ? app.element : form;
    win.addEventListener("change", onEdit, sig);
    win.addEventListener("input", onEdit, sig);
    // The preview window follows the sheet used last (0.17.0).
    win.addEventListener("pointerdown", () => touchControl(ctl), { ...sig, capture: true });
    win.addEventListener("focusin", () => touchControl(ctl), sig);
    wireCard(form, card, () => lastDraw);
    const link = section.querySelector(".pwm-link");
    ctl.bind({
      section, form, values: () => readValues(form), opts: cardOpts, isDoor: isDoorWall,
      field: k => form.querySelector(`[name="${k.includes(".") ? k : field(k)}"]`),
      num: k => numOf(form, k),
      setFields: patch => setFields(form, patch),
      link: { get: () => link?.getAttribute("aria-pressed") === "true", set: v => link?.setAttribute("aria-pressed", String(v)) },
      play: { get: playing, set: v => { play.setAttribute("aria-pressed", String(v)); drawCards(); } },
      reset: resetPlacement
    });
    touchControl(ctl);
    sync();
    drawCards();
    showStatus();
    statusSoon();
    app.setPosition?.({ height: "auto" });
    // Kit 1.6: the sheet keeps its scroll position through re-renders (one keeper per window, shared with Slow Doors).
    kit.keepScroll(app, root);
  } catch (err) {
    console.error(`${MODULE_ID} | failed to add the Mural section to the wall sheet`, err);
  }
}

/** Reset's warning: Foundry's own confirm dialog (v14 DialogV2), else the browser's. */
async function confirmReset() {
  const D = globalThis.foundry?.applications?.api?.DialogV2;
  try {
    if (D?.confirm) return !!(await D.confirm({ window: { title: L("ResetTitle") }, content: `<p>${L("ResetWarning")}</p>`, rejectClose: false, modal: true }));
  } catch { /* fall through */ }
  return globalThis.confirm ? globalThis.confirm(L("ResetWarning")) : true;
}

/** Set these mural fields in the sheet and show them at once (as if typed). */
function setFields(form, values) {
  for (const [k, v] of Object.entries(values)) {
    const el = form.querySelector(`[name="${field(k)}"]`);
    if (!el) continue;
    if (el.type === "checkbox") el.checked = v === true;
    else el.value = v === null || v === undefined ? "" : String(v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

const numOf = (form, k) => { const v = form.querySelector(`[name="${field(k)}"]`)?.value; return v === "" || v === undefined ? LOOK_DEFAULTS[k] : Number(v) || 0; };
const round = v => Math.round(v * 1000) / 1000;

/**
 * The card as a handle (0.10.1): drag the image to move it (Offset), scroll to scale it (both ways, mirroring kept),
 * Shift + scroll to turn it (Rotation, 5° a notch). And Scale's link: X and Y kept equal while it's on.
 */
function wireCard(form, card, size) {
  let drag = null;
  card.addEventListener("pointerdown", ev => {
    const s = size();
    if (!s || ev.button !== 0) return;
    ev.preventDefault();
    card.setPointerCapture?.(ev.pointerId);
    drag = { x: ev.clientX, y: ev.clientY, ox: numOf(form, "offsetX"), oy: numOf(form, "offsetY"), s, k: card.width / (card.getBoundingClientRect().width || card.width) };
  });
  card.addEventListener("pointermove", ev => {
    if (!drag) return;
    const { s } = drag, w = s.inner?.w ?? s.w, h = (s.inner?.h ?? s.h) * (s.band ? s.band.to - s.band.from : 1);
    setFields(form, { offsetX: round(drag.ox + (ev.clientX - drag.x) * drag.k / w), offsetY: round(drag.oy + (ev.clientY - drag.y) * drag.k / h) });
  });
  const end = () => { drag = null; };
  card.addEventListener("pointerup", end);
  card.addEventListener("pointercancel", end);
  card.addEventListener("wheel", ev => {
    ev.preventDefault();
    const dir = ev.deltaY < 0 ? 1 : -1;
    if (ev.shiftKey) {
      let r = numOf(form, "rotation") + dir * 5;
      if (r > 180) r -= 360; if (r < -180) r += 360;
      setFields(form, { rotation: r });
    } else {
      const f = dir > 0 ? 1.05 : 1 / 1.05;
      setFields(form, { scaleX: round(numOf(form, "scaleX") * f), scaleY: round(numOf(form, "scaleY") * f) });
    }
  }, { passive: false });
  // Scale's link: on, a change to one keeps the other the same size (its own sign: mirroring kept).
  const link = form.querySelector(".pwm-link");
  link?.addEventListener("click", ev => { ev.preventDefault(); link.setAttribute("aria-pressed", String(link.getAttribute("aria-pressed") !== "true")); });
  for (const [a, b] of [["scaleX", "scaleY"], ["scaleY", "scaleX"]]) {
    form.querySelector(`[name="${field(a)}"]`)?.addEventListener("input", ev => {
      if (link?.getAttribute("aria-pressed") !== "true" || !ev.isTrusted) return;
      const v = Math.abs(numOf(form, a)), other = form.querySelector(`[name="${field(b)}"]`);
      if (!other) return;
      other.value = String(round(v * (numOf(form, b) < 0 ? -1 : 1)));
      other.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
}

export const _test = { readValues, KEYS, placeSection, DEFAULT_IMAGE };
export { L as localize, field as fieldName, esc, val };
