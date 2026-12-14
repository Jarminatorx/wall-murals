/**
 * Penumbra – Wall Murals: the Mural section of the Wall config sheet (0.12.0).
 *
 * One panel-kit section (kit/kit.js, prefix "pwm"), as Slow Doors' panel: its legend carries the on/off box (after
 * the word "Mural", 0.12.0; flag `enabled`) and collapses it; inside, four collapsible sub-heads, each remembered per client:
 * - Image: Image (empty = no mural), Thickness (0.24.0: a curved slider, 0–100), Turn to face each light, Sight
 *   (0.12.0: as the wall, or from the image; the card shows the eye line and what sight does along the wall), Glass
 *   (0.24.0: None / Bars are glass / Gaps are glass), Frost (0.24.0: moved up from Effects);
 * - Colour (0.19.0, the colour grade): Brightness, Saturation, Contrast, Vivid, Tint, Glow;
 * - Alpha (0.19.0, the alpha grade): Invert (bars ↔ gaps), Lift, Gain, Gamma: how dense each pixel is, for light and sight;
 * - Placement: the card and, beside it, the panel kit's Placement rows (0.23.0, kit 1.9.0: kit.rows.placement, the same
 *   as Penumbra's gobos): Fit, Tile, Scale (linked), Offset, Rotation, Fill + Opacity;
 * - Motion (0.24.0, as Penumbra's Gobo): the kit's Spin, Drift, Pulse, Swirl and Ripple rows (each with its settings
 *   under it, dimmed while it's 0), then Sway, Speed, Gust (the card moves with them).
 * A hidden `blend` marks the look's version.
 * A status line under the legend says why there's no shadow when there isn't one.
 * The pop-out button opens the preview window (0.17.0, preview-window.js), which works through this sheet's card
 * controller (the kit's, kit.preview): the sheet stays the one source of truth.
 * Where: on a door, straight after Slow Doors' section (else after core's Door Animation); elsewhere after core's
 * restrictions. Every change shows on the canvas at once (the live preview); closing without saving puts the
 * wall's own values back. Turning the mural on sets the wall's Light restriction to None (a mural casts its own
 * shadow, so the wall must let light by); off puts back what it was. Either stays the user's to change.
 */

import { MODULE_ID, LOOK_DEFAULTS, FITS, LOOK_VERSION, ALPHA_GAMMA, OLD_RIPPLE_WAVES, heightFromImageOn, GLASS_PARTS, glassPartsOf, THICKNESS_MID, COLOUR_GAIN_MAX, COLOUR_GAMMA, SATURATION_MAX } from "./mural-geometry.js";
import * as fx from "../kit/fx.js";
import { pixelsFor, imageState } from "./card-preview.js";
import { swayOffset, phaseOf, swaying } from "./mural-motion.js";
import { kit } from "./panel-kit.js";
import { pv, PREVIEW_CSS } from "./preview-window.js";
import { cardEye } from "./mural-sight.js";
import { PATTERNS, PATTERN_DEFAULTS, patternOf } from "./pattern.js";

export { kit };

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
const KEYS = ["enabled", "image", "sight", "blend", "thickness", "heightFromImage", "face", "sightDensity", "sightTint", "colourGain", "colourGamma", "colourLift", "saturation", "tint", "colourInvert", "glow", "alphaInvert", "alphaLift", "alphaGain", "alphaGamma", "glassParts", "frost", "fit", "tile", "scaleX", "scaleY", "offsetX", "offsetY", "rotation", "fillColor", "fillOpacity", "source", "pattern", "patternSize", "patternGap", "patternGapY", "patternRandom", "patternSeed", ...fx.FX_KEYS.filter(k => k !== "tile")];
const TEXT = new Set(["image", "sight", "glassParts", "fit", "fillColor", "tint", "tile", "pulseShape", "pattern", "source"]);
const BOOL = new Set(["enabled", "heightFromImage", "face", "alphaInvert", "colourInvert"]);

/**
 * Placement's texts (0.23.0, kit 1.9.0's rows.placement): its keys onto the sheet's own lang keys, so the labels and
 * hints read as before.
 */
const PLACE_KEYS = { fit: "Fit", tile: "Fx_tile", scale: "Scale", offset: "Offset", rotation: "Rotation", fill: "Fill", opacity: "FillOpacity", linkScale: "LinkScale" };
export function placeText(k) {
  const m = /^(fit|tile)_(.+)$/.exec(k);
  if (m) return L(`${m[1] === "fit" ? "Fit" : "Fx_tile"}_${m[2]}`);
  const hint = k.endsWith("Hint"), base = hint ? k.slice(0, -4) : k;
  return PLACE_KEYS[base] ? L(`${PLACE_KEYS[base]}${hint ? "Hint" : ""}`) : "";
}

/** Only what the kit doesn't have (kit 1.6 has the sub-heads, the legend's box and the rows; 1.9.0 Placement's rows). */
const CSS = `
.pwm-section .pwm-row > .pwm-ctl { display: flex; align-items: center; gap: 0.4rem; min-width: 0; }
.pwm-section .pwm-row > .pwm-ctl > :is(file-picker, input[type="text"]) { flex: 1 1 auto; min-width: 0; }
.pwm-section .pwm-row > .pwm-ctl :is(input, button) { height: var(--pwm-ctl-h); }
.pwm-section .pwm-row > .pwm-ctl > button { flex: 0 0 auto; width: 28px; padding: 0; margin: 0; }
.pwm-section .pwm-status { margin: 0.1rem 0 0; }
.pwm-section .pwm-status.pwm-warn { color: var(--color-level-warning, #ee9b3a); opacity: 1; }
.pwm-top-locked { opacity: 0.4; pointer-events: none; filter: grayscale(1); }
.pwm-section [hidden] { display: none !important; }
.pwm-section.pwm-no-anim, .pwm-section.pwm-no-anim * { transition: none !important; }
.pwm-locked-by-pattern { opacity: 0.4; pointer-events: none; }
.pwm-top-note { flex: 0 0 100%; margin: 0.15rem 0 0.35rem; font-size: var(--font-size-12, 12px); color: var(--color-level-warning, #ee9b3a); }
`;

function injectCSS() {
  kit.installStyles();
  if (document.getElementById("pwm-sheet-css")) return;
  const style = document.createElement("style");
  style.id = "pwm-sheet-css";
  style.textContent = CSS + PREVIEW_CSS;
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
 * 0.39.0 (the user: Colour as Alpha's controls, acting as Nuke's): Gain, Gamma, Lift, Saturation, Tint, Invert. Shared
 * by the sheet and the window. `f`: the values; `name(k)`: a field's name; `box(k)`: a checkbox; `tint(v)`: Tint's
 * colour control. Gain shows an older mural's Brightness until set.
 */
export function colourRows(f, name, box, tint) {
  const w = (k, v, min, max, step, mid, dflt) => kit.ui.range(name(k), val(v), min, max, step, "", { curve: { mid }, placeholder: String(dflt) });
  return `
    ${kit.ui.row(L("ColourGain"), L("ColourGainHint"), w("colourGain", f.colourGain ?? f.brightness, 0, COLOUR_GAIN_MAX, 0.01, 1, 1))}
    ${kit.ui.row(L("ColourGamma"), L("ColourGammaHint"), w("colourGamma", f.colourGamma, COLOUR_GAMMA[0], COLOUR_GAMMA[1], 0.01, 1, 1))}
    ${kit.ui.row(L("ColourLift"), L("ColourLiftHint"), kit.ui.range(name("colourLift"), val(f.colourLift), -1, 1, 0.01, "", { placeholder: "0" }))}
    ${kit.ui.row(L("Saturation"), L("SaturationHint"), w("saturation", f.saturation, 0, SATURATION_MAX, 0.01, 1, 1))}
    ${kit.ui.row(L("Tint"), L("TintHint"), tint(val(f.tint) || LOOK_DEFAULTS.tint))}
    ${kit.ui.row(L("ColourInvert"), L("ColourInvertHint"), box("colourInvert"))}`;
}

/** A colour (Fill's, Glass's Tint): Foundry's color-picker when there, else the browser's. */
function colourControl(value, key = "fillColor") {
  if (globalThis.customElements?.get?.("color-picker")) return `<color-picker name="${field(key)}" value="${esc(value)}"></color-picker>`;
  return `<input type="color" name="${field(key)}" value="${esc(value)}">`;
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
export function addWallSection(app, element, { preview, sizeOf, castersOf, sightOf, imageTopOf, doorOpenClear, doorMoving, srcOf } = {}) {
  try {
    const doc = app?.document;
    if (!doc || !game.user?.isGM) return;
    const root = element instanceof HTMLElement ? element : element?.[0] ?? app.element;
    if (!root || root.querySelector("fieldset.pwm-mural")) return;
    const form = root.tagName === "FORM" ? root : root.querySelector("form") ?? root;
    // 0.17.0: one controller per sheet, kept across its re-renders (the preview window works through it). A
    // re-render rebuilt the form's content, so the last render's listeners and hooks go first: on v14's sheets the
    // window element (and so `win` below) stays, and they would pile up, each edit handled once per render.
    const ctl = pv.control(app);
    try { app._pwmCleanup?.(); } catch { /* the last render's own */ }
    const ac = new AbortController(), sig = { signal: ac.signal };
    const saved = doc.flags?.[MODULE_ID]?.mural ?? {};
    // 0.19.0: the flags as saved (no reading of older looks). 0.22.0: but a Ripple saved before 0.22.0 has no size:
    // its waves were a third of the wall's height, so the sheet shows that size (in squares) and saves it with the rest.
    const f = { ...saved };
    if (Number(f.ripple) > 0 && (f.rippleSize === undefined || f.rippleSize === null || f.rippleSize === "") && (Number(f.blend) || 0) < 5) {
      const h = sizeOf?.(doc, { ...f, door: Number(doc.door) > 0 })?.height, g = Number(canvas?.scene?.grid?.distance) || 5;
      if (h > 0) f.rippleSize = Math.min(10, Math.max(0.1, Math.round(h / g / OLD_RIPPLE_WAVES * 100) / 100));
    }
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
    // 0.40.0 (the user: the greyed rows flashed each time a door was clicked): Foundry draws the sheet afresh, and the
    // rows' fade (the kit's 120 ms) ran from full to grey as they were greyed. No fades till it's on screen.
    section.className = "pwm-section pwm-mural pwm-no-anim";
    requestAnimationFrame(() => requestAnimationFrame(() => section.classList.remove("pwm-no-anim")));
    section.dataset.pwmKey = "pwm:main";
    // 0.21.0: Height From Image is a Fit now ("height"); a wall saved with the old box shows it, and saving clears the box.
    const fitNow = f.heightFromImage === true || f.heightFromImage === "true" ? (f.fit && f.fit !== "stretch" ? f.fit : "height") : (FITS.includes(f.fit) ? f.fit : "stretch");
    section.innerHTML = `
      ${kit.ui.legend(L("Legend"), { toggle: { name: field("enabled"), checked: on, hint: L("EnabledHint") } })}
      <p class="pwm-note pwm-status" hidden></p>
      <input type="hidden" name="${field("blend")}" value="${LOOK_VERSION}">
      ${sub("pwm:image", L("ImageLegend"), `
        ${row(L("Source"), L("SourceHint"), `<select name="${field("source")}" class="pwm-source">${["image", "pattern"].map(k => `<option value="${k}" ${(patternOf(f) ? "pattern" : "image") === k ? "selected" : ""}>${esc(L(`Source_${k}`))}</option>`).join("")}</select>`)}
        ${row(L("Image"), door ? `${L("ImageHint")} ${L("DoorImageHint")}` : L("ImageHint"), ctlBox(`${imageControl(val(f.image))}${door ? `<button type="button" class="pwm-door-image" data-tooltip="${esc(L("UseDoorImage"))}"><i class="fa-solid fa-door-closed"></i></button><button type="button" class="pwm-bars-image" data-tooltip="${esc(L("UseBarsImage"))}"><i class="fa-solid fa-bars-staggered"></i></button>` : ""}`), { cls: "pwm-image-row pwm-src-image" })}
        ${row(L("Pattern"), L("PatternHint"), `<select name="${field("pattern")}" class="pwm-pattern">${PATTERNS.map(k => `<option value="${k}" ${(f.pattern ?? PATTERN_DEFAULTS.pattern) === k ? "selected" : ""}>${esc(L(`Pattern_${k}`))}</option>`).join("")}</select>`, { cls: "pwm-src-pattern" })}
        ${row(L("PatternSize"), L("PatternSizeHint"), range(field("patternSize"), f.patternSize, 0.05, 10, 0.05, PATTERN_DEFAULTS.patternSize, units), { cls: "pwm-src-pattern" })}
        ${row(L("PatternGap"), L("PatternGapHint"), kit.ui.range(field("patternGap"), val(f.patternGap), 0, 10, 0.01, units, { curve: { mid: 1 }, placeholder: String(PATTERN_DEFAULTS.patternGap) }), { cls: "pwm-src-pattern" })}
        ${row(L("PatternGapY"), L("PatternGapYHint"), kit.ui.range(field("patternGapY"), val(f.patternGapY ?? f.patternGap), 0, 10, 0.01, units, { curve: { mid: 1 }, placeholder: String(PATTERN_DEFAULTS.patternGapY) }), { cls: "pwm-src-pattern pwm-pattern-gapy" })}
        ${row(L("PatternRandom"), L("PatternRandomHint"), range(field("patternRandom"), f.patternRandom, 0, 1, 0.01, PATTERN_DEFAULTS.patternRandom), { cls: "pwm-src-pattern" })}
        ${row(L("PatternSeed"), L("PatternSeedHint"), range(field("patternSeed"), f.patternSeed, 1, 100, 1, PATTERN_DEFAULTS.patternSeed), { cls: "pwm-src-pattern pwm-pattern-seed" })}
      `, { hint: L("ImageSectionHint") })}
      ${sub("pwm:wall", L("WallLegend"), `
        ${row(L("Thickness"), L("ThicknessHint"), kit.ui.range(field("thickness"), val(f.thickness), 0, 100, 0.1, units, { curve: { mid: THICKNESS_MID }, placeholder: 0 }))}
        <input type="hidden" name="${field("heightFromImage")}" value="false">
        ${row(L("Face"), L("FaceHint"), check("face", 'class="pwm-face"'), { cls: "pwm-face-row" })}
        ${row(L("Sight"), L("SightHint"), `<select name="${field("sight")}" class="pwm-sight">${["wall", "image"].map(k => `<option value="${k}" ${(f.sight ?? "image") === k ? "selected" : ""}>${esc(L(`Sight_${k}`))}</option>`).join("")}</select>`, { cls: "pwm-sight-row" })}
        ${row(L("SightDensity"), L("SightDensityHint"), lookRange("sightDensity", f, 0, 2, 0.05, 1), { cls: "pwm-sight-adj" })}
        ${row(L("SightTint"), L("SightTintHint"), lookRange("sightTint", f, 0, 1, 0.05, 1), { cls: "pwm-sight-adj" })}
        ${row(L("Frost"), L("FrostHint"), lookRange("frost", f, 0, 1, 0.05))}
      `, { hint: L("WallSectionHint") })}
      ${sub("pwm:colour", L("ColourLegend"), `
        ${colourRows(f, k => field(k), (k, on) => check(k), tint => colourControl(tint, "tint"))}
      `, { hint: L("ColourSectionHint") })}
      ${sub("pwm:alpha", L("AlphaLegend"), `
        ${row(L("AlphaGain"), L("AlphaGainHint"), lookRange("alphaGain", f, 0, 1, 0.05))}
        ${row(L("AlphaGamma"), L("AlphaGammaHint"), lookRange("alphaGamma", f, ALPHA_GAMMA[0], ALPHA_GAMMA[1], 0.05))}
        ${row(L("AlphaLift"), L("AlphaLiftHint"), lookRange("alphaLift", f, 0, 1, 0.05))}
        ${row(L("AlphaInvert"), L("AlphaInvertHint"), check("alphaInvert"))}
      `, { hint: L("AlphaSectionHint") })}
      ${sub("pwm:placement", L("PlacementLegend"), pv.cardHtml({ side: placementRows(f, fitNow, door), sideGrid: true }), { grid: false })}
      ${sub("pwm:motion", L("MotionLegend"), motionRows(f, sw, units))}`;
    placeSection(form, section);
    // Slow Doors and Wall Height may add theirs after ours (hook order): look again once every module has had its
    // turn, and whenever the form's sections move.
    setTimeout(() => { if (section.isConnected) { placeSection(form, section); keepPlaced(form, section); kit.refit(app); } }, 0);
    // Kit 1.6: the legend and the sub-heads collapse, and the legend's box dims the body while it's off (pwm-off).
    kit.ui.finish(app, root, section);
    // 0.39.0 (the user: line the inputs up with Door Configuration's): each row grid's label column ends where the
    // sheet's own form rows start their inputs (measured; kept as the window resizes). Placement's grid beside the card
    // is its own.
    {
      const alignInputs = () => {
        if (!section.isConnected) return;
        const ref = [...form.querySelectorAll(".form-group:not(.stacked) > .form-fields, .form-group:not(.stacked) > :is(select, input, range-picker)")]
          .find(el => !section.contains(el) && el.offsetParent && el.getBoundingClientRect().width > 0);
        if (!ref) return;
        const x = ref.getBoundingClientRect().left;
        for (const g of section.querySelectorAll(".pwm-grid")) {
          if (g.closest(".pwm-pv-placewrap")) continue;
          const r = g.getBoundingClientRect();
          if (!(r.width > 0)) continue;
          const gap = parseFloat(getComputedStyle(g).columnGap) || 0;
          const w = Math.round(x - r.left - gap);
          if (w > 40 && w < r.width - 80) g.style.setProperty("--pwm-label-w", `${w}px`);
        }
      };
      requestAnimationFrame(alignInputs);
      setTimeout(alignInputs, 50);
      if (globalThis.ResizeObserver) {
        section._pwmAlign?.disconnect();
        section._pwmAlign = new ResizeObserver(() => requestAnimationFrame(alignInputs));
        section._pwmAlign.observe(section);
      }
    }
    // 0.37.0 (the user: Image or Pattern, and what both use together): Image's Source picks the image or a pattern;
    // 0.38.0: the other source's rows grey out in place (Seed for the splatter only). A pattern tiles itself over the wall: Placement's Fit and
    // Tile don't apply (dimmed, kept as they are for the image).
    {
      const syncPattern = () => {
        const isPat = section.querySelector(".pwm-source")?.value === "pattern", kind = section.querySelector(".pwm-pattern")?.value ?? "bars";
        // 0.38.0 (the user: rows shouldn't move about): every row stays; what doesn't apply greys out.
        for (const r of section.querySelectorAll(".pwm-src-image")) r.classList.toggle("pwm-locked-by-pattern", isPat);
        // Seed: for any randomness (a splatter always); Gap Y: not for bars (they run up the wall).
        const rnd = Number(section.querySelector(`[name="${field("patternRandom")}"]`)?.value) > 0;
        for (const r of section.querySelectorAll(".pwm-src-pattern")) r.classList.toggle("pwm-locked-by-pattern", !isPat
          || (r.classList.contains("pwm-pattern-seed") && kind !== "splatter" && !rnd) || (r.classList.contains("pwm-pattern-gapy") && kind === "bars"));
        for (const k of ["fit", "tile"]) {
          const el = section.querySelector(`[name="${field(k)}"]`);
          const r = el?.closest(".pwm-row, .pwm-place-row, .form-group") ?? el?.parentElement;
          r?.classList.toggle("pwm-locked-by-pattern", isPat);
          if (r) r.title = isPat ? L("PatternTiles") : "";
        }
      };
      // 0.48.0: Sight density and Sight tint only with Sight from the image (greyed in place otherwise).
      const syncSight = () => {
        const on = section.querySelector(".pwm-sight")?.value === "image";
        for (const r of section.querySelectorAll(".pwm-sight-adj")) r.classList.toggle("pwm-locked-by-pattern", !on);
      };
      section.addEventListener("change", syncSight);
      syncSight();
      section.addEventListener("change", syncPattern);
      section.addEventListener("input", syncPattern);
      syncPattern();
    }
    // Kit 1.6.4: right-click a row for Copy, Paste and Reset to default (Placement's kit rows too); the legend or a
    // sub-group title resets all of it. One clipboard with Slow Doors. Colours (Tint, Fill) reset to their defaults;
    // other fields that show their default as a placeholder reset to blank.
    kit.menu.basic(section, {
      enabled: () => game.user?.isGM, defaultOf: menuDefaultOf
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
      const opt = section.querySelector(`[name="${field("fit")}"] option[value="height"]`);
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
    // 0.24.0 (the user): the 3D bars box is gone (the Mural box, Sight and Image say it all). The @bars button only
    // while an older Slow Doors still has a Bars Image for the door.
    const sdRuns = () => { const sd = game.modules?.get?.("slow-doors"); return !!sd && sd.active !== false && typeof sd.api?.doorPieces === "function"; };
    const barsImageNow = () => { try { return sdRuns() ? game.modules.get("slow-doors").api.doorPieces(doc)?.barsImage ?? null : null; } catch { return null; } };
    const sync3d = () => { const bb = section.querySelector(".pwm-bars-image"); if (bb) bb.hidden = !barsImageNow(); };
    sync3d();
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
    const fillRows = [...section.querySelectorAll(".pwm-place-fill")], tileSelect = section.querySelector(`[name="${field("tile")}"]`);
    // 0.38.0 (the user): a pattern always tiles (its Tile row greyed, kept as set for the image): Fill and Drift follow that.
    const isPat = () => section.querySelector(".pwm-source")?.value === "pattern";
    const tileNow = () => isPat() ? "repeat" : (tileSelect?.value ?? "off");
    const sync = () => {
      // Fill is the wall outside the image: none with Tile (the image covers the wall).
      const tiled = tileNow() !== "off";
      for (const r of fillRows) r.classList.toggle("pwm-na", tiled);
      section.querySelectorAll(".pwm-place-fill :is(input, color-picker)").forEach(el => { el.disabled = tiled; });
    };
    // Drift only moves an image that tiles (as Penumbra's gobos): the kit dims Drift and Direction while Tile is off.
    const followTile = kit.followSelect(section, section, () => ({ value: tileNow() }));
    for (const ev of ["change", "input"]) section.addEventListener(ev, e => { if (e.target === tileSelect || e.target?.classList?.contains("pwm-source")) { followTile(); sync(); } });

    /**
     * Why no shadow? (0.11.0): the first thing in the way, under the legend; when nothing is, how many lights cast
     * it. Lights pick a change up a frame or two later, so it looks again shortly after an edit.
     */
    // 0.36.0: what the mural shows as its picture now: its pattern when on (murals.js imageSrc, the sheet's values),
    // else the image ("@door": the door's own).
    const srcNow = (values = readValues(form)) => (srcOf ? srcOf(doc, { ...values, ...editedHeights(), door: isDoorWall() }) : doorImageOf(doc, String(values.image ?? "").trim()));
    const showStatus = () => {
      const v = readValues(form);
      const img = String(v.image ?? "").trim();
      const src = srcNow(v);
      const light = form.querySelector('[name="light"]');
      const blocks = Number(light ? light.value : doc.light) !== NONE;
      const fo = v.fillOpacity ?? (isDoorWall() ? 1 : 0);
      const n = castersOf?.(doc.id);
      let msg = "", warn = true, icon = "fa-circle-info";
      if (!v.enabled) { msg = L("StatusOff"); warn = false; }
      else if (!img && !patternOf(v)) msg = L("StatusNoImage");
      else if (img === "@door" && !src) msg = L("StatusNoDoorImage");
      else if (img === "@bars" && !src) msg = L("StatusNoBarsImage");
      else if (src && imageState(src) === "error") msg = L("StatusImageError");
      else if (blocks) msg = L("LightNote");
      // 0.45.0 (the user: at Gain 0 this warned "casts no shadow" while the panes still coloured the light and the
      // view): nothing is solid then, but the panes' colour still counts: a note, not a warning.
      else if ((v.alphaGain ?? 1) <= 0 && (v.alphaLift ?? 0) <= 0 && (v.repeat || fo <= 0)) { msg = L("StatusClear"); warn = false; }
      else if (n === 0 && doorOpenClear?.(doc)) { msg = L("StatusDoorOpen"); warn = false; }
      // 0.34.0 (the user: "No light casts it" while a door closed): a moving door is between answers: say nothing, and look again soon.
      // 0.39.0 (the user: the line vanished while a door moved, so the rows jumped): say so instead.
      else if (n === 0 && doorMoving?.(doc)) { msg = L("StatusDoorMoving"); warn = false; setTimeout(() => { if (!closed) showStatus(); }, 500); }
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

    // The card: the mural as it stands on its wall (in Placement, and a bigger one popped out). 0.22.0: the kit's
    // preview shell (kit.preview, preview-window.js) draws, plays and handles it; this sheet says what it shows.
    // The wall's heights as the sheet has them (0.10.1): Wall Height's top / bottom fields, found by name anywhere in
    // the window, used only once edited (a field that hasn't changed since the sheet opened may be a stand-in a
    // compact layout keeps; the saved heights are the truth until then). "" or a word: no top (endless).
    const heightFields = () => {
      const all = [...(app.element ?? root).querySelectorAll?.("[name]") ?? []].filter(el => /wall.?height/i.test(el.name));
      return { top: all.find(el => /top$/i.test(el.name)), bottom: all.find(el => /bottom$/i.test(el.name)) };
    };
    const opened = (() => { const h = heightFields(); return { top: h.top?.value, bottom: h.bottom?.value }; })();
    /**
     * 0.26.0 (the user): with Fit "Wall height from image" (Mural on, not a door), Wall Height's Wall Top is the image's
     * height for the wall's length. 0.30.0 (the user: writing it into Wall Height's slider live made both sliders
     * chunky, and stuck below zero): the sheet no longer touches its value. The Wall Top row is disabled (greyed, not
     * submitted) with a warning under it; on Update the GM's client sets Wall Top from the image (murals.js
     * syncImageTop, as when the wall is dragged). Any other Fit: the row is the user's again, as it was.
     */
    const topBox = () => {
      const h = heightFields(), el = h.top;
      if (!el) return null;
      // The smallest box round Wall Top that doesn't hold Wall Bottom too (its form group, unless they share one).
      let box = el;
      while (box.parentElement && box.parentElement !== form && !(h.bottom && box.parentElement.contains(h.bottom)) && !box.classList?.contains("form-group")) box = box.parentElement;
      return box;
    };
    const lockTop = () => {
      const box = topBox();
      if (!box) return;
      const values = readValues(form);
      const on = muralOn() && heightFromImageOn(values) && !isDoorWall();
      const controls = [box, ...box.querySelectorAll("input, select, button, range-picker, textarea")].filter(c => "disabled" in c);
      for (const c of controls) {
        if (on && !c.dataset.pwmLocked) { c.dataset.pwmLocked = c.disabled ? "was" : "1"; c.disabled = true; }
        else if (!on && c.dataset.pwmLocked) { c.disabled = c.dataset.pwmLocked === "was"; delete c.dataset.pwmLocked; }
      }
      box.classList.toggle("pwm-top-locked", on);
      box.title = on ? L("TopLocked") : "";
      let note = form.querySelector(".pwm-top-note");
      if (on && !note) { note = document.createElement("p"); note.className = "pwm-top-note hint"; note.textContent = L("TopLocked"); box.after(note); }
      if (!on) note?.remove();
    };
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
    const phase = phaseOf(doc.id ?? "");
    const motionNow = v => {
      const sway = v.motion?.sway ?? {};
      // 0.22.0: fx.js's motions (Spin, Drift with Tile, Pulse, Swirl speed, a travelling Ripple).
      return { sway, on: swaying(sway) || fx.fxMoving(v) };
    };
    /**
     * What the card shows now (0.17.0: shared with the preview window, through the controller): drawCard's options
     * without the sheet's box and size, the wall's size, whether it moves. `now`: an animation frame's time (null:
     * still; the kit passes one while the card plays).
     */
    const cardOpts = (now = null) => {
      const values = readValues(form);
      // The wall's heights as the sheet has them now (Wall Height's fields, before saving).
      const size = sizeOf?.(doc, { ...values, ...editedHeights(), door: isDoorWall() }) ?? { length: 0, height: 0, units: "" };
      // "@door": the door's own image (core's door animation texture), as the shadows use it.
      const pixels = pixelsFor(srcNow(values), () => { ctl.changed(); showStatus(); });
      // Height from the image (0.8.0): the card as tall as the image is for the wall's length.
      if (heightFromImageOn(values) && pixels && !isDoorWall() && size.length > 0) size.height = size.length * pixels.h / pixels.w;
      const fillDefault = isDoorWall() && (values.fillOpacity === null || values.fillOpacity === undefined) ? { fillOpacity: 1 } : {};
      const look = { ...values, ...fillDefault };
      const m = motionNow(values);
      // fx.js's clock (each wall a little out of step), the same as the shadows' on this client.
      const t = m.on && Number.isFinite(now) ? fx.fxTime({ now, id: doc.id }) : null;
      const sway = t !== null && size.length > 0 ? swayOffset(m.sway, t * 1000, phase) / size.length : 0;
      const gridUnits = Number(canvas?.scene?.grid?.distance) || 5;
      // Sight from the image (0.12.0): the eye line and what sight does along the wall, under the card.
      // 0.25.0: else the eye's height alone (eyeOnly; the window's Eye line, not the sheet's card).
      const sight = sightOf?.(doc, { ...values, ...editedHeights(), door: isDoorWall() }) ?? null;
      return { opts: { pixels, look, length: size.length, height: size.height, band: size.band, t, sway, gridUnits, sight }, size, moving: m.on, values };
    };
    // Reset Placement: Fit, Tile, Scale, Offset and Rotation back to the image as it is, on the whole wall.
    const resetPlacement = () => confirmReset().then(ok => { if (ok) setFields(form, { fit: "stretch", tile: "off", scaleX: "", scaleY: "", offsetX: "", offsetY: "", rotation: "" }); return ok; });
    // The wall itself changed (its heights saved, Slow Doors' door fields, which save at once): the card again.
    let closed = false;
    // 0.21.0 (the user): with the Mural box off, nothing outside the section redraws the card or the window (Wall
    // Height's fields, the wall saving); ticking the box on is an edit in the section, so it draws then.
    const muralOn = () => section.querySelector(".pwm-legend-toggle")?.checked !== false;
    const wallHook = Hooks.on("updateWall", changed => { if (changed?.id === doc.id) { ctl.changed(); statusSoon(); } });
    // 0.13.1: a light's mask redrawn (an image finished loading, a light reached it): the status line again. It used
    // to look only once, 300 ms after an edit, so a new image still loading left "No light casts it" standing.
    const maskHook = Hooks.on("penumbraWallMurals.maskChanged", () => { if (section.isConnected) statusSoon(); });
    // 0.21.0: the eye line follows the selected token (its eyes), so a token selected redraws the card. 0.24.0 (the user:
    // it only moved once a knob was touched): and whenever its eyes move (raised or lowered, moved, another token
    // selected or released, Wall Height's token height), checked on each of those, redrawn only when they changed.
    let eyeWas = null;
    const eyeKey = () => { try { const c = cardEye(); return `${c.token?.document?.id ?? c.token?.id ?? ""}:${Number(c.eye ?? 0).toFixed(3)}`; } catch { return null; } };
    const eyeCheck = () => { if (!section.isConnected) return; const k = eyeKey(); if (k !== eyeWas) { eyeWas = k; ctl.changed(); } };
    eyeWas = eyeKey();
    const eyeHooks = ["controlToken", "updateToken", "refreshToken", "canvasLevelChanged"].map(h => [h, Hooks.on(h, () => eyeCheck())]);
    // The card window goes with the sheet.
    // This render's listeners, hooks and timers, gone on the next render or the close (0.17.0).
    const cleanup = () => {
      // 0.13.1: an edit's preview still waiting for its frame is dropped (it landed after the close had cleared the
      // preview, and stuck to the wall).
      closed = true;
      cancelAnimationFrame(frame); frame = 0;
      clearTimeout(statusTimer);
      ac.abort();
      section._pwmObserver?.disconnect();
      section._pwmAlign?.disconnect();
      Hooks.off("closeWallConfig", hookId);
      Hooks.off("updateWall", wallHook);
      Hooks.off("penumbraWallMurals.maskChanged", maskHook);
      for (const [h, id] of eyeHooks) Hooks.off(h, id);
      if (app._pwmCleanup === cleanup) app._pwmCleanup = null;
    };
    app._pwmCleanup = cleanup;
    // The preview window follows the sheet used before this one.
    const hookId = Hooks.on("closeWallConfig", closing => {
      if (closing !== app) return;
      cleanup();
      pv.drop(app);
    });

    // Live: every change to the mural's fields shows at once (at most once a frame), on the canvas and the card.
    let frame = 0;
    const onEdit = ev => {
      if (ev?.target?.name === field("image") || ev?.target?.closest?.("file-picker")) { imageEdited(); lockSight(); }
      lockTop();
      ctl.edits = (ctl.edits ?? 0) + 1;
      sync();
      statusSoon();
      // Any field of the sheet (the wall's heights, its door type, its Light…): the card follows (the kit's, at once).
      if (!section.contains(ev?.target)) return;
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; if (closed) return; preview?.(doc.id, readValues(form)); });
    };
    const win = app.element && app.element !== form && app.element.contains?.(form) ? app.element : form;
    win.addEventListener("change", onEdit, sig);
    win.addEventListener("input", onEdit, sig);
    // The kit's card and window (0.22.0): how they read this sheet. Outside Placement only with the Mural box on.
    // 0.23.0: Scale's link is the kit's (ui.pair; the window's panel works the sheet's).
    ctl.pwm = { opts: cardOpts, isDoor: isDoorWall };
    lockTop();
    const fullName = k => (k.includes(".") ? k : field(k));
    pv.bind(app, {
      root: section, scope: win, defaults: LOOK_DEFAULTS, live: muralOn,
      name: fullName, field: k => form.querySelector(`[name="${fullName(k)}"]`), num: k => numOf(form, k),
      values: () => readValues(form), reset: () => resetPlacement()
    });
    sync();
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
/**
 * Placement's rows beside the card (0.23.0, kit 1.9.0): the panel kit's, the same as Penumbra's gobos (and the
 * preview window's panel). On a door Fill's Opacity defaults to 1 (the wall round the doorway solid).
 */
export function placementRows(f, fit, door) {
  return kit.rows.placement(`flags.${MODULE_ID}.mural.`, { ...f, fit }, { fits: [...FITS], defaults: { fillOpacity: door ? 1 : 0 }, text: placeText });
}

/** The right-click menu's Reset (sheet and window): colours (Tint, Fill) to their own; fields with a placeholder to blank. */
export function menuDefaultOf(el) {
  const key = String(el?.name ?? el?.getAttribute?.("name") ?? "").split(".").pop();
  if (key === "tint" || key === "fillColor") return LOOK_DEFAULTS[key];
  if (el?.type === "checkbox" || el?.tagName === "SELECT") return undefined;
  // 0.24.0 (the user: Reset did nothing on Drift, Pulse speed, Swirl size): the kit's own rule, curved sliders too
  // (their placeholder is on the box beside the slider, not on the named field).
  const box = el?.closest?.(".pwm-wslide, .pwm-weighted-fields")?.querySelector?.(".pwm-wbox");
  return el?.hasAttribute?.("placeholder") || box?.placeholder ? "" : undefined;
}

/**
 * The Motion rows (0.24.0, the user: "match the motion layout that is in Gobo, including Ripple"): the kit's motion rows
 * in its own order (Spin, Drift, Pulse, Swirl, Ripple, each with its settings under it), then Murals' Sway. The same in
 * the sheet and the window's panel.
 */
export const FX_SHOWN = ["spin", "drift", "driftAngle", "pulse", "pulseSpeed", "pulseShape", "swirl", "swirlRadius", "swirlSpeed", "ripple", "rippleSize", "rippleSpeed", "rippleAngle", "rippleTint"];
export function motionRows(f, sw, units) {
  const row = kit.ui.row;
  return `
    ${kit.rows.fx(`flags.${MODULE_ID}.mural.`, f, { only: FX_SHOWN, text: fxText })}
    ${row(L("Sway"), L("SwayHint"), range(swayField("amount"), sw.amount, 0, 5, 0.1, 0, units))}
    ${row(L("SwaySpeed"), L("SwaySpeedHint"), range(swayField("speed"), sw.speed ?? (Number(sw.period) > 0 ? Math.round(100 / Number(sw.period)) / 100 : ""), 0.05, 2, 0.05, 0.25), { cls: "pwm-row-sub", attrs: { "data-pwm-needs": swayField("amount") } })}
    ${row(L("Gust"), L("GustHint"), range(swayField("gust"), sw.gust, 0, 1, 0.05, 0.5), { cls: "pwm-row-sub", attrs: { "data-pwm-needs": swayField("amount") } })}`;
}

/** The motion rows' texts: Murals' own lang keys, else the kit's (Ripple tint, 1.10.0, has none of ours). */
function fxText(k) {
  const key = `PENUMBRA_MURALS.Sheet.Fx_${k}`;
  return game.i18n?.has?.(key) ? game.i18n.localize(key) : "";
}

export const _test = { readValues, KEYS, placeSection, DEFAULT_IMAGE };
export { L as localize, field as fieldName, esc, val };
