import { defaultsOf, readFlag, SWAY_FLAGS } from "./flag-schema.js";

/**
 * Wall motions, stored as flags[moduleId].motion = { <type>: { ...params, epoch } | null }. Each client works out the
 * position from its own clock, so nothing is saved or sent while a mural moves.
 */

export const MOTION_TYPES = ["sway"];

export const MOTION_DEFAULTS = Object.freeze({ sway: defaultsOf(SWAY_FLAGS) });

/** Seconds per swing, which older murals saved in place of `speed`. */
const PERIOD = { kind: "number", default: null, min: 0.2, max: Infinity };

export function withSpeed(m) {
  if (!m || readFlag(SWAY_FLAGS.speed, m.speed, null) !== null) return m;
  const { period, ...rest } = m, seconds = readFlag(PERIOD, period);
  return seconds === null ? m : { ...rest, speed: 1 / seconds };
}

/** A blank amount is still. */
const amountOf = m => readFlag(SWAY_FLAGS.amount, m.amount, 0);

export const swaying = m => !!m && Math.abs(amountOf(m)) > 1e-6;

/**
 * How far the mural's top leans (scene units, + towards end b) at `now` (ms), within ±amount. The gusts are sines at
 * unrelated rates, so the sum never settles into a visible repeat.
 */
export function swayOffset(m, now = Date.now(), phase = 0) {
  m = withSpeed(m);
  const amount = amountOf(m), speed = readFlag(SWAY_FLAGS.speed, m.speed), gust = readFlag(SWAY_FLAGS.gust, m.gust);
  if (!amount) return 0;
  const t = (now - (Number(m.epoch) || 0)) / 1000 * speed + phase, w = 2 * Math.PI;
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
