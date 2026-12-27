// The window keeps no values. Its panel mirrors the wall window's fields, and each change goes there as if made there.

import { DOOR_IMAGE } from "../../core/ids.js";
import { LOOK_DEFAULTS } from "../../core/look/look.js";
import { kit } from "../panel.js";
import { alphaRows, colourRows, imageRow, motionRows, placementRows } from "../rows.js";
import { text } from "../text.js";
import { hideUnused } from "../wall-section/relevance.js";
import { rounded } from "./figures.js";

const COLOUR_GROUP = "wm:pv:colour";
const ALPHA_GROUP = "wm:pv:alpha";

export function panel(ctl) {
  const values = ctl.values(), { door } = values;
  const group = (key, title, rows, options) => kit.ui.sub(key, text(title), rows, options);
  return `
    ${imageRow(values, door)}
    ${group("wm:pv:placement", "PlacementLegend", placementRows(values, door))}
    ${group("wm:pv:motion", "MotionLegend", motionRows(values, values.motion.sway))}
    ${group(COLOUR_GROUP, "ColourLegend", colourRows(values), { note: " " })}
    ${group(ALPHA_GROUP, "AlphaLegend", alphaRows(values), { note: " " })}
    <p class="wm-panel-note">${kit.escapeHtml(text("PreviewNote"))}</p>`;
}

export function panelWired(root, ctl) {
  root.querySelector(".wm-door-image")?.addEventListener("click", () => ctl.set({ image: DOOR_IMAGE }));
}

const colourNote = v => [
  `${text("ColourGain")} ${rounded(v.colourGain ?? LOOK_DEFAULTS.colourGain)}`,
  `${text("Tint")} ${v.tint || LOOK_DEFAULTS.tint}`,
  v.colourInvert && text("ColourInvert")
];

const alphaNote = v => [
  `${text("AlphaLift")} ${rounded(v.alphaLift ?? LOOK_DEFAULTS.alphaLift)}`,
  `${text("AlphaGain")} ${rounded(v.alphaGain ?? LOOK_DEFAULTS.alphaGain)}`,
  (v.alphaGamma ?? 1) !== 1 && `${text("AlphaGamma")} ${rounded(v.alphaGamma)}`,
  v.alphaInvert && text("AlphaInvert")
];

/** A folded group's title line shows its values. */
export function panelRefresh(root, ctl) {
  const values = ctl.values();
  hideUnused(root, values);
  for (const [key, parts] of [[COLOUR_GROUP, colourNote(values)], [ALPHA_GROUP, alphaNote(values)]]) {
    root.querySelector(`[data-wm-key="${key}"] .wm-sub-note`).textContent = parts.filter(Boolean).join(" · ");
  }
}
