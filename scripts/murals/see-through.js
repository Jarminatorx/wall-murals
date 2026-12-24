import { fillShare, texelSight } from "../core/look/texel.js";
import { tileMode } from "../core/look/placement.js";
import { wallDocOf } from "../host/canvas.js";
import { isDoor } from "./doors/pieces.js";
import { wallLook } from "./effective-look.js";
import { imageFor, readyCopy } from "./images/copies.js";
import { imageSrc, muralFlags } from "./list.js";
import { quality } from "./quality.js";

/** A texel at least this dense stops light. */
const SOLID = 0.999;
/** For tintsLight, a texel at most this dense is see-through. */
const SEE_THROUGH = 0.95;

/** Whether the picture may leave some of its wall to Fill. */
function framed(look) {
  if (tileMode(look) !== "off") return false;
  const moved = [look.offsetX, look.offsetY, look.rotation].some(v => Math.abs(v) > 1e-3);
  return look.fit !== "stretch" || moved || Math.abs(look.scaleX) < SOLID || Math.abs(look.scaleY) < SOLID;
}

const CACHED = 200;
const clearest = new Map();   // src, alpha settings and base → the density of its clearest texel

/** The density of the picture's clearest texel; any see-through one answers for all. */
function clearestTexel(src, look, { data }) {
  const key = `${src}|${look.alphaInvert}|${look.alphaLift}|${look.alphaGain}|${look.alphaGamma}|${look.baseTransparency}`;
  if (!clearest.has(key)) {
    if (clearest.size > CACHED) clearest.clear();
    const forLight = { ...look, sightDensity: 1 };
    const densities = Array.from({ length: 256 }, (_, alpha) => 1 - texelSight(alpha / 255, forLight));
    let least = 1;
    for (let i = 3; i < data.length && least > SEE_THROUGH; i += 4) least = Math.min(least, densities[data[i]]);
    clearest.set(key, least);
  }
  return clearest.get(key);
}

/** The density of the clearest part of a wall's mural, Fill included; null for no mural and while its picture loads, and `onLoad` then runs once it has. */
function clearestPart(doc, onLoad) {
  const f = muralFlags(doc), src = f && imageSrc(doc, f);
  if (!src) return null;
  const look = wallLook(doc, f), fill = framed(look) ? fillShare(look) : 1;
  if (fill <= SEE_THROUGH) return fill;
  const { image: max } = quality(), copy = readyCopy(src, max);
  if (copy) return Math.min(fill, clearestTexel(src, look, copy.pixels));
  const { error, promise } = imageFor(src, max);
  if (onLoad && !error) promise.then(onLoad);
  return null;
}

/**
 * Whether every texel and any Fill round the image is solid. The wall then stops light itself, so a token does not see
 * the floor beyond as lit. False while the image loads; onLoad runs once it has.
 */
export const blocksLight = (doc, onLoad) => (clearestPart(doc, onLoad) ?? 0) >= SOLID;

/** Nothing lets light or sight by, so the wall keeps its own sight and has no eye shadow. */
export const solidSight = doc => !isDoor(doc) && blocksLight(doc) && Number(muralFlags(doc).sightDensity ?? 1) >= 1;

/**
 * Slow Doors reads this and treats the door as see-through while it is true: light passes the mural somewhere.
 * False while the image loads; glassChanged then asks for another read. `wall`: a document, a placeable or an id.
 */
export const tintsLight = wall => (clearestPart(wallDocOf(wall)) ?? 1) <= SEE_THROUGH;
