/**
 * Penumbra – Wall Murals: the mural sections of the Wall config sheet.
 *
 * Four groups, saved with the wall by core's form (fields named after the flags):
 * - Mural: Image (empty = no mural), Thickness, Height;
 * - Mural Colour: Opacity (what the alpha stops) and Colour (flag `glass`: how much the RGB tints), on their own
 *   since 0.6.0 (a hidden `blend: 2` marks it; older murals show as blendFrom reads them), then Brightness,
 *   Saturation, Contrast;
 * - Mural Placement: Fit, Repeat, Scale (X / Y, about the middle), Offset (X / Y), Fill (colour, opacity; Repeat
 *   off), and the card;
 * - Mural Motion: Sway.
 * Every change shows on the canvas at once (the module's live preview); closing without saving puts the wall's
 * own values back. Plain Foundry markup (fieldsets, form-groups), so it sits with core's rows and any module
 * that restyles the wall sheet (Slow Doors' panel kit).
 * A note shows while the wall still blocks light: Foundry then lights nothing behind it.
 */

import { MODULE_ID, LOOK_DEFAULTS, FITS, blendFrom } from "./mural-geometry.js";
import { drawCard, pixelsFor } from "./card-preview.js";

const L = k => game.i18n.localize(`PENUMBRA_MURALS.Sheet.${k}`);
const field = k => `flags.${MODULE_ID}.mural.${k}`;
const esc = v => String(v ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const val = v => (v === null || v === undefined ? "" : v);
/** The fields, in the order they're read back for the preview. */
const KEYS = ["image", "blend", "opacity", "thickness", "height", "heightFromImage", "face", "glass", "shadowTint", "brightness", "saturation", "contrast", "fit", "repeat", "scaleX", "scaleY", "offsetX", "offsetY", "fillColor", "fillOpacity"];
const TEXT = new Set(["image", "fit", "fillColor"]);
const BOOL = new Set(["repeat", "heightFromImage", "face"]);

/**
 * The mural clipboard (0.8.0; this client, until reload): a whole mural (its flags and its sway), copied from a
 * sheet or a wall, pasted into a sheet (shown at once, saved with the sheet) or onto walls (api.paste).
 */
let clipboard = null;
export const copied = () => (clipboard ? structuredClone(clipboard) : null);
export function copyMural(data) { clipboard = data ? structuredClone(data) : null; return !!clipboard; }

function row(label, hint, control) {
  return `<div class="form-group"><label>${label}</label><div class="form-fields">${control}</div>${hint ? `<p class="hint">${hint}</p>` : ""}</div>`;
}

function imageControl(value) {
  if (globalThis.customElements?.get?.("file-picker")) return `<file-picker name="${field("image")}" type="image" value="${esc(value)}"></file-picker>`;
  return `<input type="text" name="${field("image")}" value="${esc(value)}"><button type="button" class="pwm-browse" data-tooltip="${esc(L("Browse"))}"><i class="fa-solid fa-file-import fa-fw"></i></button>`;
}

/** A slider with its number (Foundry's range-picker when there), blank = the default. */
function slider(key, value, min, max, step) {
  const v = value === "" ? LOOK_DEFAULTS[key] ?? 0 : value;
  if (globalThis.customElements?.get?.("range-picker")) return `<range-picker name="${field(key)}" value="${esc(v)}" min="${min}" max="${max}" step="${step}"></range-picker>`;
  return `<input type="number" name="${field(key)}" value="${esc(value)}" min="${min}" max="${max}" step="${step}" placeholder="${esc(LOOK_DEFAULTS[key] ?? 0)}">`;
}

/** Fill's colour: Foundry's color-picker when there, else the browser's. */
function colourControl(value) {
  if (globalThis.customElements?.get?.("color-picker")) return `<color-picker name="${field("fillColor")}" value="${esc(value)}"></color-picker>`;
  return `<input type="color" name="${field("fillColor")}" value="${esc(value)}">`;
}

/** Two number boxes on one row (X, Y), blank = the default. */
function pair(kx, ky, f, step) {
  const box = k => `<label class="pwm-axis">${k.endsWith("X") ? "X" : "Y"}</label><input type="number" name="${field(k)}" value="${esc(val(f[k]))}" step="${step}" placeholder="${esc(LOOK_DEFAULTS[k])}">`;
  return `${box(kx)}${box(ky)}`;
}

/** Sway's fields (mural-motion.js), saved in the wall's motion flag. */
const SWAY = ["amount", "period", "gust"];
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
    // A mural from before 0.6.0: its Opacity and Glass shown as they now read (saving keeps the same light).
    const f = Number(saved.blend) === 2 || (saved.opacity == null && saved.glass == null) ? saved
      : { ...saved, ...Object.fromEntries(Object.entries(blendFrom(saved)).map(([k, v]) => [k, Math.round(v * 1000) / 1000])) };
    const sw = doc.flags?.[MODULE_ID]?.motion?.sway ?? {};
    const units = esc(canvas?.scene?.grid?.units || "ft");
    const box = document.createElement("div");
    box.className = "pwm-sections";
    box.innerHTML = `
    <fieldset class="pwm-mural">
      <legend>${L("Legend")}</legend>
      ${row(L("Image"), Number(doc.door) > 0 ? `${L("ImageHint")} ${L("DoorImageHint")}` : L("ImageHint"), `${imageControl(val(f.image))}${Number(doc.door) > 0 ? `<button type="button" class="pwm-door-image" data-tooltip="${esc(L("UseDoorImage"))}" style="flex:0 0 auto;width:28px"><i class="fa-solid fa-door-closed"></i></button>` : ""}`)}
      <input type="hidden" name="${field("blend")}" value="2">
      ${row(`${L("Thickness")} <span class="units">(${units})</span>`, L("ThicknessHint"), `<input type="number" name="${field("thickness")}" value="${esc(val(f.thickness))}" min="0" step="0.5" placeholder="0">`)}
      ${row(`${L("Height")} <span class="units">(${units})</span>`, L("HeightHint"), `<input type="number" name="${field("height")}" value="${esc(val(f.height))}" min="0" step="1" placeholder="${esc(game.settings.get(MODULE_ID, "defaultHeight"))}">`)}
      ${row(L("HeightFromImage"), L("HeightFromImageHint"), `<input type="checkbox" name="${field("heightFromImage")}" ${f.heightFromImage === true ? "checked" : ""}>`)}
      ${row(L("Face"), L("FaceHint"), `<input type="checkbox" name="${field("face")}" ${f.face === true ? "checked" : ""}>`)}
      <div class="form-group pwm-clip"><label>${L("Clipboard")}</label><div class="form-fields">
        <button type="button" class="pwm-copy"><i class="fa-solid fa-copy"></i> ${L("Copy")}</button>
        <button type="button" class="pwm-paste"><i class="fa-solid fa-paste"></i> ${L("Paste")}</button>
      </div><p class="hint">${L("ClipboardHint")}</p></div>
      <p class="notes pwm-light-note" hidden><i class="fa-solid fa-circle-info"></i> ${L("LightNote")}</p>
    </fieldset>
    <fieldset class="pwm-colour">
      <legend>${L("ColourLegend")}</legend>
      ${row(L("Opacity"), L("OpacityHint"), slider("opacity", val(f.opacity), 0, 2, 0.05))}
      ${row(L("Glass"), L("GlassHint"), slider("glass", val(f.glass), 0, 1, 0.05))}
      ${row(L("ShadowTint"), L("ShadowTintHint"), slider("shadowTint", val(f.shadowTint), 0, 1, 0.05))}
      ${row(L("Brightness"), L("BrightnessHint"), slider("brightness", val(f.brightness), 0, 2, 0.05))}
      ${row(L("Saturation"), L("SaturationHint"), slider("saturation", val(f.saturation), -1, 1, 0.05))}
      ${row(L("Contrast"), L("ContrastHint"), slider("contrast", val(f.contrast), -1, 1, 0.05))}
    </fieldset>
    <fieldset class="pwm-placement">
      <legend>${L("PlacementLegend")}</legend>
      ${row(L("Fit"), L("FitHint"), `<select name="${field("fit")}">${FITS.map(k => `<option value="${k}" ${(f.fit ?? "stretch") === k ? "selected" : ""}>${esc(L(`Fit_${k}`))}</option>`).join("")}</select>`)}
      ${row(L("Repeat"), L("RepeatHint"), `<input type="checkbox" name="${field("repeat")}" ${f.repeat === true ? "checked" : ""}>`)}
      ${row(L("Scale"), L("ScaleHint"), pair("scaleX", "scaleY", f, 0.05))}
      ${row(L("Offset"), L("OffsetHint"), pair("offsetX", "offsetY", f, 0.05))}
      <div class="pwm-fill">
        ${row(L("Fill"), L("FillHint"), colourControl(val(f.fillColor) || LOOK_DEFAULTS.fillColor))}
        ${row(L("FillOpacity"), L("FillOpacityHint"), slider("fillOpacity", val(f.fillOpacity), 0, 1, 0.05))}
      </div>
      <div class="pwm-card" style="display:flex;align-items:flex-start;gap:6px;margin:4px 0 2px">
        <canvas class="pwm-card-canvas" style="border:1px solid var(--color-border-dark, #111);image-rendering:pixelated;max-width:100%"></canvas>
        <div style="display:flex;flex-direction:column;gap:2px;min-width:0">
          <button type="button" class="pwm-popout" data-tooltip="${esc(L("PopOut"))}" style="flex:0 0 auto;width:28px;height:24px;padding:0;line-height:1"><i class="fa-solid fa-up-right-from-square"></i></button>
          <span class="pwm-card-size hint" style="font-size:var(--font-size-11, 11px);white-space:nowrap"></span>
        </div>
      </div>
    </fieldset>
    <fieldset class="pwm-motion">
      <legend>${L("MotionLegend")}</legend>
      ${row(`${L("Sway")} <span class="units">(${units})</span>`, L("SwayHint"), `<input type="number" name="${swayField("amount")}" value="${esc(val(sw.amount))}" min="0" step="0.1" placeholder="0">`)}
      ${row(`${L("Period")} <span class="units">(s)</span>`, L("PeriodHint"), `<input type="number" name="${swayField("period")}" value="${esc(val(sw.period))}" min="0.2" step="0.1" placeholder="4">`)}
      ${row(L("Gust"), L("GustHint"), `<input type="number" name="${swayField("gust")}" value="${esc(val(sw.gust))}" min="0" max="1" step="0.05" placeholder="0.5">`)}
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

    // Copy / paste (0.8.0): the whole mural, as the sheet shows it now (unsaved changes too).
    const doors = Number(doc.door) > 0;
    form.querySelector(".pwm-copy")?.addEventListener("click", ev => {
      ev.preventDefault();
      const { motion, ...mural } = readValues(form);
      copyMural({ mural, motion });
      globalThis.ui?.notifications?.info?.(L("Copied"));
    });
    form.querySelector(".pwm-paste")?.addEventListener("click", ev => {
      ev.preventDefault();
      const data = copied();
      if (!data) return globalThis.ui?.notifications?.warn?.(L("NothingCopied"));
      // "@door" means this wall's own door image: on a plain wall there's none, so it's left as it is.
      const mural = { ...data.mural };
      if (mural.image === "@door" && !doors) delete mural.image;
      fillForm(form, mural, data.motion?.sway ?? {});
      globalThis.ui?.notifications?.info?.(L("Pasted"));
    });

    // The note: an image is set and the wall still blocks light.
    const NONE = (CONST.EDGE_SENSE_TYPES ?? CONST.WALL_SENSE_TYPES ?? {}).NONE ?? 0;
    const note = form.querySelector(".pwm-light-note");
    const fillBox = form.querySelector(".pwm-fill"), repeatBox = form.querySelector(`[name="${field("repeat")}"]`);
    const sync = () => {
      // Fill is the wall outside the image: none with Repeat (the image covers the wall).
      const tiled = !!repeatBox?.checked;
      fillBox.style.opacity = tiled ? "0.5" : "";
      fillBox.querySelectorAll("input, color-picker, range-picker").forEach(el => { el.disabled = tiled; });
      const img = form.querySelector(`[name="${field("image")}"]`);
      const light = form.querySelector('[name="light"]');
      const blocks = Number(light ? light.value : doc.light) !== NONE;
      note.hidden = !(String(img?.value ?? "").trim() && blocks);
    };
    // The card: the mural as it stands on its wall (in the Placement group, and a bigger one popped out).
    const card = form.querySelector(".pwm-card-canvas"), sizeLabel = form.querySelector(".pwm-card-size");
    let pop = null;
    const drawCards = () => {
      const values = readValues(form);
      const size = sizeOf?.(doc, values) ?? { length: 0, height: 0, units: "" };
      // "@door": the door's own image (core's door animation texture), as the shadows use it.
      const img = String(values.image ?? "").trim();
      const pixels = pixelsFor(img === "@door" ? String(doc.animation?.texture ?? "").trim() : img, drawCards);
      // Height from the image (0.8.0): the card as tall as the image is for the wall's length.
      if (values.heightFromImage && pixels && !doors && size.length > 0) size.height = size.length * pixels.h / pixels.w;
      drawCard(card, { pixels, look: values, length: size.length, height: size.height, width: 220, maxHeight: 110 });
      const r = v => Math.round(v * 10) / 10;
      sizeLabel.textContent = size.length > 0 ? `${r(size.length)} × ${r(size.height)} ${size.units ?? ""}`.trim() : "";
      if (pop?.isConnected) drawCard(pop.querySelector("canvas"), { pixels, look: values, length: size.length, height: size.height, width: 560, maxHeight: 420 });
    };
    form.querySelector(".pwm-popout")?.addEventListener("click", ev => {
      ev.preventDefault();
      if (pop?.isConnected) { pop.remove(); pop = null; return; }
      pop = popOut(`${L("CardTitle")}${doc.id ? ` (${doc.id})` : ""}`);
      drawCards();
    });
    // The card window goes with the sheet.
    const hookId = Hooks.on("closeWallConfig", closing => {
      if (closing !== app) return;
      pop?.remove(); pop = null;
      Hooks.off("closeWallConfig", hookId);
    });

    // Live: every change to the mural's fields shows at once (at most once a frame), on the canvas and the card.
    let frame = 0;
    const onEdit = ev => {
      sync();
      if (!ev?.target?.closest?.(".pwm-mural, .pwm-colour, .pwm-placement, .pwm-motion")) return;
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; preview?.(doc.id, readValues(form)); drawCards(); });
    };
    form.addEventListener("change", onEdit);
    form.addEventListener("input", onEdit);
    sync();
    drawCards();
    app.setPosition?.({ height: "auto" });
  } catch (err) {
    console.error(`${MODULE_ID} | failed to add the mural sections to the wall sheet`, err);
  }
}

/** Put a mural's values into the sheet's fields (blank where it has none) and show them at once. */
function fillForm(form, mural, sway) {
  const set = (name, v) => {
    const el = form.querySelector(`[name="${name}"]`);
    if (!el) return;
    if (el.type === "checkbox") el.checked = v === true;
    else el.value = v === null || v === undefined ? "" : String(v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  for (const k of KEYS) if (k !== "blend") set(field(k), mural[k]);
  for (const k of SWAY) set(swayField(k), sway?.[k]);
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

export const _test = { readValues, KEYS, fillForm };
