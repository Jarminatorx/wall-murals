import { MOTION_DEFAULTS, MOTION_TYPES, withSpeed } from "./core/sway.js";

/** A wall document's active motions, with the defaults filled in. */
export function motionsOf(doc, moduleId) {
  const m = doc?.flags?.[moduleId]?.motion;
  if (!m || typeof m !== "object") return {};
  const out = {};
  for (const t of MOTION_TYPES) if (m[t] && typeof m[t] === "object") out[t] = { ...MOTION_DEFAULTS[t], ...withSpeed(m[t]) };
  return out;
}

const docOf = wall => wall?.document ?? wall;

/** For example: api.motion.start(wall, "sway", { amount: 1 }). */
export function motionApi(moduleId) {
  const start = async (wall, type, params = {}) => {
    const doc = docOf(wall);
    if (!doc?.update || !MOTION_TYPES.includes(type)) throw new Error(`${moduleId} | motion: unknown wall or type "${type}" (${MOTION_TYPES.join(", ")})`);
    return doc.update({ [`flags.${moduleId}.motion.${type}`]: { ...MOTION_DEFAULTS[type], ...params, epoch: Date.now() } });
  };
  const stop = async (wall, type) => {
    const doc = docOf(wall);
    if (!doc?.update) return;
    if (!type) return doc.update({ [`flags.${moduleId}.motion`]: null });
    return doc.update({ [`flags.${moduleId}.motion.${type}`]: null });
  };
  const toggle = async (wall, type, params = {}) => (motionsOf(docOf(wall), moduleId)[type] ? stop(wall, type) : start(wall, type, params));
  return { start, stop, toggle, types: MOTION_TYPES, defaults: MOTION_DEFAULTS, of: wall => motionsOf(docOf(wall), moduleId) };
}
