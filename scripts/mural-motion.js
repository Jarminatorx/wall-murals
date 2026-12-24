import { MODULE_ID } from "./core/ids.js";
import { MOTION_DEFAULTS, MOTION_TYPES } from "./core/sway.js";
import { saveMotion, clearMotion } from "./host/flags.js";
import { motionsOf } from "./murals/motion.js";

const docOf = wall => wall?.document ?? wall;

/** For example: api.motion.start(wall, "sway", { amount: 1 }). */
export function motionApi() {
  const start = async (wall, type, params = {}) => {
    const doc = docOf(wall);
    if (!doc?.update || !MOTION_TYPES.includes(type)) throw new Error(`${MODULE_ID} | motion: unknown wall or type "${type}" (${MOTION_TYPES.join(", ")})`);
    return saveMotion(doc, type, { ...MOTION_DEFAULTS[type], ...params, epoch: Date.now() });
  };
  const stop = async (wall, type) => {
    const doc = docOf(wall);
    if (!doc?.update) return;
    return clearMotion(doc, type);
  };
  const toggle = async (wall, type, params = {}) => (motionsOf(docOf(wall))[type] ? stop(wall, type) : start(wall, type, params));
  return { start, stop, toggle, types: MOTION_TYPES, defaults: MOTION_DEFAULTS, of: wall => motionsOf(docOf(wall)) };
}
