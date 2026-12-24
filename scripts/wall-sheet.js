/**
 * The sheet's fields are the one source of truth: the card and the preview window read them and write to them.
 * Edits preview on the canvas at once; closing without saving restores the wall's saved mural.
 */

import { MODULE_ID, DOOR_IMAGE, BARS_IMAGE } from "./core/ids.js";
import { LOOK_DEFAULTS, FITS, LOOK_VERSION, ALPHA_GAMMA, THICKNESS_MID, COLOUR_GAIN_MAX, COLOUR_GAMMA, SATURATION_MAX } from "./core/look/look.js";
import { OLD_RIPPLE_WAVES } from "./core/look/motion.js";
import { heightFromImageOn } from "./core/look/placement.js";
import { PATTERNS, PATTERN_DEFAULTS, patternOf } from "./core/pattern.js";
import { swayOffset, phaseOf, swaying } from "./core/sway.js";
import * as fx from "../kit/fx.js";
import { pixelsFor, imageState } from "./card-preview.js";
import { kit } from "./panel-kit.js";
import { pv, PREVIEW_CSS } from "./preview-window.js";
import { cardEye } from "./mural-sight.js";
import { wallHeightFields } from "./host/heights.js";

export { kit };

const L = k => game.i18n.localize(`PENUMBRA_MURALS.Sheet.${k}`);

/**
 * Resolved on every read, so a later change to the door's picture shows. BARS_IMAGE is a front view across the whole
 * doorway; only Slow Doors before 1.47.28 supplies it.
 */
export function doorImageOf(doc, img) {
  if (img === DOOR_IMAGE) return String(doc?.animation?.texture ?? "").trim();
  if (img !== BARS_IMAGE) return img;
  try {
    const sd = game.modules?.get?.("slow-doors");
    if (!sd || sd.active === false || typeof sd.api?.doorPieces !== "function") return "";
    return String(sd.api.doorPieces(doc)?.barsImage ?? "").trim();
  } catch { return ""; }
}

export const DEFAULT_IMAGE = `modules/${MODULE_ID}/assets/stained-glass.webp`;
const field = k => `flags.${MODULE_ID}.mural.${k}`;
const esc = v => String(v ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const val = v => (v === null || v === undefined ? "" : v);
const KEYS = ["enabled", "image", "sight", "blend", "thickness", "heightFromImage", "face", "sightDensity", "sightTint", "colourGain", "colourGamma", "colourLift", "saturation", "tint", "colourInvert", "glow", "alphaInvert", "alphaLift", "alphaGain", "alphaGamma", "frost", "fit", "tile", "scaleX", "scaleY", "offsetX", "offsetY", "rotation", "fillColor", "fillOpacity", "source", "pattern", "patternSize", "patternGap", "patternGapY", "patternRandom", "patternSeed", ...fx.FX_KEYS.filter(k => k !== "tile")];
const TEXT = new Set(["image", "sight", "fit", "fillColor", "tint", "tile", "pulseShape", "pattern", "source"]);
const BOOL = new Set(["enabled", "heightFromImage", "face", "alphaInvert", "colourInvert"]);

/** The kit's placement text keys, mapped onto this module's lang keys. */
const PLACE_KEYS = { fit: "Fit", tile: "Fx_tile", scale: "Scale", offset: "Offset", rotation: "Rotation", fill: "Fill", opacity: "FillOpacity", linkScale: "LinkScale" };
export function placeText(k) {
  const m = /^(fit|tile)_(.+)$/.exec(k);
  if (m) return L(`${m[1] === "fit" ? "Fit" : "Fx_tile"}_${m[2]}`);
  const hint = k.endsWith("Hint"), base = hint ? k.slice(0, -4) : k;
  return PLACE_KEYS[base] ? L(`${PLACE_KEYS[base]}${hint ? "Hint" : ""}`) : "";
}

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

/** A blank box saves as blank and shows the default as its placeholder. */
const range = (name, value, min, max, step, dflt, unit = "") => kit.ui.range(name, val(value), min, max, step, unit, { placeholder: String(dflt) });
const lookRange = (key, f, min, max, step, dflt = LOOK_DEFAULTS[key] ?? 0, unit = "") => range(field(key), f[key], min, max, step, dflt, unit);

/** Shared by the sheet and the preview window. Gain falls back to `brightness`, which older murals saved. */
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

function colourControl(value, key = "fillColor") {
  if (globalThis.customElements?.get?.("color-picker")) return `<color-picker name="${field(key)}" value="${esc(value)}"></color-picker>`;
  return `<input type="color" name="${field(key)}" value="${esc(value)}">`;
}

const SWAY = ["amount", "speed", "gust"];
const swayField = k => `flags.${MODULE_ID}.motion.sway.${k}`;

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

/** An older mural has no `enabled` flag: it is on when it has an image or a pattern. */
export function enabledOf(saved) {
  if (saved?.enabled === true || saved?.enabled === false) return saved.enabled;
  return !!patternOf(saved) || (typeof saved?.image === "string" && !!saved.image.trim());
}

/**
 * The section follows whichever of these comes last, so it stays at the bottom when Slow Doors reorders the sheet.
 * Slow Doors' section counts even while Door Type None hides it.
 */
function placeSection(form, section) {
  const top = el => { while (el && el.parentElement && el.parentElement !== form && !el.parentElement.matches?.(".tab, .standard-form")) el = el.parentElement; return el; };
  const of = sel => { const el = form.querySelector(sel); return el ? top(el.closest("fieldset") ?? el.closest(".form-group") ?? el) : null; };
  const marks = [
    ["restrictions", of('[name="light"]')],
    ["heights", of("fieldset.sd-height") ?? wallHeightFields(form)?.section],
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

/** Foundry and other modules move their sections later. placeSection leaves a placed section alone, so this settles. */
function keepPlaced(form, section) {
  if (section._pwmObserver || !globalThis.MutationObserver) return;
  const obs = new MutationObserver(() => { if (!section.isConnected) return obs.disconnect(); placeSection(form, section); });
  obs.observe(form, { childList: true });
  section._pwmObserver = obs;
}

export function addWallSection(app, element, { preview, sizeOf, castersOf, sightOf, doorOpenClear, doorMoving, srcOf } = {}) {
  try {
    const doc = app?.document;
    if (!doc || !game.user?.isGM) return;
    const root = element instanceof HTMLElement ? element : element?.[0] ?? app.element;
    if (!root || root.querySelector("fieldset.pwm-mural")) return;
    const form = root.tagName === "FORM" ? root : root.querySelector("form") ?? root;
    const ctl = pv.control(app);
    // v14 keeps the window element across re-renders, so the last render's listeners would pile up on it.
    try { app._pwmCleanup?.(); } catch { /* a failed cleanup must not stop the new section */ }
    const ac = new AbortController(), sig = { signal: ac.signal };
    const saved = doc.flags?.[MODULE_ID]?.mural ?? {};
    // A Ripple saved before `blend` 5 has no size: its waves were a third of the wall's height. The sheet shows that
    // size in grid squares and saves it.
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
    const sub = (key, title, rows, opts) => kit.ui.sub(key, title, rows, opts);
    const section = document.createElement("fieldset");
    // Foundry redraws the sheet on each door click, and the kit's fade would flash the greyed rows on first paint.
    section.className = "pwm-section pwm-mural pwm-no-anim";
    requestAnimationFrame(() => requestAnimationFrame(() => section.classList.remove("pwm-no-anim")));
    section.dataset.pwmKey = "pwm:main";
    // An older mural's Height From Image box shows as Fit "height"; the hidden heightFromImage field clears it on save.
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
    // Slow Doors and Wall Profile may add their sections after ours in the same hook.
    setTimeout(() => { if (section.isConnected) { placeSection(form, section); keepPlaced(form, section); lockTop(); kit.refit(app); } }, 0);
    kit.ui.finish(app, root, section);
    // The label column ends where the sheet's own rows start their inputs. The grid beside the card keeps its own width.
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
    // Rows that do not apply grey out in place, because hiding them would move the rest. A pattern tiles itself, so Fit
    // and Tile do not apply to it.
    {
      const syncPattern = () => {
        const isPat = section.querySelector(".pwm-source")?.value === "pattern", kind = section.querySelector(".pwm-pattern")?.value ?? "bars";
        for (const r of section.querySelectorAll(".pwm-src-image")) r.classList.toggle("pwm-locked-by-pattern", isPat);
        // A splatter always uses the seed. Bars run up the wall, so they have no vertical gap.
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
    kit.menu.basic(section, {
      enabled: () => game.user?.isGM, defaultOf: menuDefaultOf
    });

    for (const [sel, token] of [[".pwm-door-image", DOOR_IMAGE], [".pwm-bars-image", BARS_IMAGE]]) form.querySelector(sel)?.addEventListener("click", ev => {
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

    const face = section.querySelector(".pwm-face");
    // A door keeps its own height.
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
      // A door's leaves stand where the door puts them.
      const locked = isDoorWall();
      face.disabled = locked;
      const r = face.closest(".pwm-row");
      r?.classList.toggle("pwm-na", locked);
      if (locked) r?.setAttribute("data-tooltip", L("FaceDoorLocked")); else r?.removeAttribute("data-tooltip");
    };
    // On a door, sight needs Slow Doors' pieces and a picture. The row dims without them and stays settable: the choice
    // takes effect once they exist.
    const sightSel = section.querySelector(".pwm-sight");
    const lockSight = () => {
      if (!sightSel) return;
      const sd = game.modules?.get?.("slow-doors");
      const img = String(section.querySelector(`[name="${field("image")}"]`)?.value ?? "").trim();
      const off = isDoorWall() && !(sd && sd.active !== false && typeof sd.api?.doorPieces === "function" && !!img);
      sightSel.disabled = false;
      const r = sightSel.closest(".pwm-row");
      r?.classList.toggle("pwm-na", off);
      if (isDoorWall()) r?.setAttribute("data-tooltip", L(off ? "SightDoorOff" : "SightDoor")); else r?.removeAttribute("data-tooltip");
    };
    lockFace();
    lockSight();
    const sdRuns = () => { const sd = game.modules?.get?.("slow-doors"); return !!sd && sd.active !== false && typeof sd.api?.doorPieces === "function"; };
    const barsImageNow = () => { try { return sdRuns() ? game.modules.get("slow-doors").api.doorPieces(doc)?.barsImage ?? null : null; } catch { return null; } };
    const sync3d = () => { const bb = section.querySelector(".pwm-bars-image"); if (bb) bb.hidden = !barsImageNow(); };
    sync3d();
    form.querySelector('select[name="door"]')?.addEventListener("change", () => { lockFace(); lockSight(); sync3d(); placeSection(form, section); kit.refit(app); }, sig);

    // The mural casts the shadow itself, so the wall must let light through. Turning it off restores the restriction.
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

    // The first image picked for a wall turns the mural on.
    const imageInput = () => section.querySelector(`[name="${field("image")}"]`);
    let hadImage = !!String(imageInput()?.value ?? "").trim();
    const imageEdited = () => {
      const has = !!String(imageInput()?.value ?? "").trim();
      if (has && !hadImage && !enable.checked) { enable.checked = true; enable.dispatchEvent(new Event("change", { bubbles: true })); }
      hadImage = has;
    };

    const status = section.querySelector(".pwm-status");
    const fillRows = [...section.querySelectorAll(".pwm-place-fill")], tileSelect = section.querySelector(`[name="${field("tile")}"]`);
    // A pattern always tiles; its Tile field keeps the image's setting.
    const isPat = () => section.querySelector(".pwm-source")?.value === "pattern";
    const tileNow = () => isPat() ? "repeat" : (tileSelect?.value ?? "off");
    const sync = () => {
      // Fill covers the wall outside the image, and a tiled image leaves none.
      const tiled = tileNow() !== "off";
      for (const r of fillRows) r.classList.toggle("pwm-na", tiled);
      section.querySelectorAll(".pwm-place-fill :is(input, color-picker)").forEach(el => { el.disabled = tiled; });
    };
    // Drift needs a tiled image, so the kit dims it while Tile is off.
    const followTile = kit.followSelect(section, section, () => ({ value: tileNow() }));
    for (const ev of ["change", "input"]) section.addEventListener(ev, e => { if (e.target === tileSelect || e.target?.classList?.contains("pwm-source")) { followTile(); sync(); } });

    const srcNow = (values = readValues(form)) => (srcOf ? srcOf(doc, { ...values, ...editedHeights(), door: isDoorWall() }) : doorImageOf(doc, String(values.image ?? "").trim()));
    // Shows the first thing that stops the shadow. Lights update a frame or two after an edit, so statusSoon looks again.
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
      else if (img === DOOR_IMAGE && !src) msg = L("StatusNoDoorImage");
      else if (img === BARS_IMAGE && !src) msg = L("StatusNoBarsImage");
      else if (src && imageState(src) === "error") msg = L("StatusImageError");
      else if (blocks) msg = L("LightNote");
      // Zero Gain and Lift clear the whole mural, which may be deliberate: a note is enough.
      else if ((v.alphaGain ?? 1) <= 0 && (v.alphaLift ?? 0) <= 0 && (tileNow() !== "off" || fo <= 0)) { msg = L("StatusClear"); warn = false; }
      else if (n === 0 && doorOpenClear?.(doc)) { msg = L("StatusDoorOpen"); warn = false; }
      // A moving door has no settled answer yet. Keeping a line here stops the rows below from jumping.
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

    // Fit "height" lets the image set the wall's top (murals.js syncImageTop), so the top field locks. Slow Doors puts
    // its own row in place of Wall Profile's.
    const topBox = () => form.querySelector('[data-sd-height-row="wallTop"]') ?? wallHeightFields(form)?.top?.closest(".form-group") ?? null;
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
    // Unsaved heights only: an unchanged field may be older than the wall, whose heights also change on the canvas.
    const editedHeights = () => {
      const fields = wallHeightFields(form), edited = el => !!el && el.value !== el.defaultValue, out = {};
      if (edited(fields?.top)) out.wallTop = fields.top.value === "" ? Infinity : Number(fields.top.value);
      if (edited(fields?.bottom) && fields.bottom.value !== "") out.wallBottom = Number(fields.bottom.value);
      return out;
    };
    const phase = phaseOf(doc.id ?? "");
    const motionNow = v => {
      const sway = v.motion?.sway ?? {};
      return { sway, on: swaying(sway) || fx.fxMoving(v) };
    };
    /** What the card and the preview window show. `now` is an animation frame's time in ms; null draws it still. */
    const cardOpts = (now = null) => {
      const values = readValues(form);
      const size = sizeOf?.(doc, { ...values, ...editedHeights(), door: isDoorWall() }) ?? { length: 0, height: 0, units: "" };
      const pixels = pixelsFor(srcNow(values), () => { ctl.changed(); showStatus(); });
      if (heightFromImageOn(values) && pixels && !isDoorWall() && size.length > 0) size.height = size.length * pixels.h / pixels.w;
      const fillDefault = isDoorWall() && (values.fillOpacity === null || values.fillOpacity === undefined) ? { fillOpacity: 1 } : {};
      const look = { ...values, ...fillDefault };
      const m = motionNow(values);
      // The shadows use the same clock and per-wall phase, so the card moves in step with them.
      const t = m.on && Number.isFinite(now) ? fx.fxTime({ now, id: doc.id }) : null;
      const sway = t !== null && size.length > 0 ? swayOffset(m.sway, t * 1000, phase) / size.length : 0;
      const gridUnits = Number(canvas?.scene?.grid?.distance) || 5;
      const sight = sightOf?.(doc, { ...values, ...editedHeights(), door: isDoorWall() }) ?? null;
      return { opts: { pixels, look, length: size.length, height: size.height, band: size.band, t, sway, gridUnits, sight }, size, moving: m.on, values };
    };
    const resetPlacement = () => confirmReset().then(ok => { if (ok) setFields(form, { fit: "stretch", tile: "off", scaleX: "", scaleY: "", offsetX: "", offsetY: "", rotation: "" }); return ok; });
    let closed = false;
    const muralOn = () => section.querySelector(".pwm-legend-toggle")?.checked !== false;
    // Slow Doors saves its door fields at once, so the wall changes while the sheet is open.
    const wallHook = Hooks.on("updateWall", changed => { if (changed?.id === doc.id) { ctl.changed(); statusSoon(); } });
    // An image may finish loading after statusSoon has looked, so every redrawn light mask updates the status.
    const maskHook = Hooks.on("penumbraWallMurals.maskChanged", () => { if (section.isConnected) statusSoon(); });
    // The eye line follows the selected token's eyes. These hooks fire often, so the card redraws only when they move.
    let eyeWas = null;
    const eyeKey = () => { try { const c = cardEye(); return `${c.token?.document?.id ?? c.token?.id ?? ""}:${Number(c.eye ?? 0).toFixed(3)}`; } catch { return null; } };
    const eyeCheck = () => { if (!section.isConnected) return; const k = eyeKey(); if (k !== eyeWas) { eyeWas = k; ctl.changed(); } };
    eyeWas = eyeKey();
    const eyeHooks = ["controlToken", "updateToken", "refreshToken", "canvasLevelChanged"].map(h => [h, Hooks.on(h, () => eyeCheck())]);
    const cleanup = () => {
      // A preview frame still pending would land after the close and stick to the wall.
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
    const hookId = Hooks.on("closeWallConfig", closing => {
      if (closing !== app) return;
      cleanup();
      pv.drop(app);
    });

    let frame = 0;
    const onEdit = ev => {
      if (ev?.target?.name === field("image") || ev?.target?.closest?.("file-picker")) { imageEdited(); lockSight(); }
      lockTop();
      ctl.edits = (ctl.edits ?? 0) + 1;
      sync();
      statusSoon();
      if (!section.contains(ev?.target)) return;
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; if (closed) return; preview?.(doc.id, readValues(form)); });
    };
    const win = app.element && app.element !== form && app.element.contains?.(form) ? app.element : form;
    win.addEventListener("change", onEdit, sig);
    win.addEventListener("input", onEdit, sig);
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
    kit.keepScroll(app, root);
  } catch (err) {
    console.error(`${MODULE_ID} | failed to add the Mural section to the wall sheet`, err);
  }
}

async function confirmReset() {
  const D = globalThis.foundry?.applications?.api?.DialogV2;
  try {
    if (D?.confirm) return !!(await D.confirm({ window: { title: L("ResetTitle") }, content: `<p>${L("ResetWarning")}</p>`, rejectClose: false, modal: true }));
  } catch { /* fall through */ }
  return globalThis.confirm ? globalThis.confirm(L("ResetWarning")) : true;
}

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
/** Shared by the sheet and the preview window. A door's Fill defaults to 1: the wall round the doorway is solid. */
export function placementRows(f, fit, door) {
  return kit.rows.placement(`flags.${MODULE_ID}.mural.`, { ...f, fit }, { fits: [...FITS], defaults: { fillOpacity: door ? 1 : 0 }, text: placeText });
}

/** The kit's Reset: "" clears the field to its placeholder, undefined leaves the field alone. */
export function menuDefaultOf(el) {
  const key = String(el?.name ?? el?.getAttribute?.("name") ?? "").split(".").pop();
  if (key === "tint" || key === "fillColor") return LOOK_DEFAULTS[key];
  if (el?.type === "checkbox" || el?.tagName === "SELECT") return undefined;
  // A curved slider keeps its placeholder on the box beside the named field.
  const box = el?.closest?.(".pwm-wslide, .pwm-weighted-fields")?.querySelector?.(".pwm-wbox");
  return el?.hasAttribute?.("placeholder") || box?.placeholder ? "" : undefined;
}

export const FX_SHOWN = ["spin", "drift", "driftAngle", "pulse", "pulseSpeed", "pulseShape", "swirl", "swirlRadius", "swirlSpeed", "ripple", "rippleSize", "rippleSpeed", "rippleAngle", "rippleTint"];
/** Shared by the sheet and the preview window. */
export function motionRows(f, sw, units) {
  const row = kit.ui.row;
  return `
    ${kit.rows.fx(`flags.${MODULE_ID}.mural.`, f, { only: FX_SHOWN, text: fxText })}
    ${row(L("Sway"), L("SwayHint"), range(swayField("amount"), sw.amount, 0, 5, 0.1, 0, units))}
    ${row(L("SwaySpeed"), L("SwaySpeedHint"), range(swayField("speed"), sw.speed ?? (Number(sw.period) > 0 ? Math.round(100 / Number(sw.period)) / 100 : ""), 0.05, 2, 0.05, 0.25), { cls: "pwm-row-sub", attrs: { "data-pwm-needs": swayField("amount") } })}
    ${row(L("Gust"), L("GustHint"), range(swayField("gust"), sw.gust, 0, 1, 0.05, 0.5), { cls: "pwm-row-sub", attrs: { "data-pwm-needs": swayField("amount") } })}`;
}

/** An empty string makes the kit use its own text. */
function fxText(k) {
  const key = `PENUMBRA_MURALS.Sheet.Fx_${k}`;
  return game.i18n?.has?.(key) ? game.i18n.localize(key) : "";
}

export const _test = { readValues, KEYS, placeSection, DEFAULT_IMAGE };
export { L as localize, field as fieldName, esc, val };
