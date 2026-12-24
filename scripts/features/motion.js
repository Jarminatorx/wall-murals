import { MODULE_ID } from "../core/ids.js";
import { MOTION_DEFAULTS, MOTION_TYPES } from "../core/sway.js";
import { wallDocOf } from "../host/canvas.js";
import { saveMotion, clearMotion } from "../host/flags.js";
import { eachFrame } from "../host/ticker.js";
import { current } from "../murals/list.js";
import { motionsOf, moves, pose } from "../murals/motion.js";
import { quality } from "../murals/quality.js";

/** `stop` ends the motion while it runs. */
export const run = { stop: null, last: 0, ticks: 0 };
let onPosed = () => {};

export function tick() {
  const now = performance.now();
  if (now - run.last < quality().motionMs) return;
  run.last = now;
  const moving = current().filter(moves);
  if (!moving.length) { stopMoving(); return; }
  const at = Date.now();
  for (const entry of moving) pose(entry, at);
  run.ticks++;
  onPosed();
}

function stopMoving() {
  run.stop?.();
  run.stop = null;
}

/** Moves the murals for as long as the list holds one with a motion. */
export function followMotions() {
  if (current().some(moves)) run.stop ??= eachFrame("motion", tick);
  else stopMoving();
}

/** `posed` runs after each step of the murals that move. */
export function motion({ posed }) {
  onPosed = posed;
  return {
    id: "motion",
    hooks: {
      // Shadows held off screen catch up at once.
      canvasPan() { run.last = 0; },
      canvasTearDown: stopMoving
    },
    api: { motion: motionApi() },
    report: () => ({ motion: { running: !!run.stop, ticks: run.ticks } })
  };
}

/** For example: api.motion.start(wall, "sway", { amount: 1 }). */
function motionApi() {
  const start = async (wall, type, params = {}) => {
    const doc = wallDocOf(wall);
    if (!doc?.update || !MOTION_TYPES.includes(type)) throw new Error(`${MODULE_ID} | motion: unknown wall or type "${type}" (${MOTION_TYPES.join(", ")})`);
    return saveMotion(doc, type, { ...MOTION_DEFAULTS[type], ...params, epoch: Date.now() });
  };
  const stop = async (wall, type) => {
    const doc = wallDocOf(wall);
    if (!doc?.update) return;
    return clearMotion(doc, type);
  };
  const toggle = async (wall, type, params = {}) => (motionsOf(wallDocOf(wall))[type] ? stop(wall, type) : start(wall, type, params));
  return { start, stop, toggle, types: MOTION_TYPES, defaults: MOTION_DEFAULTS, of: wall => motionsOf(wallDocOf(wall)) };
}
