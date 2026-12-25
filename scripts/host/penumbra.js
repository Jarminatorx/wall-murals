// Asked for at each call: Penumbra attaches its api at init, and this module may load first.
const penumbra = () => game.modules.get("penumbra").api;

/** A light as its shadows use it: { type, x, y, z, floor, radius, direction, bulb }; null for Foundry's scene-wide light. */
export const readLight = source => penumbra().readLight(source);

/** 1 (Lowest) to 5. */
export const qualityLevel = () => penumbra().qualityLevel();

export const QUALITY_CHANGED = "penumbraQuality";

/** From `setup` on, Penumbra draws what shadeOf(source) answers into each light. `changed(source)` of the result says a light's answer is new. */
export const provideShade = (moduleId, shadeOf) => penumbra().provideShade(moduleId, shadeOf);
