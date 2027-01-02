import { defaultsOf, readFlag, SWAY_FLAGS } from "./flag-schema.js";

/**
 * Wall motions, stored as flags[moduleId].motion = { <type>: { ...params, epoch } | null }. Each client works out the
 * position from its own clock, so nothing is saved or sent while a mural moves.
 */

export const MOTION_TYPES = ["sway"];

export const MOTION_DEFAULTS = Object.freeze({ sway: defaultsOf(SWAY_FLAGS) });

/** A blank amount is still. */
const amountOf = m => readFlag(SWAY_FLAGS.amount, m.amount, 0);

export const swaying = m => !!m && Math.abs(amountOf(m)) > 1e-6;

/**
 * How far the mural's top leans (scene units, + towards end b) after `swings`, within ±amount. The gusts are sines at
 * unrelated rates, so the sum never settles into a visible repeat.
 */
export function swayAt(m, swings) {
  const amount = amountOf(m), gust = readFlag(SWAY_FLAGS.gust, m.gust), w = 2 * Math.PI * swings;
  if (!amount) return 0;
  const gusts = 0.5 * Math.sin(2.37 * w + 1.3) + 0.3 * Math.sin(0.41 * w + 4.1) + 0.2 * Math.sin(5.13 * w + 0.7);
  return amount * ((1 - 0.6 * gust) * Math.sin(w) + 0.6 * gust * gusts);
}

/** What a clock needs of a sway: its speed and when it was started. */
export const swayPace = m => ({ speed: readFlag(SWAY_FLAGS.speed, m.speed), epoch: Number(m.epoch) || 0 });

/** A steady phase (0–1) from an id, so neighbouring murals sway out of step. */
export function phaseOf(id) {
  let h = 7;
  for (const ch of String(id ?? "")) h = (h * 31 + ch.charCodeAt(0)) % 100003;
  return h / 100003;
}
