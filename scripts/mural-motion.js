/**
 * Wall motions, stored as flags[moduleId].motion = { <type>: { ...params, epoch } | null }. Each client works out the
 * position from its own clock, so nothing is saved or sent while a mural moves.
 */

export const MOTION_TYPES = ["sway"];
export const MOTION_DEFAULTS = {
  // amount: scene units the top leans; speed: swings per second; gust: 0 steady to 1 gusty.
  sway: { amount: 1, speed: 0.25, gust: 0.5 }
};

/** A wall document's active motions, with the defaults filled in. */
export function motionsOf(doc, moduleId) {
  const m = doc?.flags?.[moduleId]?.motion;
  if (!m || typeof m !== "object") return {};
  const out = {};
  for (const t of MOTION_TYPES) if (m[t] && typeof m[t] === "object") out[t] = { ...MOTION_DEFAULTS[t], ...withSpeed(m[t]) };
  return out;
}

const num = (v, d) => (v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
const seconds = (m, now) => (now - num(m.epoch, 0)) / 1000;

/** Older murals saved sway as `period`, seconds per swing. */
export function withSpeed(m) {
  if (!m || num(m.speed, null) !== null || num(m.period, null) === null) return m;
  const { period, ...rest } = m;
  return { ...rest, speed: 1 / Math.max(0.2, num(period, 4)) };
}

export const swaying = m => !!m && Math.abs(num(m.amount, 0)) > 1e-6;

/**
 * How far the mural's top leans (scene units, + towards end b) at `now` (ms), within ±amount. The gusts are sines at
 * unrelated rates, so the sum never settles into a visible repeat.
 */
export function swayOffset(m, now = Date.now(), phase = 0) {
  m = withSpeed(m);
  const amount = num(m.amount, 0), speed = Math.min(5, Math.max(0, num(m.speed, 0.25))), gust = Math.min(1, Math.max(0, num(m.gust, 0.5)));
  if (!amount) return 0;
  const t = seconds(m, now) * speed + phase, w = 2 * Math.PI;
  const swing = Math.sin(w * t);
  const gusts = 0.5 * Math.sin(w * 2.37 * t + 1.3) + 0.3 * Math.sin(w * 0.41 * t + 4.1) + 0.2 * Math.sin(w * 5.13 * t + 0.7);
  return amount * ((1 - 0.6 * gust) * swing + 0.6 * gust * gusts);
}

/** A steady phase (0–1) from an id, so neighbouring murals sway out of step. */
export function phaseOf(id) {
  let h = 7;
  for (const ch of String(id ?? "")) h = (h * 31 + ch.charCodeAt(0)) % 100003;
  return h / 100003;
}

/* -------------------------------------------- */
/*  API (macros)                                */
/* -------------------------------------------- */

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
