import { paneMap } from "../../core/image-copies/panes.js";
import { paneTint } from "../../core/look/look.js";
import { imageRead, imageUv, tileMode } from "../../core/look/placement.js";
import { alphaGrade, baseShare, fillShare, fillTransmission, gradeTexel, texelTransmission } from "../../core/look/texel.js";

const CLEAR = [1, 1, 1];
/** How strongly the image shows past the wall's edges. */
const PAST_WALL = 0.32;
const CHECKS = [{ clear: 0.3, tinted: 0.72 }, { clear: 0.38, tinted: 0.9 }];

const over = (check, rgb, alpha) => rgb.map(c => check.clear * (1 - alpha) + c * alpha);
/** What passes untinted stays dark, so the checkerboard sits behind the picture; a tint keeps the brightness that shows its colour. */
const through = (check, light) => {
  const untinted = Math.min(...light);
  return light.map(c => check.clear * untinted + check.tinted * (c - untinted));
};
const between = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);

/** Reads the graded image at a place in it, given as shares. */
function texelReader(pixels, look) {
  const { data, w, h } = pixels, nearest = (share, size) => Math.min(size - 1, Math.max(0, Math.floor(share * size)));
  // The pane map keeps a coloured rim from showing between a solid and a hole.
  const pane = pixels.pane ??= paneMap(data, w, h);
  return ([u, v]) => {
    const at = nearest(v, h) * w + nearest(u, w), p = at * 4;
    return gradeTexel([data[p] / 255, data[p + 1] / 255, data[p + 2] / 255, data[p + 3] / 255, pane[at]], look);
  };
}

/** The colour at a point of the image, and how solid it is; null where no image is. */
function imageColour({ pixels, look, sway }) {
  if (!pixels) return () => null;
  const texelAt = texelReader(pixels, look), tint = paneTint(look), base = [look.baseR, look.baseG, look.baseB];
  return (u, v) => {
    const uv = imageUv(look, u, v, sway);
    if (!uv) return null;
    const texel = texelAt(uv);
    const { d, k } = alphaGrade(texel[3], look), rgb = tint.map((c, i) => texel[i] * c);
    const share = (1 - d) * (1 - k * texel[4]) * baseShare(look), density = d + share;
    return { rgb: share > 0 ? rgb.map((c, i) => (c * d + base[i] * share) / density) : rgb, density };
  };
}

/** The wall as light comes through it: what casts. */
function litWall({ pixels, look, sway }) {
  const solid = fillTransmission(look);
  if (!pixels) return (check, u, v, inDoorway) => through(check, inDoorway ? CLEAR : solid);
  const texelAt = texelReader(pixels, look), noImage = tileMode(look) !== "off" ? CLEAR : solid;
  const passes = uv => (uv ? texelTransmission(texelAt(uv), look) : noImage);
  return (check, u, v, inDoorway) => {
    if (!inDoorway) return through(check, solid);
    // `k` is Ripple's shimmer. Swirl Speed blends two readings of the image.
    const { uv, uv2, mix, k } = imageRead(look, u, v, sway, look.fx ?? null), light = passes(uv);
    return through(check, (mix > 0 ? between(light, passes(uv2), mix) : light).map(c => c * k));
  };
}

/** The picture in its own colours, placed on the wall. */
function picturedWall({ look }, colourAt) {
  const tiles = tileMode(look) !== "off", fill = [look.fillR, look.fillG, look.fillB];
  return (check, u, v, inDoorway) => {
    const image = inDoorway ? colourAt(u, v) : null;
    if (image) return over(check, image.rgb, image.density);
    return inDoorway && tiles ? through(check, CLEAR) : over(check, fill, fillShare(look));
  };
}

/**
 * Paints the wall, and with `outside` the image faintly where it runs past the wall. `cell` is the checkerboard's in canvas px.
 */
export function paintPixels(g, layout, { mode, outside, cell, ...wall }) {
  const { x, y, w, h, W, H, b0, b1, bandShare } = layout;
  const colourAt = imageColour(wall), wallAt = mode === "image" ? picturedWall(wall, colourAt) : litWall(wall);
  const pastWall = (u, v) => {
    const image = colourAt(u, v);
    return image ? image.rgb.map(c => c * image.density * PAST_WALL) : [0, 0, 0];
  };
  const showsPast = outside && !!wall.pixels && tileMode(wall.look) === "off";
  const area = showsPast ? { x: 0, y: 0, w: W, h: H } : { x, y, w, h };
  const out = g.createImageData(area.w, area.h), { data } = out;
  for (let row = 0; row < area.h; row++) for (let column = 0; column < area.w; column++) {
    const i = column + area.x - x, j = row + area.y - y;
    const u = (i + 0.5) / w, height = (j + 0.5) / h, v = (height - b0) / bandShare;
    const onWall = i >= 0 && j >= 0 && i < w && j < h;
    const check = CHECKS[(Math.floor(i / cell) + Math.floor(j / cell)) % 2 ? 1 : 0];
    const rgb = onWall ? wallAt(check, u, v, height >= b0 && height <= b1) : pastWall(u, v);
    const at = (row * area.w + column) * 4;
    for (let c = 0; c < 3; c++) data[at + c] = rgb[c] * 255;
    data[at + 3] = 255;
  }
  g.putImageData(out, area.x, area.y);
}
