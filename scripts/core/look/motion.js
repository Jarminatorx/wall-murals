import * as fx from "../../../node_modules/panel-kit/lib/motion.js";
import { tileMode, imageQ } from "./placement.js";

/** One copy of the image in grid squares: the `size` fx.js takes. `grid` is px per square. */
function fxSizeOf(look, lenPx, heightPx, grid = 100) {
  const g = grid > 0 ? grid : 100;
  return { w: Math.max(1e-3, Math.abs(look.scaleX ?? 1) * lenPx / g), h: Math.max(1e-3, Math.abs(look.scaleY ?? 1) * heightPx / g) };
}

/** True for any fx.js motion. A still Swirl or Ripple counts: it bends the image. */
export const fxOn = look => !!(look?.spin || look?.pulse || (look?.drift && tileMode(look) !== "off") || look?.swirl || look?.swirlSpeed || look?.ripple > 0);

export const fxMovingLook = look => fx.fxMoving(look ?? {});

/**
 * How fast each motion runs, a second; null for one that is off. `turn`: Spin, in degrees. `beat`: Pulse, in beats.
 * `slideX`, `slideY`: Drift, in copies of the image. `wave`: Ripple, in waves. `flow`: Swirl speed, in rounds of its vortex.
 */
function ratesOf(look, { w, h }) {
  const drifts = look.drift && look.tile !== "off", along = look.driftAngle * Math.PI / 180;
  const { on, period } = fx.swirlFlow(look);
  return {
    turn: look.spin || null, beat: look.pulse ? look.pulseSpeed : null,
    slideX: drifts ? look.drift * Math.cos(along) / w : null, slideY: drifts ? look.drift * Math.sin(along) / h : null,
    wave: look.ripple ? look.rippleSpeed : null, flow: on ? Math.sign(look.swirlSpeed) / period : null
  };
}

/** Where each motion repeats. Ripple's two waves run at 1 and 0.7 of its speed, so only ten whole waves bring both back. */
const ROUNDS = Object.freeze({ turn: 360, beat: 1, slideX: 2, slideY: 2, wave: 10, flow: 1 });
const MOTIONS = Object.keys(ROUNDS);
const wrap = (x, round) => x - round * Math.floor(x / round);
const each = of => Object.fromEntries(MOTIONS.map(key => [key, of(key)]));
const phasesAt = (rates, t) => each(key => (rates[key] === null ? 0 : wrap(rates[key] * t, ROUNDS[key])));

/**
 * One wall's motions on this client's clock. It adds up how far each has gone, so a new speed carries on from where the
 * image is. A motion that is switched on starts from the image as placed, and one that is off is back there. `seed`: how
 * many seconds the motions of a wall that loads moving have run, to keep neighbours out of step. `time` gives this client's time in ms.
 */
export class MotionClock {
  constructor({ seed = 0, time }) {
    this.seed = seed;
    this.time = time;
    this.phases = null;
    this.rates = null;
    this.sway = null;
  }

  /** The motions' phases now. `look` is the kit's own (fxLook). */
  read(look, size) {
    const rates = ratesOf(look, size), now = this.time();
    if (!this.phases) this.phases = phasesAt(rates, this.seed);
    else {
      const gone = Math.max(0, now - this.at) / 1000;
      this.phases = each(key => (rates[key] === null ? 0 : wrap(this.phases[key] + (this.rates[key] ?? 0) * gone, ROUNDS[key])));
    }
    this.rates = rates;
    this.at = Math.max(now, this.at ?? now);
    return this.phases;
  }

  /** How many swings Sway has made at `now` (ms since 1970). Every client starts from the same count. */
  swings({ speed, epoch = 0 }, now) {
    const was = this.sway;
    const count = was?.epoch === epoch ? was.count + Math.max(0, now - was.now) / 1000 * was.speed : (now - epoch) / 1000 * speed;
    this.sway = { epoch, speed, count, now: was?.epoch === epoch ? Math.max(now, was.now) : now };
    return count;
  }
}

/**
 * The look at time t: seconds, or a wall's MotionClock. Spin, Pulse and Drift fold into Scale, Rotation and Offset once a
 * frame, so they cost nothing per pixel; Swirl and Ripple become the warp's uniforms, `fx`. `still` drops the moves and
 * holds the warp at its start. `lenPx` and `heightPx` measure the wall or doorway the image is on.
 */
export function animatedLook(look, t, { lenPx, heightPx, grid = 100 } = {}, { still = false } = {}) {
  if (!(lenPx > 0) || !(heightPx > 0)) return look;
  const size = fxSizeOf(look, lenPx, heightPx, grid), own = fx.fxLook(look);
  const phases = t instanceof MotionClock && !still ? t.read(own, size) : phasesAt(ratesOf(own, size), still || !Number.isFinite(t) ? 0 : t);
  if (!fxOn(look)) return look;
  const out = { ...look };
  if (!still && (own.spin || own.pulse || own.drift)) {
    const scale = fx.pulseScale(own, phases.beat / own.pulseSpeed), copies = tileMode(look) === "mirror" ? 2 : 1;
    out.rotation = wrap((look.rotation ?? 0) + phases.turn + 180, 360) - 180;
    out.scaleX = look.scaleX * scale; out.scaleY = look.scaleY * scale;
    // Drift runs along the axes Rotation sets and ignores Spin; it converts from copies to shares of the wall.
    const a = wrap(phases.slideX, copies) * Math.abs(look.scaleX) * lenPx, b = wrap(phases.slideY, copies) * Math.abs(look.scaleY) * heightPx;
    const r = (look.rotation ?? 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    out.offsetX = look.offsetX + (a * c - b * s) / lenPx;
    out.offsetY = look.offsetY + (a * s + b * c) / heightPx;
  }
  if (look.swirl || look.swirlSpeed || look.ripple > 0) {
    // The twist stays on the still image's middle through Spin, Pulse and Drift.
    const cq = imageQ(out, 0.5 + (look.offsetX ?? 0), 0.5 + (look.offsetY ?? 0));
    const { period = 1 } = fx.swirlFlow(own);
    out.fx = fx.fxUniforms(look, Math.sign(own.swirlSpeed) * phases.flow * period, size, { center: { x: cq[0], y: cq[1] } });
    // The kit's own phase starts again after one wave, where only one of Ripple's two waves is back: a jump.
    out.fx.B[0] = 2 * Math.PI * phases.wave;
  } else delete out.fx;
  return out;
}
