import { BLUR_LEVELS } from "../../core/image-copies/pyramids.js";
import { paneTint } from "../../core/look/look.js";
import { tileIndex } from "../../core/look/placement.js";
import { baseModel, baseShare, fillShare } from "../../core/look/texel.js";
import { LIGHT_FRONT } from "../../core/shadow/edges.js";
import { castBottom, castTop } from "../../core/shadow/mural.js";
import { bulbSamples, muralRig } from "../../core/shadow/rig.js";

/** fx.js's warp uniforms when nothing warps (mode −1). */
const FX_STILL = Object.freeze({ A: [0, 0.8, 0, 1], B: [0, 1, 0, -1], C: [0.5, 0.5, 1, 1], D: [0, 0, 0, 0] });

const floats = (...values) => new Float32Array(values);
const flag = on => (on ? 1 : 0);
const premultiplied = ({ alphaMode }) => flag(alphaMode !== PIXI.ALPHA_MODES.NPM);

function rigUniforms(rig) {
  const point = rig.kind === "point";
  return { uKind: point ? 0 : 1, uLight: point ? floats(rig.x, rig.y, rig.z) : floats(rig.dx, rig.dy, rig.dz), uFloor: rig.floor };
}

function wallUniforms(m) {
  return {
    uA: floats(m.ax, m.ay), uE: floats(m.ex, m.ey), uN: floats(m.nx, m.ny), uLen: m.len, uHalf: m.half,
    uBottom: m.bottom, uTop: m.top, uCast: floats(castBottom(m), castTop(m)),
    uURange: floats(m.u0, m.u1), uSway: m.sway ?? 0, uSolid: flag(m.solid),
    uSoft: m.soft, uSoftFront: m.soft * LIGHT_FRONT, uSoftFree: floats(flag(m.softA), flag(m.softB), flag(m.softZ))
  };
}

/** The walls round a door's doorway, for its light. */
function wayUniforms({ way }, { eye }) {
  const beside = side => (side ? floats(side.reach, side.bottom, side.top) : new Float32Array(3));
  if (!way || eye) return { uWayOn: 0, uWay: new Float32Array(4), uWayLen: 0, uWayStart: beside(null), uWayEnd: beside(null), uWayLintel: new Float32Array(4) };
  return { uWayOn: 1, uWay: floats(way.ax, way.ay, way.ex, way.ey), uWayLen: way.len, uWayStart: beside(way.start), uWayEnd: beside(way.end), uWayLintel: floats(...(way.lintel ?? [0, 0, 0, 0])) };
}

/** The base as the pass draws it, worked out here once: it is the same at every texel. */
function baseUniform(look, { eye, paint }) {
  const base = baseModel(look);
  if (!base) return new Float32Array(4);
  if (paint) return floats(...base.paint, 1 - base.sight);
  return eye ? floats(...base.over, 1 - base.sight) : floats(...base.T, baseShare(look));
}

function lookUniforms(look, pass) {
  const turn = look.rotation * Math.PI / 180;
  return {
    uAlpha: floats(look.alphaLift, look.alphaGain, flag(look.alphaInvert), look.alphaGamma),
    uGrade: floats(look.colourGain, look.saturation, 1 / look.colourGamma), uGrade2: floats(look.colourLift, flag(look.colourInvert)),
    uSight: floats(look.sightDensity, look.sightTint), uFogCut: floats(look.fogFrost ?? 0, look.fogThr ?? 1),
    uTint: floats(...paneTint(look)), uFill: floats(look.fillR, look.fillG, look.fillB, fillShare(look)), uBase: baseUniform(look, pass),
    uRot: floats(Math.cos(turn), Math.sin(turn), look.aspect), uScale: floats(look.scaleX, look.scaleY), uOffset: floats(look.offsetX, look.offsetY)
  };
}

function warpUniforms(look) {
  const { A, B, C, D = FX_STILL.D } = look.fx ?? FX_STILL;
  return { uFxA: floats(...A), uFxB: floats(...B), uFxC: floats(...C), uFxD: floats(...D), uFxTile: tileIndex(look) };
}

function pictureUniforms(texture) {
  const levels = texture.penumbraLevels ?? 1, rows = texture.penumbraRows ?? levels;
  return {
    uImage: texture, uPremult: premultiplied(texture.baseTexture), uTexSize: floats(texture.width, texture.height / rows),
    uLevels: levels, uRows: rows, uPane: flag(rows > levels)
  };
}

function blurUniforms(texture) {
  const blur = texture.penumbraBlur, rects = new Float32Array(BLUR_LEVELS * 4);
  if (!blur) return { uBlur: texture, uBlurRect: rects, uBlurSize: floats(1, 1), uBlurLevels: 0, uBlurPremult: 1 };
  const used = blur.rects.slice(0, BLUR_LEVELS);
  rects.set(used.flat());
  return { uBlur: blur.texture, uBlurRect: rects, uBlurSize: floats(blur.W, blur.H), uBlurLevels: used.length, uBlurPremult: premultiplied(blur.texture.baseTexture) };
}

function passUniforms({ layout, maxSteps, supersample, eye, paint, add }) {
  return {
    ...layoutUniforms(layout), uTexel: layout.texel, uMaxSteps: maxSteps,
    uSS: flag(supersample), uEye: flag(eye), uPaint: flag(paint), uAdd: flag(add)
  };
}

export const layoutUniforms = ({ rect, tw, th }) => ({ uRect: floats(...rect), uSize: floats(tw, th) });

/** Everything DRAW_FRAG reads for one mural in one pass. */
export function muralUniforms({ mural, texture }, rig, pass) {
  const bulbRig = muralRig(mural, rig);
  return {
    ...passUniforms(pass), ...rigUniforms(rig), ...wallUniforms(mural), ...wayUniforms(mural, pass),
    ...lookUniforms(mural.look, pass), ...warpUniforms(mural.look), ...pictureUniforms(texture), ...blurUniforms(texture),
    uBulb: Math.max(0, bulbRig.bulb ?? 0), uLightN: bulbSamples(bulbRig, pass.lightSamples)
  };
}
