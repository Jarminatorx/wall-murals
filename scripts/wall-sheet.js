/**
 * Penumbra – Wall Murals: the Mural section of the Wall config sheet.
 *
 * Image (empty = no mural), Glass, Thickness and Height, saved with the wall
 * by core's form (fields named after the flags). Plain Foundry markup
 * (fieldset, form-groups), so it sits with core's rows and any module that
 * restyles the wall sheet (Slow Doors' panel kit).
 * A note shows while the wall still blocks light: Foundry then lights nothing
 * behind it, so the image's shadow can't show.
 */

import { MODULE_ID } from "./mural-geometry.js";

const L = k => game.i18n.localize(`PENUMBRA_MURALS.Sheet.${k}`);
const field = k => `flags.${MODULE_ID}.mural.${k}`;
const esc = v => String(v ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const val = v => (v === null || v === undefined ? "" : v);

function row(label, hint, control) {
  return `<div class="form-group"><label>${label}</label><div class="form-fields">${control}</div>${hint ? `<p class="hint">${hint}</p>` : ""}</div>`;
}

function imageControl(value) {
  if (globalThis.customElements?.get?.("file-picker")) return `<file-picker name="${field("image")}" type="image" value="${esc(value)}"></file-picker>`;
  return `<input type="text" name="${field("image")}" value="${esc(value)}"><button type="button" class="pwm-browse" data-tooltip="${esc(L("Browse"))}"><i class="fa-solid fa-file-import fa-fw"></i></button>`;
}

function glassControl(value) {
  if (globalThis.customElements?.get?.("range-picker")) return `<range-picker name="${field("glass")}" value="${esc(value === "" ? 0 : value)}" min="0" max="1" step="0.05"></range-picker>`;
  return `<input type="number" name="${field("glass")}" value="${esc(value)}" min="0" max="1" step="0.05" placeholder="0">`;
}

/** Add the Mural section to a Wall config sheet (once per render). */
export function addWallSection(app, element) {
  try {
    const doc = app?.document;
    if (!doc || !game.user?.isGM) return;
    const root = element instanceof HTMLElement ? element : element?.[0] ?? app.element;
    if (!root || root.querySelector("fieldset.pwm-mural")) return;
    const form = root.tagName === "FORM" ? root : root.querySelector("form") ?? root;
    const f = doc.flags?.[MODULE_ID]?.mural ?? {};
    const units = canvas?.scene?.grid?.units || "ft";
    const fs = document.createElement("fieldset");
    fs.className = "pwm-mural";
    fs.innerHTML = `<legend>${L("Legend")}</legend>
      ${row(L("Image"), L("ImageHint"), imageControl(val(f.image)))}
      ${row(L("Glass"), L("GlassHint"), glassControl(val(f.glass)))}
      ${row(`${L("Thickness")} <span class="units">(${esc(units)})</span>`, L("ThicknessHint"), `<input type="number" name="${field("thickness")}" value="${esc(val(f.thickness))}" min="0" step="0.5" placeholder="0">`)}
      ${row(`${L("Height")} <span class="units">(${esc(units)})</span>`, L("HeightHint"), `<input type="number" name="${field("height")}" value="${esc(val(f.height))}" min="0" step="1" placeholder="${esc(game.settings.get(MODULE_ID, "defaultHeight"))}">`)}
      <p class="notes pwm-light-note" hidden><i class="fa-solid fa-circle-info"></i> ${L("LightNote")}</p>`;
    const footer = form.querySelector(":scope > footer, .form-footer");
    if (footer) footer.before(fs); else form.append(fs);

    // The fallback browse button (no <file-picker> element).
    fs.querySelector(".pwm-browse")?.addEventListener("click", ev => {
      ev.preventDefault();
      const input = fs.querySelector(`[name="${field("image")}"]`);
      const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
      new FP({ type: "image", current: input.value, callback: p => { input.value = p; input.dispatchEvent(new Event("change", { bubbles: true })); } }).render(true);
    });

    // The note: an image is set and the wall still blocks light.
    const NONE = (CONST.EDGE_SENSE_TYPES ?? CONST.WALL_SENSE_TYPES ?? {}).NONE ?? 0;
    const note = fs.querySelector(".pwm-light-note");
    const sync = () => {
      const img = fs.querySelector(`[name="${field("image")}"]`);
      const light = form.querySelector('[name="light"]');
      const blocks = Number(light ? light.value : doc.light) !== NONE;
      note.hidden = !(String(img?.value ?? "").trim() && blocks);
    };
    form.addEventListener("change", sync);
    form.addEventListener("input", sync);
    sync();
    app.setPosition?.({ height: "auto" });
  } catch (err) {
    console.error(`${MODULE_ID} | failed to add the Mural section to the wall sheet`, err);
  }
}
