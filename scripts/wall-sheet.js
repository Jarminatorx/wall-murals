/**
 * Penumbra – Wall Murals: the mural sections of the Wall config sheet.
 *
 * Three groups, saved with the wall by core's form (fields named after the flags):
 * - Mural: Image (empty = no mural), Opacity, Thickness, Height;
 * - Mural Colour: Glass, Brightness, Saturation, Contrast (the colour that passes through);
 * - Mural Placement: Repeat, Scale (X / Y), Offset (X / Y).
 * Every change shows on the canvas at once (the module's live preview); closing without saving puts the wall's
 * own values back. Plain Foundry markup (fieldsets, form-groups), so it sits with core's rows and any module
 * that restyles the wall sheet (Slow Doors' panel kit).
 * A note shows while the wall still blocks light: Foundry then lights nothing behind it.
 */

import { MODULE_ID, LOOK_DEFAULTS } from "./mural-geometry.js";

const L = k => game.i18n.localize(`PENUMBRA_MURALS.Sheet.${k}`);
const field = k => `flags.${MODULE_ID}.mural.${k}`;
const esc = v => String(v ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const val = v => (v === null || v === undefined ? "" : v);
/** The fields, in the order they're read back for the preview. */
const KEYS = ["image", "opacity", "thickness", "height", "glass", "brightness", "saturation", "contrast", "repeat", "scaleX", "scaleY", "offsetX", "offsetY"];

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

/** Two number boxes on one row (X, Y), blank = the default. */
function pair(kx, ky, f, step) {
  const box = k => `<label class="pwm-axis">${k.endsWith("X") ? "X" : "Y"}</label><input type="number" name="${field(k)}" value="${esc(val(f[k]))}" step="${step}" placeholder="${esc(LOOK_DEFAULTS[k])}">`;
  return `${box(kx)}${box(ky)}`;
}

/** The sections' current values (for the live preview), typed as the module reads them. */
function readValues(form) {
  const out = {};
  for (const k of KEYS) {
    const el = form.querySelector(`[name="${field(k)}"]`);
    if (!el) continue;
    if (k === "repeat") out[k] = !!el.checked;
    else if (k === "image") out[k] = String(el.value ?? "");
    else out[k] = el.value === "" || el.value === null || el.value === undefined ? null : Number(el.value);
  }
  return out;
}

/** Add the mural sections to a Wall config sheet (once per render). `preview(id, values | null)`: the live preview. */
export function addWallSection(app, element, { preview } = {}) {
  try {
    const doc = app?.document;
    if (!doc || !game.user?.isGM) return;
    const root = element instanceof HTMLElement ? element : element?.[0] ?? app.element;
    if (!root || root.querySelector("fieldset.pwm-mural")) return;
    const form = root.tagName === "FORM" ? root : root.querySelector("form") ?? root;
    const f = doc.flags?.[MODULE_ID]?.mural ?? {};
    const units = esc(canvas?.scene?.grid?.units || "ft");
    const box = document.createElement("div");
    box.className = "pwm-sections";
    box.innerHTML = `
    <fieldset class="pwm-mural">
      <legend>${L("Legend")}</legend>
      ${row(L("Image"), L("ImageHint"), imageControl(val(f.image)))}
      ${row(L("Opacity"), L("OpacityHint"), slider("opacity", val(f.opacity), 0, 2, 0.05))}
      ${row(`${L("Thickness")} <span class="units">(${units})</span>`, L("ThicknessHint"), `<input type="number" name="${field("thickness")}" value="${esc(val(f.thickness))}" min="0" step="0.5" placeholder="0">`)}
      ${row(`${L("Height")} <span class="units">(${units})</span>`, L("HeightHint"), `<input type="number" name="${field("height")}" value="${esc(val(f.height))}" min="0" step="1" placeholder="${esc(game.settings.get(MODULE_ID, "defaultHeight"))}">`)}
      <p class="notes pwm-light-note" hidden><i class="fa-solid fa-circle-info"></i> ${L("LightNote")}</p>
    </fieldset>
    <fieldset class="pwm-colour">
      <legend>${L("ColourLegend")}</legend>
      ${row(L("Glass"), L("GlassHint"), slider("glass", val(f.glass), 0, 1, 0.05))}
      ${row(L("Brightness"), L("BrightnessHint"), slider("brightness", val(f.brightness), 0, 2, 0.05))}
      ${row(L("Saturation"), L("SaturationHint"), slider("saturation", val(f.saturation), -1, 1, 0.05))}
      ${row(L("Contrast"), L("ContrastHint"), slider("contrast", val(f.contrast), -1, 1, 0.05))}
    </fieldset>
    <fieldset class="pwm-placement">
      <legend>${L("PlacementLegend")}</legend>
      ${row(L("Repeat"), L("RepeatHint"), `<input type="checkbox" name="${field("repeat")}" ${f.repeat === true ? "checked" : ""}>`)}
      ${row(L("Scale"), L("ScaleHint"), pair("scaleX", "scaleY", f, 0.05))}
      ${row(L("Offset"), L("OffsetHint"), pair("offsetX", "offsetY", f, 0.05))}
    </fieldset>`;
    const footer = form.querySelector(":scope > footer, .form-footer");
    const sections = [...box.children];
    if (footer) footer.before(...sections); else form.append(...sections);

    // The fallback browse button (no <file-picker> element).
    form.querySelector(".pwm-browse")?.addEventListener("click", ev => {
      ev.preventDefault();
      const input = form.querySelector(`[name="${field("image")}"]`);
      const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
      new FP({ type: "image", current: input.value, callback: p => { input.value = p; input.dispatchEvent(new Event("change", { bubbles: true })); } }).render(true);
    });

    // The note: an image is set and the wall still blocks light.
    const NONE = (CONST.EDGE_SENSE_TYPES ?? CONST.WALL_SENSE_TYPES ?? {}).NONE ?? 0;
    const note = form.querySelector(".pwm-light-note");
    const sync = () => {
      const img = form.querySelector(`[name="${field("image")}"]`);
      const light = form.querySelector('[name="light"]');
      const blocks = Number(light ? light.value : doc.light) !== NONE;
      note.hidden = !(String(img?.value ?? "").trim() && blocks);
    };
    // Live: every change to the mural's fields shows at once (at most once a frame).
    let frame = 0;
    const onEdit = ev => {
      sync();
      if (!preview || !ev?.target?.closest?.(".pwm-mural, .pwm-colour, .pwm-placement")) return;
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; preview(doc.id, readValues(form)); });
    };
    form.addEventListener("change", onEdit);
    form.addEventListener("input", onEdit);
    sync();
    app.setPosition?.({ height: "auto" });
  } catch (err) {
    console.error(`${MODULE_ID} | failed to add the mural sections to the wall sheet`, err);
  }
}

export const _test = { readValues, KEYS };
