import { DOOR_IMAGE, MODULE_ID } from "../../core/ids.js";
import { isBaseAlone } from "../../core/picture.js";
import { EYE_IMAGE } from "../../features/eye-shadow/index.js";
import { imageFor } from "../../murals/images/copies.js";
import { quality } from "../../murals/quality.js";
import { kit } from "../panel.js";
import { fieldOf, lightField } from "./form.js";

export const DEFAULT_IMAGE = `modules/${MODULE_ID}/assets/stained-glass.webp`;

/**
 * The first image takes about a second to prepare, so a window opened on a wall with no mural starts the default one, at
 * the light's size and at sight's.
 */
export function readyDefaultImage() {
  requestIdleCallback(() => {
    imageFor(DEFAULT_IMAGE, quality().image);
    imageFor(DEFAULT_IMAGE, EYE_IMAGE);
  }, { timeout: 1500 });
}

/** The mural casts the shadow itself, so turning it on lets light through the wall, and turning it off puts Light back. */
function lightFollower(form) {
  const { NONE, NORMAL } = CONST.EDGE_SENSE_TYPES, light = lightField(form);
  let before = null;
  return on => {
    const open = Number(light.value) === NONE;
    if (on === open) return;
    if (on) before = light.value;
    kit.setFieldValue(light, String(on ? NONE : before ?? NORMAL));
  };
}

/** Wires the Mural tick, the door-image button, and the first image picked for a wall, which turns the mural on. */
export function wireTurnOn({ form, section, card }) {
  const tick = fieldOf(section, "enabled"), image = fieldOf(section, "image");
  const hasImage = () => !!String(image.value ?? "").trim(), baseTransparency = fieldOf(section, "baseTransparency");
  const baseAlone = () => isBaseAlone({ image: String(image.value ?? ""), baseTransparency: baseTransparency.value }), followLight = lightFollower(form);
  let had = hasImage();
  tick.addEventListener("change", () => {
    if (tick.checked && !hasImage() && !baseAlone()) card.set({ image: DEFAULT_IMAGE });
    followLight(tick.checked);
  });
  section.querySelector(".wm-door-image")?.addEventListener("click", () => card.set({ image: DOOR_IMAGE }));
  section.addEventListener("change", () => {
    const has = hasImage(), first = has && !had;
    had = has;
    if (first && !tick.checked) tick.click();
  });
}
