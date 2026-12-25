/** Canvas px for a wall of `length` × `height` in any one unit. */
function sizeWithin(length, height, width, maxHeight) {
  const aspect = length > 0 && height > 0 ? height / length : 0.4, h = Math.round(width * aspect);
  if (h <= maxHeight) return { w: Math.max(12, width), h: Math.max(12, h) };
  return { w: Math.max(12, Math.round(maxHeight / aspect)), h: Math.max(12, maxHeight) };
}

function fitted(outer, length, height) {
  if (!(length > 0 && height > 0)) return outer;
  const k = Math.min(outer.w / length, outer.h / height), side = (v, max) => Math.max(4, Math.min(max, Math.round(v * k)));
  return { w: side(length, outer.w), h: side(height, outer.h) };
}

const share = v => Math.max(0, Math.min(1, v));

/**
 * Where the wall stands on the card: the canvas is `W` × `H`, the wall `w` × `h` at (`x`, `y`), and its doorway runs from
 * `b0` to `b1`, as shares from its top. `box` fixes the card's size, so it holds still as the wall's top changes.
 */
export function layoutOf({ length, height, band, box, width, maxHeight, frame }) {
  const pad = Math.max(0, Math.round(frame)), around = box ?? { length, height };
  const outer = sizeWithin(around.length, around.height, width - 2 * pad, maxHeight - 2 * pad);
  const { w, h } = box ? fitted(outer, length, height) : outer;
  const b0 = band ? share(band.from) : 0, b1 = band ? Math.max(b0, share(band.to)) : 1;
  return {
    pad, W: outer.w + 2 * pad, H: outer.h + 2 * pad, w, h,
    x: pad + Math.round((outer.w - w) / 2), y: pad + outer.h - h,
    b0, b1, bandShare: Math.max(1e-6, b1 - b0)
  };
}
