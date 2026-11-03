/**
 * Penumbra – Wall Murals: the mural sections of the Wall config sheet.
 *
 * Four groups, saved with the wall by core's form (fields named after the flags):
 * - Mural: Image (empty = no mural), Thickness, Height from image, Turn to face each light (heights: the wall's own);
 * - Mural Colour: Opacity (what the alpha stops) and Colour (flag `glass`: how much the RGB tints), on their own
 *   since 0.6.0 (a hidden `blend: 2` marks it; older murals show as blendFrom reads them), then Brightness,
 *   Saturation, Contrast;
 * - Mural Placement: Fit, Tile (flag `repeat`), Scale (X / Y, about the middle), Offset (X / Y), Fill (colour, opacity; Repeat
 *   off), and the card;
 * - Mural Motion: Sway.
 * Every change shows on the canvas at once (the module's live preview); closing without saving puts the wall's
 * own values back. Plain Foundry markup (fieldsets, form-groups), so it sits with core's rows and any module
 * that restyles the wall sheet (Slow Doors' panel kit).
 * A note shows while the wall still blocks light: Foundry then lights nothing behind it.
 */

import { MODULE_ID, LOOK_DEFAULTS, FITS, LOOK_VERSION, lookFrom } from "./mural-geometry.js";
import { drawCard, pixelsFor } from "./card-preview.js";

const L = k => game.i18n.localize(`PENUMBRA_MURALS.Sheet.${k}`);
const field = k => `flags.${MODULE_ID}.mural.${k}`;
const esc = v => String(v ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const val = v => (v === null || v === undefined ? "" : v);
/** The fields, in the order they're read back for the preview. */
const KEYS = ["image", "blend", "opacity", "thickness", "heightFromImage", "face", "glass", "brightness", "saturation", "contrast", "fit", "repeat", "scaleX", "scaleY", "offsetX", "offsetY", "rotation", "fillColor", "fillOpacity", "spin", "drift", "driftAngle"];
const TEXT = new Set(["image", "fit", "fillColor"]);
const BOOL = new Set(["repeat", "heightFromImage", "face"]);


function row(label, hint, control) {
  return `<div class="form-group"><label>${label}</label><div class="form-fields">${control}</div>${hint ? `<p class="hint">${hint}</p>` : ""}</div>`;
}

/**
 * A Placement row (0.10.1): the label (its hint as a tooltip with a (?)) and the controls, in the section's own
 * two-column grid, so labels sit close to their boxes and rows breathe.
 */
function prow(label, hint, control) {
  return `<div class="pwm-prow"><label${hint ? ` data-tooltip="${esc(hint)}"` : ""}>${label}${hint ? ` <i class="fa-regular fa-circle-question pwm-help"></i>` : ""}</label><div class="pwm-pfields">${control}</div></div>`;
}

/** The card's box: as tall as a wall this high (scene units), whatever the wall's own top (0.10.2). */
const CARD_BOX_HEIGHT = 20;

const CSS = `
.pwm-placement .pwm-place { display: grid; grid-template-columns: minmax(150px, 5fr) 7fr; gap: 10px; align-items: start; padding: 2px 0 4px; }
.pwm-placement .pwm-card { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.pwm-placement .pwm-card-canvas { display: block; max-width: 100%; align-self: center; image-rendering: pixelated; border-radius: 4px; cursor: grab; touch-action: none; }
.pwm-placement .pwm-card-canvas:active { cursor: grabbing; }
.pwm-placement .pwm-card-bar { display: flex; align-items: center; gap: 6px; }
.pwm-placement .pwm-card-bar button { flex: 0 0 auto; width: 28px; height: 26px; padding: 0; line-height: 1; margin: 0; }
.pwm-placement .pwm-card-size { margin-left: auto; font-size: var(--font-size-12, 12px); opacity: 0.75; white-space: nowrap; font-variant-numeric: tabular-nums; }
.pwm-placement .pwm-card-tip { margin: 0; font-size: var(--font-size-11, 11px); opacity: 0.55; line-height: 1.3; }
.pwm-placement .pwm-height-warning { margin: 0; font-size: var(--font-size-11, 11px); line-height: 1.3; color: var(--color-level-warning, #ee9b3a); }
:is(.pwm-placement, .pwm-motion) .pwm-pgrid { display: grid; grid-template-columns: max-content minmax(0, 1fr); column-gap: 10px; row-gap: var(--sd-row-gap, var(--pn-row-gap, 3px)); align-items: center; min-width: 0; }
:is(.pwm-placement, .pwm-motion) .pwm-prow, :is(.pwm-placement, .pwm-motion) .pwm-psub { display: contents; }
:is(.pwm-placement, .pwm-motion) .pwm-prow > label { white-space: nowrap; cursor: help; line-height: 22px; }
:is(.pwm-placement, .pwm-motion) .pwm-help { font-size: 0.8em; opacity: 0.55; margin-left: 2px; }
:is(.pwm-placement, .pwm-motion) .pwm-pfields { display: flex; align-items: center; gap: 6px; min-width: 0; min-height: 22px; }
:is(.pwm-placement, .pwm-motion) .pwm-pfields :is(input, select, button) { height: var(--sd-ctl-h, var(--pn-ctl-h, 22px)); }
:is(.pwm-placement, .pwm-motion) .pwm-pfields > select, :is(.pwm-placement, .pwm-motion) .pwm-pfields > color-picker, :is(.pwm-placement, .pwm-motion) .pwm-pfields > range-picker, :is(.pwm-placement, .pwm-motion) .pwm-pfields > input[type="range"] { flex: 1 1 auto; min-width: 0; }
.pwm-placement .pwm-pfields input[type="number"] { flex: 1 1 0; min-width: 0; width: 100%; text-align: center; }
.pwm-placement .pwm-axis { flex: 0 0 auto; opacity: 0.7; font-size: 0.9em; }
.pwm-placement .pwm-link { flex: 0 0 auto; width: 26px; height: 26px; padding: 0; margin: 0; line-height: 1; opacity: 0.45; }
.pwm-placement .pwm-link[aria-pressed="true"] { opacity: 1; }
:is(.pwm-placement, .pwm-motion) :is(.pwm-fill, .pwm-drift).pwm-off > .pwm-prow > * { opacity: 0.45; }
@container (max-width: 380px) { .pwm-placement .pwm-place { grid-template-columns: 1fr; } }
`;

function injectCSS() {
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

/** A slider with its number (Foundry's range-picker when there), blank = the default. */
function slider(key, value, min, max, step, dflt = LOOK_DEFAULTS[key] ?? 0) {
  const v = value === "" ? dflt : value;
  if (globalThis.customElements?.get?.("range-picker")) return `<range-picker name="${field(key)}" value="${esc(v)}" min="${min}" max="${max}" step="${step}"></range-picker>`;
  return `<input type="number" name="${field(key)}" value="${esc(value)}" min="${min}" max="${max}" step="${step}" placeholder="${esc(dflt)}">`;
}

/** A slider for any field name (Motion's sway lives in the motion flag), blank = `dflt`. */
function sliderNamed(name, value, min, max, step, dflt) {
  const v = value === "" || value === null || value === undefined ? dflt : value;
  if (globalThis.customElements?.get?.("range-picker")) return `<range-picker name="${name}" value="${esc(v)}" min="${min}" max="${max}" step="${step}"></range-picker>`;
  return `<input type="range" name="${name}" value="${esc(v)}" min="${min}" max="${max}" step="${step}">`;
}

/** Fill's colour: Foundry's color-picker when there, else the browser's. */
function colourControl(value) {
  if (globalThis.customElements?.get?.("color-picker")) return `<color-picker name="${field("fillColor")}" value="${esc(value)}"></color-picker>`;
  return `<input type="color" name="${field("fillColor")}" value="${esc(value)}">`;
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

/** The sections' current values (for the live preview), typed as the module reads them. */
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

/** Add the mural sections to a Wall config sheet (once per render). `preview(id, values | null)`: the live preview. */
export function addWallSection(app, element, { preview, sizeOf } = {}) {
  try {
    const doc = app?.document;
    if (!doc || !game.user?.isGM) return;
    const root = element instanceof HTMLElement ? element : element?.[0] ?? app.element;
    if (!root || root.querySelector("fieldset.pwm-mural")) return;
    const form = root.tagName === "FORM" ? root : root.querySelector("form") ?? root;
    const saved = doc.flags?.[MODULE_ID]?.mural ?? {};
    // An older mural: Opacity, Colour, Saturation and Contrast shown as 0.10.0 reads them (saving keeps the same light).
    const f = Number(saved.blend) >= LOOK_VERSION ? saved : (() => {
      const L = lookFrom(saved), r = v => Math.round(v * 1000) / 1000, out = { ...saved };
      for (const k of ["opacity", "glass", "saturation", "contrast"]) if (saved[k] != null && saved[k] !== "") out[k] = r(L[k]);
      return out;
    })();
    const isDoorWall = () => Number(form.querySelector('select[name="door"]')?.value ?? doc.door) > 0;
    const sw = doc.flags?.[MODULE_ID]?.motion?.sway ?? {};
    const units = esc(canvas?.scene?.grid?.units || "ft");
    injectCSS();
    const box = document.createElement("div");
    box.className = "pwm-sections";
    box.innerHTML = `
    <fieldset class="pwm-mural">
      <legend>${L("Legend")}</legend>
      ${row(L("Image"), Number(doc.door) > 0 ? `${L("ImageHint")} ${L("DoorImageHint")}` : L("ImageHint"), `${imageControl(val(f.image))}${Number(doc.door) > 0 ? `<button type="button" class="pwm-door-image" data-tooltip="${esc(L("UseDoorImage"))}" style="flex:0 0 auto;width:28px"><i class="fa-solid fa-door-closed"></i></button>` : ""}`)}
      <input type="hidden" name="${field("blend")}" value="${LOOK_VERSION}">
      ${row(`${L("Thickness")} <span class="units">(${units})</span>`, L("ThicknessHint"), `<input type="number" name="${field("thickness")}" value="${esc(val(f.thickness))}" min="0" step="0.5" placeholder="0">`)}
      ${row(L("HeightFromImage"), L("HeightFromImageHint"), `<input type="checkbox" name="${field("heightFromImage")}" ${f.heightFromImage === true ? "checked" : ""}>`)}
      ${row(L("Face"), L("FaceHint"), `<input type="checkbox" class="pwm-face" name="${field("face")}" ${f.face === true ? "checked" : ""}>`)}
      <p class="notes pwm-light-note" hidden><i class="fa-solid fa-circle-info"></i> ${L("LightNote")}</p>
    </fieldset>
    <fieldset class="pwm-colour">
      <legend>${L("ColourLegend")}</legend>
      ${row(L("Opacity"), L("OpacityHint"), slider("opacity", val(f.opacity), 0, 1, 0.05))}
      ${row(L("Glass"), L("GlassHint"), slider("glass", val(f.glass), 0, 1, 0.05))}
      ${row(L("Brightness"), L("BrightnessHint"), slider("brightness", val(f.brightness), 0, 2, 0.05))}
      ${row(L("Saturation"), L("SaturationHint"), slider("saturation", val(f.saturation), 0, 2, 0.05))}
      ${row(L("Contrast"), L("ContrastHint"), slider("contrast", val(f.contrast), 0, 2, 0.05))}
    </fieldset>
    <fieldset class="pwm-placement">
      <legend>${L("PlacementLegend")}</legend>
      <div class="pwm-place">
        <div class="pwm-card">
          <canvas class="pwm-card-canvas"></canvas>
          <div class="pwm-card-bar">
            <button type="button" class="pwm-popout" data-tooltip="${esc(L("PopOut"))}"><i class="fa-solid fa-up-right-from-square"></i></button>
            <button type="button" class="pwm-reset" data-tooltip="${esc(L("ResetPlacement"))}"><i class="fa-solid fa-arrow-rotate-left"></i></button>
            <span class="pwm-card-size"></span>
          </div>
          <p class="pwm-card-tip">${L("CardTip")}</p>
          <p class="pwm-height-warning" hidden></p>
        </div>
        <div class="pwm-pgrid">
          ${prow(L("Fit"), L("FitHint"), `<select name="${field("fit")}">${FITS.map(k => `<option value="${k}" ${(f.fit ?? "stretch") === k ? "selected" : ""}>${esc(L(`Fit_${k}`))}</option>`).join("")}</select>`)}
          ${prow(L("Repeat"), L("RepeatHint"), `<input type="checkbox" name="${field("repeat")}" ${f.repeat === true ? "checked" : ""}>`)}
          ${prow(L("Scale"), L("ScaleHint"), `${pair("scaleX", "scaleY", f, 0.05)}<button type="button" class="pwm-link" data-tooltip="${esc(L("LinkScale"))}" aria-pressed="${(f.scaleX ?? 1) === (f.scaleY ?? 1)}"><i class="fa-solid fa-link"></i></button>`)}
          ${prow(L("Offset"), L("OffsetHint"), pair("offsetX", "offsetY", f, 0.05))}
          ${prow(L("Rotation"), L("RotationHint"), slider("rotation", val(f.rotation), -180, 180, 1))}
          <div class="pwm-fill pwm-psub">
            ${prow(L("Fill"), L("FillHint"), colourControl(val(f.fillColor) || LOOK_DEFAULTS.fillColor))}
            ${prow(L("FillOpacity"), L("FillOpacityHint"), slider("fillOpacity", val(f.fillOpacity), 0, 1, 0.05, Number(doc.door) > 0 ? 1 : 0))}
          </div>
        </div>
      </div>
    </fieldset>
    <fieldset class="pwm-motion">
      <legend>${L("MotionLegend")}</legend>
      <div class="pwm-pgrid pwm-mgrid">
        ${prow(`${L("Sway")} <span class="units">(${units})</span>`, L("SwayHint"), sliderNamed(swayField("amount"), val(sw.amount), 0, 5, 0.1, 0))}
        ${prow(L("SwaySpeed"), L("SwaySpeedHint"), sliderNamed(swayField("speed"), val(sw.speed ?? (Number(sw.period) > 0 ? Math.round(100 / Number(sw.period)) / 100 : "")), 0.05, 2, 0.05, 0.25))}
        ${prow(L("Gust"), L("GustHint"), sliderNamed(swayField("gust"), val(sw.gust), 0, 1, 0.05, 0.5))}
        ${prow(`${L("Spin")} <span class="units">(°/s)</span>`, L("SpinHint"), slider("spin", val(f.spin), -90, 90, 0.5))}
        <div class="pwm-drift pwm-psub">
          ${prow(L("Drift"), L("DriftHint"), slider("drift", val(f.drift), 0, 2, 0.01))}
          ${prow(L("DriftAngle"), L("DriftAngleHint"), slider("driftAngle", val(f.driftAngle), 0, 360, 5))}
        </div>
      </div>
    </fieldset>`;
    const footer = form.querySelector(":scope > footer, .form-footer");
    const sections = [...box.children];
    if (footer) footer.before(...sections); else form.append(...sections);

    // The fallback browse button (no <file-picker> element).
    // A door: one click puts "@door" in the Image field (the door's own image, whatever it's changed to later).
    form.querySelector(".pwm-door-image")?.addEventListener("click", ev => {
      ev.preventDefault();
      const input = form.querySelector(`[name="${field("image")}"]`);
      input.value = "@door";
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
    const face = form.querySelector(".pwm-face");
    const lockFace = () => {
      if (!face) return;
      const locked = isDoorWall();
      face.disabled = locked;
      face.closest(".form-group")?.style.setProperty("opacity", locked ? "0.5" : "");
      face.closest(".form-group")?.setAttribute("data-tooltip", locked ? L("FaceDoorLocked") : "");
    };
    lockFace();
    form.querySelector('select[name="door"]')?.addEventListener("change", lockFace);

    // The note: an image is set and the wall still blocks light.
    const NONE = (CONST.EDGE_SENSE_TYPES ?? CONST.WALL_SENSE_TYPES ?? {}).NONE ?? 0;
    const note = form.querySelector(".pwm-light-note");
    const fillBox = form.querySelector(".pwm-fill"), repeatBox = form.querySelector(`[name="${field("repeat")}"]`);
    const sync = () => {
      // Fill is the wall outside the image: none with Repeat (the image covers the wall).
      const tiled = !!repeatBox?.checked;
      fillBox.classList.toggle("pwm-off", tiled);
      // Drift only moves an image that tiles (as Penumbra's gobos).
      form.querySelector(".pwm-drift")?.classList.toggle("pwm-off", !tiled);
      fillBox.querySelectorAll("input, color-picker, range-picker").forEach(el => { el.disabled = tiled; });
      const img = form.querySelector(`[name="${field("image")}"]`);
      const light = form.querySelector('[name="light"]');
      const blocks = Number(light ? light.value : doc.light) !== NONE;
      note.hidden = !(String(img?.value ?? "").trim() && blocks);
    };
    // The card: the mural as it stands on its wall (in the Placement group, and a bigger one popped out).
    const card = form.querySelector(".pwm-card-canvas"), sizeLabel = form.querySelector(".pwm-card-size");
    let pop = null, lastDraw = null;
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
    const drawCards = () => {
      const values = readValues(form);
      // The wall's heights as the sheet has them now (Wall Height's fields, before saving).
      const size = sizeOf?.(doc, { ...values, ...editedHeights(), door: isDoorWall() }) ?? { length: 0, height: 0, units: "" };
      // No top (an endless wall or doorway): the world's Mural height stands in. Say so.
      const warn = form.querySelector(".pwm-height-warning");
      const msg = size.endless === "door" ? L("DoorEndless") : size.endless === "wall" ? game.i18n.format("PENUMBRA_MURALS.Sheet.WallEndless", { height: size.height }) : "";
      if (warn && warn.textContent !== msg) { warn.textContent = msg; warn.hidden = !msg; }
      // "@door": the door's own image (core's door animation texture), as the shadows use it.
      const img = String(values.image ?? "").trim();
      const pixels = pixelsFor(img === "@door" ? String(doc.animation?.texture ?? "").trim() : img, drawCards);
      // Height from the image (0.8.0): the card as tall as the image is for the wall's length.
      if (values.heightFromImage && pixels && !isDoorWall() && size.length > 0) size.height = size.length * pixels.h / pixels.w;
      const fillDefault = isDoorWall() && (values.fillOpacity === null || values.fillOpacity === undefined) ? { fillOpacity: 1 } : {};
      const look = { ...values, ...fillDefault };
      // A fixed box (0.10.2): the card is the size a 20 ft wall of this length would be; the wall drawn in it to scale.
      lastDraw = { ...drawCard(card, { pixels, look, length: size.length, height: size.height, band: size.band, width: 260, maxHeight: 320, frame: 6, box: { length: size.length, height: CARD_BOX_HEIGHT } }), band: size.band };
      const r = v => Math.round(v * 10) / 10;
      sizeLabel.textContent = size.length > 0 ? `${r(size.length)} × ${r(size.height)} ${size.units ?? ""}`.trim() : "";
      if (pop?.isConnected) drawCard(pop.querySelector("canvas"), { pixels, look, length: size.length, height: size.height, band: size.band, width: 560, maxHeight: 520, frame: 10, box: { length: size.length, height: CARD_BOX_HEIGHT } });
    };
    // Reset Placement: Fit, Tile, Scale, Offset and Rotation back to the image as it is, on the whole wall.
    form.querySelector(".pwm-reset")?.addEventListener("click", ev => {
      ev.preventDefault();
      confirmReset().then(ok => { if (ok) setFields(form, { fit: "stretch", repeat: false, scaleX: "", scaleY: "", offsetX: "", offsetY: "", rotation: 0 }); });
    });
    form.querySelector(".pwm-popout")?.addEventListener("click", ev => {
      ev.preventDefault();
      if (pop?.isConnected) { pop.remove(); pop = null; return; }
      pop = popOut(`${L("CardTitle")}${doc.id ? ` (${doc.id})` : ""}`);
      drawCards();
    });
    // The wall itself changed (its heights saved, Slow Doors' door fields, which save at once): the card again.
    const wallHook = Hooks.on("updateWall", changed => { if (changed?.id === doc.id) requestAnimationFrame(drawCards); });
    // The card window goes with the sheet.
    const hookId = Hooks.on("closeWallConfig", closing => {
      if (closing !== app) return;
      pop?.remove(); pop = null;
      Hooks.off("closeWallConfig", hookId);
      Hooks.off("updateWall", wallHook);
    });

    // Live: every change to the mural's fields shows at once (at most once a frame), on the canvas and the card.
    let frame = 0;
    const onEdit = ev => {
      sync();
      // Any field of the sheet (the wall's heights, its door type…): the card follows at once.
      if (!ev?.target?.closest?.(".pwm-mural, .pwm-colour, .pwm-placement, .pwm-motion")) { requestAnimationFrame(drawCards); return; }
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; preview?.(doc.id, readValues(form)); drawCards(); });
    };
    const win = app.element && app.element !== form && app.element.contains?.(form) ? app.element : form;
    win.addEventListener("change", onEdit);
    win.addEventListener("input", onEdit);
    wireCard(form, card, () => lastDraw);
    sync();
    drawCards();
    app.setPosition?.({ height: "auto" });
  } catch (err) {
    console.error(`${MODULE_ID} | failed to add the mural sections to the wall sheet`, err);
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

/**
 * A small floating window for the bigger card (plain DOM: no Foundry window API needed): a title bar to drag
 * it by and a close button. Returns its element (removed to close it).
 */
function popOut(title) {
  const el = document.createElement("div");
  el.className = "pwm-card-window";
  Object.assign(el.style, {
    position: "fixed", left: "120px", top: "120px", zIndex: 1000, padding: "0 8px 8px", background: "var(--color-cool-5, #1f1f24)",
    border: "1px solid var(--color-border-dark, #000)", borderRadius: "6px", boxShadow: "0 4px 18px rgba(0,0,0,0.6)", color: "var(--color-text-light-1, #eee)"
  });
  el.innerHTML = `<header style="display:flex;align-items:center;gap:8px;cursor:move;padding:6px 0;user-select:none">
      <span style="flex:1;font-weight:bold">${esc(title)}</span>
      <a class="pwm-card-close" style="cursor:pointer" aria-label="Close"><i class="fa-solid fa-xmark"></i></a>
    </header><canvas style="display:block;image-rendering:pixelated"></canvas>`;
  el.querySelector(".pwm-card-close").addEventListener("click", () => el.remove());
  const head = el.querySelector("header");
  head.addEventListener("pointerdown", ev => {
    if (ev.target.closest(".pwm-card-close")) return;
    const sx = ev.clientX - el.offsetLeft, sy = ev.clientY - el.offsetTop;
    const move = e => { el.style.left = `${e.clientX - sx}px`; el.style.top = `${e.clientY - sy}px`; };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  });
  document.body.append(el);
  return el;
}

export const _test = { readValues, KEYS };
