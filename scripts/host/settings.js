import { MODULE_ID } from "../core/ids.js";

function refreshVision() {
  if (canvas.ready) canvas.perception.update({ refreshVision: true });
}

const setting = key => () => game.settings.get(MODULE_ID, key);

/** How tall a mural stands on a wall with no top, in scene units. */
export const muralHeight = setting("defaultHeight");
export const eyeShadowOn = setting("eyeShadow");
/** The Frost × density above which glass hides what is beyond it from tokens and fog. */
export const frostHides = setting("frostHides");
/** The height of a lamp that stands on its floor, in scene units. */
export const floorLampHeight = setting("floorLampHeight");

/** In the order Game Settings lists them. `redraw` runs when a setting the murals' shapes depend on changes. */
export function registerSettings({ redraw }) {
  const register = (key, label, options) => game.settings.register(MODULE_ID, key, {
    name: `PENUMBRA_MURALS.${label}.Name`, hint: `PENUMBRA_MURALS.${label}.Hint`, config: true, ...options
  });
  register("defaultHeight", "DefaultHeight", { scope: "world", type: Number, default: 20, range: { min: 1, max: 100, step: 1 }, onChange: redraw });
  register("eyeShadow", "EyeShadow", { scope: "client", type: Boolean, default: true });
  register("frostHides", "FrostHides", { scope: "world", type: Number, default: 0.3, range: { min: 0, max: 1, step: 0.05 }, onChange: refreshVision });
  register("floorLampHeight", "FloorLampHeight", { scope: "world", type: Number, default: 10, range: { min: 1, max: 30, step: 0.5 }, onChange: redraw });
}
