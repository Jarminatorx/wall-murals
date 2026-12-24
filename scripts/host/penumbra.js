// Asked for at each call: Penumbra attaches its api at init, and this module may load first.
const penumbra = () => game.modules.get("penumbra").api;

/** A light as its shadows use it: { type, x, y, z, floor, radius, direction, bulb }; null for Foundry's scene-wide light. */
export const readLight = source => penumbra().readLight(source);

/** 1 (Lowest) to 5. */
export const qualityLevel = () => penumbra().qualityLevel();

export const onQualityChanged = listener => Hooks.on("penumbraQuality", listener);

/** Penumbra draws what shadeOf(source) answers into each light. Returns the function that says a light's answer is new. */
export function shadeLights(moduleId, shadeOf) {
  let shade = null;
  Hooks.once("setup", () => { shade = penumbra().provideShade(moduleId, shadeOf); });
  return source => shade.changed(source);
}
