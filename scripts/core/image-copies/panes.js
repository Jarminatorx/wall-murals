import { HOLE_ALPHA } from "../look/texel.js";

/** paneMap ramps a neighbour from pane to solid between these alphas; bleedColour takes the second as solid. */
export const RIM_SOLID = Object.freeze([0.9, 0.98]);

/** The widest antialiased edge between a pane and a solid, in texels. */
export const EDGE_PASSES = 3;

/**
 * Gives solid texels next to panes the panes' colour, up to `reach` texels in, so a pane keeps its colour up to the
 * lead and darkens only by its alpha. A solid with no pane near keeps its own colour. Edits straight RGBA `data` in
 * place and leaves alpha alone.
 */
export function bleedColour(data, w, h, reach = 4) {
  const solid = Math.round(RIM_SOLID[1] * 255), hole = Math.round(HOLE_ALPHA * 255);
  const done = new Uint8Array(w * h), want = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { const a = data[i * 4 + 3]; if (a >= solid) want[i] = 1; else if (a >= hole) done[i] = 1; }
  // Antialiased texels between a pane and the lead carry the lead's dark colour, so they take the panes' colour too.
  // Each pass marks texels that touch a solid or an edge and have a neighbour with lower alpha.
  // `want`: 1 solid, 2 edge, 3 edge found in this pass.
  for (let pass = 0; pass < EDGE_PASSES; pass++) {
    let added = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, a = data[i * 4 + 3];
      if (!done[i] || want[i]) continue;
      let nearSolid = false, lower = false;
      for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        const xx = x + k, yy = y + j;
        if ((!j && !k) || xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const ni = yy * w + xx, an = data[ni * 4 + 3];
        if (an >= solid || want[ni] === 2) nearSolid = true; else if (an >= hole && an < a - 5 && !want[ni]) lower = true;
      }
      if (nearSolid && lower) { want[i] = 3; added++; }
    }
    for (let i = 0; i < w * h; i++) if (want[i] === 3) want[i] = 2;
    if (!added) break;
  }
  for (let i = 0; i < w * h; i++) if (want[i] === 2) done[i] = 0;
  for (let step = 0; step < reach; step++) {
    const next = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (done[i] || !want[i]) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        const xx = x + k, yy = y + j;
        if ((j || k) && xx >= 0 && yy >= 0 && xx < w && yy < h && done[yy * w + xx]) { const o = (yy * w + xx) * 4; r += data[o]; g += data[o + 1]; b += data[o + 2]; n++; }
      }
      if (n) next.push([i, r / n, g / n, b / n]);
    }
    if (!next.length) break;
    for (const [i, r, g, b] of next) { data[i * 4] = Math.round(r); data[i * 4 + 1] = Math.round(g); data[i * 4 + 2] = Math.round(b); done[i] = 1; }
  }
  return data;
}

/** The pane map as an opaque grey row for the image's texture, below the widened copies. */
export function paneRow(data, w, h) {
  const P = paneMap(data, w, h), out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const v = Math.round(P[i] * 255); out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v; out[i * 4 + 3] = 255; }
  return out;
}

/**
 * Per texel, 1 inside a pane and 0 along the antialiased rim between a hole and a solid. The rim's part alpha and dark
 * colour would read as dark glass and outline every bar.
 */
export function paneMap(data, w, h) {
  const P = new Float32Array(w * h);
  const A = (x, y) => data[(Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4 + 3];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let lo = 255, hi = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const v = A(x + i, y + j); if (v < lo) lo = v; if (v > hi) hi = v; }
    // A rim is where a hole and a solid meet within a texel. A pane's edge against the lead still counts as pane.
    const holeish = Math.min(1, Math.max(0, (HOLE_ALPHA - lo / 255) / HOLE_ALPHA));
    const solidish = Math.min(1, Math.max(0, (hi / 255 - RIM_SOLID[0]) / (RIM_SOLID[1] - RIM_SOLID[0])));
    P[y * w + x] = 1 - holeish * solidish;
  }
  return P;
}

/** A nearest-texel reader for wallTexel, over straight RGBA { data, w, h }. It caches the pane map on `px`. */
export function pixelReader(px) {
  px.pane ??= paneMap(px.data, px.w, px.h);
  return (u, v) => {
    const x = Math.min(px.w - 1, Math.max(0, Math.floor(u * px.w))), y = Math.min(px.h - 1, Math.max(0, Math.floor(v * px.h)));
    const o = (y * px.w + x) * 4;
    return [px.data[o] / 255, px.data[o + 1] / 255, px.data[o + 2] / 255, px.data[o + 3] / 255, px.pane[y * px.w + x]];
  };
}
