import { LIGHT_DECODE_FRAG, PAINT_DECODE_FRAG, SOLID_FRAG } from "../../core/shader/eye-shadow.js";
import { SIGHT, SOLID_CUT } from "../../core/sight/runs.js";
import { zoom } from "../../host/canvas.js";
import { restoreTargetAfter } from "../../host/gpu.js";
import { MuralPainter } from "../../murals/painter.js";
import { visionMask } from "./eyes.js";
import { stats, switches } from "./instruments.js";
import { oldOutlinePx, paintOldEyes, usesOldBuild } from "./old-build.js";
import { clarityInto, freePasses, losInto, pickInto, pooled, runPass, softOutline, solidItems, takeInto } from "./passes.js";

let painter = null;

/** The share a token must pass to be seen: the cut of the build in use. */
export const seenCut = () => (usesOldBuild() ? SIGHT.limited : SOLID_CUT);

/**
 * The outline blur's sigma in screen px; 0 while Foundry's blur is off. As wide as Foundry's AlphaBlurFilter on its vision
 * mask, so the outline meets a plain wall's edge. That filter's blur is in screen px, and its 7-tap kernel over p passes
 * spreads by sigma blur × sqrt(1.076 / p).
 */
export function outlineBlurPx() {
  const { enabled, strength, passes } = canvas.blur;
  if (!enabled || !(strength > 0)) return 0;
  if (usesOldBuild()) return oldOutlinePx(canvas.blur);
  const filter = (visionMask()?.filters ?? []).find(({ blur }) => blur > 0);
  return (filter ? filter.blur : strength * zoom()) * (switches.outline || 1) * Math.sqrt(1.076 / Math.max(1, passes || 2));
}

/** The same sigma in the mask's texels. */
export const outlineBlur = layout => outlineBlurPx() / (layout.texel * zoom());

const UNCOLOURED = { colourGain: 0, colourGamma: 1, colourLift: 0, colourInvert: false, saturation: 1, tint: "#ffffff" };
const uncoloured = items => items.map(item => ({ ...item, mural: { ...item.mural, look: { ...item.mural.look, ...UNCOLOURED } } }));

/** Paints one eye's view into `targets`: rt what it sees, ort how much each pane lets by, prt the murals' own colour. */
function paintEye({ er, items }, targets, { renderer, layout, supersample, sigma }, slot) {
  const paint = (name, drawn, options) => {
    const rt = pooled(name, slot, layout);
    painter.paint(rt, layout, er.rig, drawn, { supersample, sharp: true, ...options });
    return rt;
  };
  const pass = (fragment, source, target) => runPass(fragment, { uL: source }, target, layout, renderer);
  // Black and untinted, so what passes is 1 − density: a dense or dark pane is still seen, and only a solid part is cut.
  const plain = uncoloured(items), density = paint("density", plain);
  // The view behind shows through by 1 − density, uncoloured; the paint pass adds the mural's own colour by its density.
  if (targets.ort) pass(LIGHT_DECODE_FRAG, density, targets.ort);
  if (targets.prt) pass(PAINT_DECODE_FRAG, paint("colour", items, { paint: true }), targets.prt);
  if (!(sigma > 0)) return pass(SOLID_FRAG, density, targets.rt);
  const shape = pooled("shape", slot, layout), solid = pooled("solid", slot, layout);
  pass(SOLID_FRAG, density, shape);
  pass(SOLID_FRAG, paint("outline", solidItems(plain)), solid);
  softOutline(targets.rt, shape, solid, sigma, layout, renderer);
}

function paintNewEyes(eyes, targets, job) {
  const { layout, renderer } = job;
  if (eyes.length === 1) paintEye(eyes[0], targets, job, 0);
  else {
    const drawn = eyes.map((eye, i) => {
      const seen = pooled("seen", i, layout), overlay = pooled("overlay", i, layout), paint = targets.prt ? pooled("paint", i, layout) : null;
      paintEye(eye, { rt: seen, ort: overlay, prt: paint }, job, i);
      const mask = pooled("mask", i, layout), los = pooled("los", i, layout);
      clarityInto(mask, seen, overlay, layout, renderer);
      losInto(los, eye.er, layout, renderer);
      return { mask, los, overlay, paint };
    });
    pickInto(targets.rt, drawn, layout, renderer);
    if (targets.ort) takeInto(targets.ort, drawn.map(({ overlay }) => overlay), layout, renderer);
    if (targets.prt) takeInto(targets.prt, drawn.map(({ paint }) => paint), layout, renderer);
  }
  return { softDone: true, hasPaint: !!targets.prt };
}

/**
 * Paints a plan's eyes into `targets`, { rt, ort?, prt? }. `softDone`: the outline is soft already, so the sprite needs no
 * filter. `hasPaint`: prt holds the murals' colour. `sharp` leaves the outline sharp.
 */
export function paintEyes({ eyes, layout }, targets, { supersample, sharp = false }) {
  const { renderer } = canvas.app;
  painter ??= new MuralPainter(renderer);
  const sigma = sharp || !switches.soft ? 0 : outlineBlur(layout);
  stats.eyes = eyes.length;
  if (sigma > 0) stats.blur = sigma;
  return restoreTargetAfter(renderer, () => (usesOldBuild() ? paintOldEyes : paintNewEyes)(eyes, targets, { painter, renderer, layout, supersample, sigma }));
}

export function freePaint() {
  painter?.destroy();
  painter = null;
  freePasses();
}
