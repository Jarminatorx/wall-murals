// The sight shadow the client setting "Sight shadow" calls Current. It goes once Jar agrees (docs/architecture.md, step 3).

import { INVERT_FRAG } from "../../core/shader/eye-shadow.js";
import { hiddenBlend } from "../../host/blend-modes.js";
import { pxPerUnit } from "../../host/canvas.js";
import { leanFade } from "../../host/heights.js";
import { sightBuild } from "../../host/settings.js";
import { stats, switches } from "./instruments.js";
import { losInto, pickInto, pooled, softOutline, solidItems, takeInto } from "./passes.js";

export const usesOldBuild = () => sightBuild() === "current";

/** Scene units. This build looks from a disc; the new one, and the test that hides tokens, from a point. */
const EYE_RADIUS = 1;
const eyeSizePx = () => 2 * EYE_RADIUS * pxPerUnit();

/** The eye's diameter for one mural, in world px. It fades with Wall Profile's lean, to a point out of the lean's range. */
export const eyeSizeAt = (visionSource, doc) => (visionSource ? eyeSizePx() * leanFade(visionSource, doc.c) : 0);

/** The share of Foundry's vision blur this build takes. */
const EYE_BLUR_SHARE = 0.5;

/** The outline blur's sigma in screen px. */
export const oldOutlinePx = ({ strength, passes }) => strength * EYE_BLUR_SHARE * Math.sqrt(1.056 / Math.max(1, passes || 2));

/** As paintEyes in paint.js, whose `job` it takes. */
export function paintOldEyes(eyes, targets, { painter, renderer, layout, supersample, sigma }) {
  const paint = (rt, { er, items }, grey) => painter.paint(rt, layout, er.rig, items, { supersample, eyeSize: eyeSizePx(), grey });
  const [first] = eyes;
  if (eyes.length === 1) {
    if (sigma > 0) {
      const shape = pooled("shape", 0, layout), solid = pooled("solid", 0, layout);
      paint(shape, first, true);
      paint(solid, { ...first, items: solidItems(first.items) }, true);
      softOutline(targets.rt, shape, solid, sigma, layout, renderer);
    } else paint(targets.rt, first, true);
    if (targets.ort) paint(targets.ort, first, "overlay");
    return { softDone: sigma > 0, hasPaint: false };
  }
  const drawn = eyes.map((eye, i) => {
    const mask = pooled("mask", i, layout), los = pooled("los", i, layout), overlay = targets.ort ? pooled("overlay", i, layout) : null;
    paint(mask, eye, true);
    losInto(los, eye.er, layout, renderer);
    if (overlay) paint(overlay, eye, "overlay");
    return { mask, los, overlay };
  });
  pickInto(targets.rt, drawn, layout, renderer);
  if (targets.ort) takeInto(targets.ort, drawn.map(({ overlay }) => overlay), layout, renderer);
  return { softDone: false, hasPaint: false };
}

const filters = { invert: null, blur: null, out: null };

/**
 * Foundry's vision blur for several eyes, or null while it is off. The sprite is blurred as what it hides (1 − seen), so the
 * filter's transparent padding hides nothing, and the last pass takes that out of the mask.
 */
export function oldFilters(renderer) {
  const { enabled, strength } = canvas.blur;
  if (!switches.soft || !enabled || !(strength > 0)) return null;
  const blur = strength * EYE_BLUR_SHARE;
  filters.invert ??= new PIXI.Filter(undefined, INVERT_FRAG);
  filters.blur ??= canvas.createBlurFilter(blur);
  if (!filters.out) {
    filters.out = new PIXI.Filter();
    filters.out.blendMode = hiddenBlend(renderer);
  }
  // Foundry resets its blur filters to its own strength as the zoom changes.
  if (filters.blur.blur !== blur) filters.blur.blur = blur;
  stats.blur = blur;
  return [filters.invert, filters.blur, filters.out];
}

export function freeOldBuild() {
  filters.invert?.destroy();
  filters.out?.destroy();
  Object.assign(filters, { invert: null, blur: null, out: null });
}
