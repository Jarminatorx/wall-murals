/**
 * Motions for murals, written the way Penumbra's motion.js writes them, so they fold into it later: one
 * small flag, each client's own clock, nothing saved while it moves (no network traffic; every client sees
 * the same thing).
 *
 * flags[MODULE_ID].motion = { <type>: { ...params, epoch } | null, ... }   (on the mural's Wall)
 *   sway  (murals)  the mural bends along its wall, its foot still, its top moving most: trees, banners,
 *                   reeds. { amount: scene units the top leans (0 = still), speed: swings per second (higher
 *                   is faster; 0.10.2, was period: seconds per swing, still read), gust: 0–1 (0 steady, 1 gusty) }
 *
 * The maths is pure (exported for tests). Where it's applied: murals.js reads motionsOf(wall).sway, sets
 * each mural's lean on a ticker at Quality's motion pace (motionMs) and redraws only the masks of lights
 * that reach a swaying mural; the shadow's image is leaned in mural-geometry.js imageUv (and the shader).
 *
 * Into Penumbra later: MOTION_TYPES gains "sway", MOTION_DEFAULTS.sway and swayOffset sit beside
 * breatheScales, and api.motion.start(wall, "sway", { amount: 1 }) works on walls as it does on lights.
 */

export const MOTION_TYPES = ["sway"];
export const MOTION_DEFAULTS = {
  sway: { amount: 1, speed: 0.25, gust: 0.5 }
};

/** A wall document's active motions: { type: params } (defaults filled in). Same as Penumbra's motionsOf. */
export function motionsOf(doc, moduleId) {
  const m = doc?.flags?.[moduleId]?.motion;
  if (!m || typeof m !== "object") return {};
  const out = {};
  for (const t of MOTION_TYPES) if (m[t] && typeof m[t] === "object") out[t] = { ...MOTION_DEFAULTS[t], ...withSpeed(m[t]) };
  return out;
}

const num = (v, d) => (v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
const seconds = (m, now) => (now - num(m.epoch, 0)) / 1000;

/** Sway's speed (swings per second) from a flag: its own speed, else 1 ÷ an older period (0.10.2). */
export function withSpeed(m) {
  if (!m || num(m.speed, null) !== null || num(m.period, null) === null) return m;
  const { period, ...rest } = m;
  return { ...rest, speed: 1 / Math.max(0.2, num(period, 4)) };
}

/** Is this sway moving at all (an amount other than 0)? */
export const swaying = m => !!m && Math.abs(num(m.amount, 0)) > 1e-6;

/**
 * Sway: how far the mural's top leans along its wall (scene units, + towards its end b) at time `now` (ms).
 * A slow swing, with gusts mixed in by `gust` (sums of sines: smooth, never repeating exactly), never past
 * ±amount. `phase` (0–1) keeps neighbouring murals out of step.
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

/** A steady phase (0–1) from an id, so each mural sways out of step with its neighbours. */
export function phaseOf(id) {
  let h = 7;
  for (const ch of String(id ?? "")) h = (h * 31 + ch.charCodeAt(0)) % 100003;
  return h / 100003;
}

/* -------------------------------------------- */
/*  API (macros), as Penumbra's                 */
/* -------------------------------------------- */

const docOf = wall => wall?.document ?? wall;

/** The API, for a module id: api.motion.start(wall, "sway", { amount: 1 }), stop(wall, type?), toggle, of. */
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
