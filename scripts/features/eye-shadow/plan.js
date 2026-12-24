import { footprint, relevant } from "../../core/shadow/footprint.js";
import { maskLayout } from "../../core/shadow/mask-layout.js";
import { sceneRect, viewRect, zoom } from "../../host/canvas.js";
import { isDoor } from "../../murals/doors/pieces.js";
import { eyeCopy, seenFrom, sightMurals } from "./casters.js";
import { eyeRigs, leanRig } from "./eyes.js";
import { eyeSizeAt, usesOldBuild } from "./old-build.js";
import { outlineBlur, outlineBlurPx } from "./paint.js";

// minTexel is in world px. The fog's mask over the whole vision uses this; screenMask() lays out the on-screen one.
const EYE_MASK = Object.freeze({ minTexel: 1, maxSide: 3072 });
const EYE_SCREEN = Object.freeze({ minTexel: 0.25, maxSide: 4096, step: 2 ** 0.25 });
// The mask covers the view plus this share a side, snapped out to VIEW_SNAP world px so that small pans keep it.
const VIEW_MARGIN = 0.15, VIEW_SNAP = 256;

/** Holds a texel at about one screen px. */
function screenMask() {
  const { gl } = canvas.app.renderer;
  const q = Math.floor(4 * Math.log2(1 / zoom()) + 1e-6) / 4;
  return { minTexel: Math.max(EYE_SCREEN.minTexel, 2 ** q), maxSide: Math.min(EYE_SCREEN.maxSide, gl.getParameter(gl.MAX_TEXTURE_SIZE)), step: EYE_SCREEN.step };
}

/** The view in world px, with its margin. */
function snappedView() {
  const [x, y, w, h] = viewRect(VIEW_MARGIN), snap = (v, round) => round(v / VIEW_SNAP) * VIEW_SNAP;
  const x0 = snap(x, Math.floor), y0 = snap(y, Math.floor);
  return [x0, y0, snap(x + w, Math.ceil) - x0, snap(y + h, Math.ceil) - y0];
}

/** Null where the two do not meet. */
function overlapOf(a, b) {
  const x0 = Math.max(a[0], b[0]), y0 = Math.max(a[1], b[1]);
  const x1 = Math.min(a[0] + a[2], b[0] + b[2]), y1 = Math.min(a[1] + a[3], b[1] + b[3]);
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
}

/** The box round all the footprints, `pad` px wider on each side. */
function paddedBox(footprints, pad) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const f of footprints) for (let i = 0; i < f.length; i += 2) {
    x0 = Math.min(x0, f[i] - pad); x1 = Math.max(x1, f[i] + pad);
    y0 = Math.min(y0, f[i + 1] - pad); y1 = Math.max(y1, f[i + 1] + pad);
  }
  return [x0, y0, x1, y0, x1, y1, x0, y1];
}

/** The murals one eye looks through. Every one falls on the floor of the token's own level: on its wall's lowest floor, a wall from the ground up would hide floor below a viewer upstairs. */
function itemsFor(er, murals) {
  const rig = leanRig(er);
  return murals.map(({ e, src, texture }) => ({ e, src, texture, mural: seenFrom(e, rig) })).filter(({ mural }) => relevant(mural, rig)).map(({ e, src, texture, mural }) => {
    const eyeSize = usesOldBuild() ? eyeSizeAt(er.token.vision, e.doc) : 0;
    return {
      mural, texture, footprint: footprint(mural, rig), wall: e.wall, door: isDoor(e.doc), rig, eyeSize,
      sig: `${e.sig}|${src}|v${rig.x.toFixed(2)},${rig.y.toFixed(2)}|e${eyeSize.toFixed(2)}`
    };
  });
}

function losSig({ token }) {
  const points = token.vision?.los?.points;
  if (!points?.length) return "none";
  let sum = 0;
  for (const v of points) sum = (sum * 31 + Math.round(v)) % 1000000007;
  return `${points.length}:${sum}`;
}

function eyeSig({ er, items }, several) {
  const { x, y, z, floor } = er.rig;
  return [...items.map(({ sig }) => sig), `eye ${[x, y, z, floor].map(v => v.toFixed(2)).join(",")}${several ? `|los ${losSig(er)}` : ""}`].join(";");
}

/**
 * What to draw now: { eyes: [{ er, items }], items, layout, key, pending }, or null for nothing. `items` holds every eye's,
 * and `pending` counts the murals whose image is still loading; { pending } alone says that none has loaded yet.
 * `bound` (world px) replaces the view, for the fog's commit.
 */
export function plan({ bound = null } = {}) {
  const ers = eyeRigs();
  if (!ers.length) return null;
  const copies = sightMurals().map(({ e, src }) => ({ e, src, copy: eyeCopy(src) }));
  const pending = copies.filter(({ copy }) => !copy.texture && !copy.error).length;
  const murals = copies.filter(({ copy }) => copy.texture).map(({ e, src, copy }) => ({ e, src, texture: copy.texture }));
  const eyes = ers.map(er => ({ er, items: itemsFor(er, murals) })), items = eyes.flatMap(eye => eye.items);
  if (!items.length) return pending ? { pending } : null;
  const within = overlapOf(sceneRect(), bound ?? snappedView());
  if (!within) return null;
  const footprints = items.map(item => item.footprint);
  // The outline's blur reaches past the footprints, and the mask's edge would cut it off.
  const pad = bound ? 0 : 3.5 * outlineBlurPx() / zoom();
  if (pad > 0 && !footprints.includes(null)) footprints.push(paddedBox(footprints, pad));
  const layout = maskLayout(footprints, within, bound ? EYE_MASK : screenMask());
  if (!layout) return null;
  const sigs = eyes.map(eye => eyeSig(eye, eyes.length > 1));
  const key = `${layout.rect.join(",")}|t${layout.texel}|${sigs.join(";")}|b${Math.round(outlineBlur(layout) * 2) / 2}|n${usesOldBuild() ? 0 : 1}`;
  return { eyes, items, layout, key, pending };
}
