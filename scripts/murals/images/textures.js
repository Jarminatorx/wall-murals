import { bleedColour, paneRow } from "../../core/image-copies/panes.js";
import { blurPyramid, openPyramid, pyramidLayout } from "../../core/image-copies/pyramids.js";
import { LEVELS, dilate } from "../../core/image-copies/widened.js";
import { textureOf } from "../../host/gpu.js";
import { canvasOf, pixelsWithin } from "../../host/picture.js";

function pyramidTexture(levels) {
  const layout = pyramidLayout(levels);
  const parts = levels.map((level, i) => ({ ...level, x: layout.rects[i][0], y: layout.rects[i][1] }));
  return { texture: textureOf(canvasOf(layout.W, layout.H, parts)), ...layout };
}

/** What the mask shader reads of a picture, and the pixels it was made from. */
export function prepareTextures(img, max) {
  const pixels = pixelsWithin(img, max), { data, w, h } = pixels;
  bleedColour(data, w, h);   // the panes' colour runs under the lead, or light lines show beside it
  const levels = dilate(data, w, h, LEVELS);
  // The image and its thickened copies, then the pane map as the last row: one texture, one read a step.
  const rows = [...levels.map(level => level.data), paneRow(data, w, h)];
  const texture = textureOf(canvasOf(w, h * rows.length, rows.map((row, i) => ({ data: row, w, h, x: 0, y: i * h }))));
  texture.penumbraLevels = levels.length;
  texture.penumbraRows = rows.length;
  // Blurred copies, for soft edges from a light's bulb.
  texture.penumbraBlur = pyramidTexture(blurPyramid(new Uint8ClampedArray(data), w, h));
  // Opened copies (each texel the clearest of the four it covers) and Invert's, for the eye shadow.
  texture.penumbraOpen = pyramidTexture(openPyramid(data, w, h, false));
  texture.penumbraOpenInv = pyramidTexture(openPyramid(data, w, h, true));
  return { texture, pixels };
}

export function freeTextures(texture) {
  for (const copy of [texture.penumbraBlur.texture, texture.penumbraOpen.texture, texture.penumbraOpenInv.texture, texture]) copy.destroy(true);
}

/** The picture's width and height in texels, without the rows below it. */
export const pictureSize = texture => ({ w: texture.width, h: texture.height / texture.penumbraRows });
