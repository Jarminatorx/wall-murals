/**
 * Penumbra – Wall Murals: the geometry (pure: no Foundry, no PIXI).
 *
 * A mural is an image standing on a wall segment: along the wall from its
 * end a to its end b, up from the wall's bottom to its top (Wall Height), and
 * optionally `thickness` deep (centred on the wall's line). Every light that
 * reaches it sees it from where it is and throws its image onto the floor.
 *
 * Units: world px for x / y, and px for heights too (elevation × px per unit),
 * so one 3D space.
 *
 * How much light gets through to a floor point (transmissionAt, the same sums
 * as the GPU's fragment shader in mural-render.js): the ray from the floor
 * point to the light, clipped to the mural's box (along the wall, its height,
 * its thickness), sampled n times along the part inside:
 * - each sample gives T = (1 − Opacity × a) × mix(1, rgb, Glass × a) (0.6.0:
 *   Opacity is what the alpha stops, Glass how much the colour tints what's
 *   left: Opacity 1 Glass 0 a solid object; Opacity 0 Glass 1 stained glass);
 *   outside the image (Repeat off), Fill: Fill's colour × (1 − its Opacity);
 * - no thickness: one sample where the ray crosses the wall;
 * - with thickness (0.3.0): a solid, the image pushed straight through it.
 *   The ray is stepped from where it goes in to where it comes out, 1.5 steps
 *   per image texel it crosses (2 to MAX_SAMPLES), and lets through the least
 *   any step does, raised to max(1, its length in plan ÷ the thickness): face
 *   on, the image's own shadow; at a slant, one continuous shadow of every
 *   feature it crosses (no ghost copies); end on, darker the longer it is.
 * A footprint (convex, conservative) bounds where a mural's shadow can fall
 * from a light, so the GPU only shades there.
 */

export const MODULE_ID = "penumbra-wall-murals";

/** The most samples along a ray through a thick mural (the shader's loop bound). */
export const MAX_SAMPLES = 24;

/** Steps per image texel crossed inside a thick mural (a little over 1, so thin features are never stepped over). */
export const STEPS_PER_TEXEL = 1.5;

/**
 * Thickened copies of the image (0.4.0), so a step through a thick mural never jumps over a solid feature
 * when Quality (or a long grazing path) allows fewer steps than texels crossed: level k widens every
 * texel's alpha to the most over a window 2^k texels across and up (its colour: the window's, weighted by
 * alpha). A step that covers s texels reads level ceil(log2 s). Built once per image (dilate), stacked in one
 * texture (level 0 on top).
 */
export const LEVELS = 5;

/** The thickened copies of straight RGBA pixels `data` (w × h): [{ data, w, h }] for levels 0 … levels − 1. */
export function dilate(data, w, h, levels = LEVELS) {
  const out = [{ data: Uint8ClampedArray.from(data), w, h }];
  for (let k = 1; k < levels; k++) {
    const s = 2 ** k, lo = Math.floor(s / 2), hi = s - lo - 1;
    // Rows, then columns: the window's most alpha, and its colour weighted by alpha.
    const pass = (src, horizontal) => {
      const dst = new Float32Array(w * h * 5);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let a = 0, wsum = 0, r = 0, g = 0, b = 0;
        for (let d = -lo; d <= hi; d++) {
          const xx = horizontal ? Math.min(w - 1, Math.max(0, x + d)) : x, yy = horizontal ? y : Math.min(h - 1, Math.max(0, y + d));
          const o = (yy * w + xx) * 5;
          a = Math.max(a, src[o + 3]); wsum += src[o + 4]; r += src[o]; g += src[o + 1]; b += src[o + 2];
        }
        const o = (y * w + x) * 5;
        dst[o] = r; dst[o + 1] = g; dst[o + 2] = b; dst[o + 3] = a; dst[o + 4] = wsum;
      }
      return dst;
    };
    const start = new Float32Array(w * h * 5);
    for (let i = 0; i < w * h; i++) {
      const al = data[i * 4 + 3] / 255;
      start[i * 5] = data[i * 4] * al; start[i * 5 + 1] = data[i * 4 + 1] * al; start[i * 5 + 2] = data[i * 4 + 2] * al; start[i * 5 + 3] = al; start[i * 5 + 4] = al;
    }
    const both = pass(pass(start, true), false);
    const lvl = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const ws = both[i * 5 + 4];
      for (let c = 0; c < 3; c++) lvl[i * 4 + c] = ws > 1e-6 ? both[i * 5 + c] / ws : 0;
      lvl[i * 4 + 3] = Math.round(both[i * 5 + 3] * 255);
    }
    out.push({ data: lvl, w, h });
  }
  return out;
}

/** Which thickened copy a step that covers `spacing` texels reads (0 … levels − 1). */
export const levelFor = (spacing, levels) => (levels > 1 ? Math.min(levels - 1, Math.max(0, Math.ceil(Math.log2(Math.max(1, spacing)) - 1e-9))) : 0);


/**
 * A mural from its wall: ends a / b (px), bottom / top (px), thickness (px), and its look (lookFrom: Opacity and
 * Glass read as 0.6.0's independent pair unless `blend` says otherwise). Null if it has no length or no height.
 */
export function muralFrom({ ax, ay, bx, by, bottom, top, thickness = 0, u0 = 0, u1 = 1, clipBottom = -Infinity, clipTop = Infinity, ...look }) {
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
  // What casts: the image's own height, cut to [clipBottom, clipTop] (0.5.1: a door leaf rising into the lintel
  // or sinking into the floor; its image stays fixed to the leaf).
  const lo = Math.max(bottom, clipBottom), hi = Math.min(top, clipTop);
  if (!(len > 1e-6) || !(top > bottom) || !(hi > lo)) return null;
  const ex = dx / len, ey = dy / len;
  const L = lookFrom({ blend: 2, ...look });
  return {
    ax, ay, bx, by, len, ex, ey, nx: -ey, ny: ex,
    half: Math.max(0, Number(thickness) || 0) / 2,
    bottom, top, castBottom: lo, castTop: hi,
    // A piece of a door (0.5.0): the slice of the image it carries, from its end a (u0) to its end b (u1).
    u0: Number.isFinite(u0) ? u0 : 0, u1: Number.isFinite(u1) ? u1 : 1,
    look: L, glass: L.glass
  };
}

/**
 * How the image is used (0.2.0), defaults = the image as it is, once across the whole wall:
 * - opacity (0–2): × the image's alpha, how much light it stops (past 1 thickens see-through parts);
 * - glass (0–1): × the image's alpha, how much its colour tints the light that gets past (0.6.0: on its own,
 *   not tied to opacity; blendFrom reads older murals);
 * - brightness (0–2, ×), saturation (−1 grey … 1 boosted), contrast (−1 … 1): the colour (shows with Glass);
 * - fit (stretch / fit / cover; placeLook), repeat, scaleX / scaleY (the share of the wall one copy covers,
 *   about the wall's middle; negative mirrors), offsetX / offsetY (a share of the wall): where the image sits;
 * - fillColor, fillOpacity: the rest of the wall (no repeat), like Slow Doors' glass (fillTransmission).
 */
export const LOOK_DEFAULTS = Object.freeze({
  opacity: 1, glass: 0, brightness: 1, saturation: 0, contrast: 0, fit: "stretch", repeat: false, scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0,
  fillColor: "#ffffff", fillOpacity: 0
});
/** How the image meets its wall: stretched to it, fitted inside it keeping its shape, or covering it keeping its shape. */
export const FITS = Object.freeze(["stretch", "fit", "cover"]);

/** "#rrggbb" (or "#rgb") → [r, g, b] 0–1; anything else → white. */
export function rgbOf(hex) {
  let h = String(hex ?? "").trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.replace(/./g, c => c + c);
  if (!/^[0-9a-f]{6}$/i.test(h)) return [1, 1, 1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
}

/**
 * Opacity and Colour (Glass) as they cast. Since 0.6.0 (`blend: 2`) they're independent: Opacity × the image's alpha
 * is how much light it stops, Glass × the alpha how much its colour tints what gets through. Murals saved before
 * (no `blend`) had one model, (1 − o·a) + g·o·a·rgb; they're read as Opacity o·(1 − g), Glass o·g, which is the same
 * light at Glass 0 and 1 and close in between.
 */
export function blendFrom(o = {}) {
  const n = (v, d) => { const x = v === null || v === undefined || v === "" ? NaN : Number(v); return Number.isFinite(x) ? x : d; };
  let opacity = n(o.opacity, 1), glass = n(o.glass, 0);
  if (Number(o.blend) !== 2) { const op = opacity, g = Math.min(1, Math.max(0, glass)); opacity = op * (1 - g); glass = op * g; }
  return { opacity: Math.min(2, Math.max(0, opacity)), glass: Math.min(1, Math.max(0, glass)) };
}

export function lookFrom(o = {}) {
  const n = (v, d, lo, hi) => { const x = v === null || v === undefined || v === "" ? NaN : Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  const scale = v => { const x = n(v, 1, -100, 100); return Math.abs(x) < 1e-3 ? (x < 0 ? -1e-3 : 1e-3) : x; };
  // A look already read (fillR / fillG / fillB) reads back as it is.
  const fill = [o.fillR, o.fillG, o.fillB].every(Number.isFinite) ? [o.fillR, o.fillG, o.fillB].map(c => Math.min(1, Math.max(0, c))) : rgbOf(o.fillColor);
  return {
    ...blendFrom(o), brightness: n(o.brightness, 1, 0, 2), saturation: n(o.saturation, 0, -1, 1), contrast: n(o.contrast, 0, -1, 1),
    fit: FITS.includes(o.fit) ? o.fit : "stretch",
    repeat: o.repeat === true || o.repeat === "true", scaleX: scale(o.scaleX), scaleY: scale(o.scaleY), offsetX: n(o.offsetX, 0, -100, 100), offsetY: n(o.offsetY, 0, -100, 100),
    fillR: fill[0], fillG: fill[1], fillB: fill[2], fillOpacity: n(o.fillOpacity, 0, 0, 1)
  };
}

/**
 * The look on a wall of this shape: Fit turned into Scale. `wallAspect` = length ÷ height, `imageAspect` = width ÷ height.
 * Fit: the whole image inside the wall, its shape kept (bars of fill on two sides). Cover: the wall filled, its shape
 * kept (two sides cut off). Stretch (and unknown shapes): as it is.
 */
export function placeLook(look, wallAspect, imageAspect) {
  if (look.fit === "stretch" || !(wallAspect > 0) || !(imageAspect > 0)) return look;
  const r = imageAspect / wallAspect;   // > 1: the image is wider than the wall, for its height
  const out = { ...look };
  if ((look.fit === "fit") === (r > 1)) out.scaleY = look.scaleY / r; else out.scaleX = look.scaleX * r;
  return out;
}

/**
 * Where on the image a point of the wall (u along a → b, v down from the top, 0–1) falls: [u, v], or null (none).
 * Scale shrinks the image about the wall's middle (0.5: a window in the middle); Offset moves it, as a share of the
 * wall. `sway`: mural-motion.js's lean, as a share of the wall.
 */
export function imageUv(look, u, v, sway = 0) {
  // Sway: the image leans along the wall, its foot still, its top by `sway` (a share of the wall), curving up.
  if (sway) u -= sway * (1 - v) * (1 - v);
  const axis = (w, s, o) => {
    let q = (w - 0.5 - o) / Math.abs(s) + 0.5;
    if (look.repeat) q -= Math.floor(q);
    else if (q < 0 || q > 1) return null;
    return s < 0 ? 1 - q : q;
  };
  const iu = axis(u, look.scaleX, look.offsetX), iv = axis(v, look.scaleY, look.offsetY);
  return iu === null || iv === null ? null : [iu, iv];
}

/** An image texel [r, g, b, a] (not premultiplied) after Brightness, Saturation and Contrast (the alpha as it is). */
export function gradeTexel([r, g, b, a], look) {
  const k = look.brightness;
  let c = [r * k, g * k, b * k];
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  c = c.map(x => l + (x - l) * (1 + look.saturation));
  c = c.map(x => Math.min(1, Math.max(0, (x - 0.5) * (1 + look.contrast) + 0.5)));
  return [...c, a];
}

/**
 * The light past the wall outside the image (Repeat off): Fill, like Slow Doors' glass (edge.lightFilter): the light
 * × Fill's colour, dimmed by its Opacity (1: solid, 0: clear glass of that colour; white at 0: nothing there).
 */
export function fillTransmission(look) {
  const t = 1 - (look.fillOpacity ?? 0);
  return [(look.fillR ?? 1) * t, (look.fillG ?? 1) * t, (look.fillB ?? 1) * t];
}

/** A lamp at (x, y, z) over a floor at `floor`, reaching `radius` px. z must be above the floor. */
export function pointRig({ x, y, z, floor = 0, radius }) {
  return { kind: "point", x, y, z: Math.max(z, floor + 1), floor, radius };
}

/** Parallel light from `toLight` (screen degrees, 0 = east, 90 = south) at `altitude` degrees. */
export function directionalRig({ toLight, altitude, floor = 0 }) {
  const t = toLight * Math.PI / 180, a = Math.min(89.9, Math.max(0.5, altitude)) * Math.PI / 180;
  return { kind: "directional", dx: Math.cos(t) * Math.cos(a), dy: Math.sin(t) * Math.cos(a), dz: Math.sin(a), floor };
}

/** Does this light's light cross this mural at all? */
export function relevant(m, rig) {
  if (!m || !(castTop(m) > rig.floor)) return false;
  if (rig.kind === "directional") return true;
  if (!(castBottom(m) < rig.z)) return false;   // all of it above the lamp: light reaches the floor under it
  return segDist(rig.x, rig.y, m.ax, m.ay, m.bx, m.by) <= rig.radius + m.half;
}

/** The ray from a floor point towards the light: origin O and step V (t from 0 to 1). */
export function rayFrom(m, rig, px, py) {
  const O = [px, py, rig.floor];
  if (rig.kind === "point") return { O, V: [rig.x - px, rig.y - py, rig.z - rig.floor] };
  // Directional: as far along the light as it takes to clear the mural's top.
  const k = (m.top - rig.floor + 1) / Math.max(rig.dz, 1e-3);
  return { O, V: [rig.dx * k, rig.dy * k, rig.dz * k] };
}

/** Clip [lo, hi] to where f0 + t·fv lies within [a, b]. */
function clipLinear(f0, fv, a, b, r) {
  if (Math.abs(fv) < 1e-9) { if (f0 < a || f0 > b) { r.lo = 1; r.hi = 0; } return; }
  const t1 = (a - f0) / fv, t2 = (b - f0) / fv;
  r.lo = Math.max(r.lo, Math.min(t1, t2));
  r.hi = Math.min(r.hi, Math.max(t1, t2));
}

/** One sample's transmission from an image texel [r, g, b, a] (not premultiplied). */
export function texelTransmission([r, g, b, a], { opacity = 1, glass = 0 } = {}) {
  // Opacity: what the alpha stops (grey). Glass: how far the light that's left takes the texel's colour.
  const pass = 1 - Math.min(1, a * opacity), tint = Math.min(1, glass * a);
  return [r, g, b].map(c => Math.min(1, Math.max(0, pass * (1 - tint + tint * c))));
}

/**
 * How much light reaches floor point (px, py) past this mural: [r, g, b], 0–1.
 * `sample(u, v)` reads the image (u across it, v down it, 0–1), [r, g, b, a] not premultiplied; the mural's
 * look places and grades it (imageUv, gradeTexel).
 * The shader in mural-render.js does the same sums.
 */
export function transmissionAt(m, rig, px, py, sample, { texW = 256, texH = 256, maxSteps = MAX_SAMPLES, levels = 1 } = {}) {
  const { O, V } = rayFrom(m, rig, px, py);
  const r = { lo: 0, hi: 1 };
  clipLinear(O[2], V[2], castBottom(m), castTop(m), r);
  const rx = O[0] - m.ax, ry = O[1] - m.ay;
  const ve = V[0] * m.ex + V[1] * m.ey;
  clipLinear(rx * m.ex + ry * m.ey, ve, 0, m.len, r);
  const d0 = rx * m.nx + ry * m.ny, dv = V[0] * m.nx + V[1] * m.ny;
  const thin = m.half < 1e-3;
  if (thin) {
    if (Math.abs(dv) < 1e-9) return [1, 1, 1];
    const tc = -d0 / dv;
    if (tc < r.lo || tc > r.hi) return [1, 1, 1];
    r.lo = r.hi = tc;
  } else clipLinear(d0, dv, -m.half, m.half, r);
  if (r.hi < r.lo) return [1, 1, 1];
  const look = m.look ?? LOOK_DEFAULTS;
  const span = r.hi - r.lo, n = thin ? 1 : steps(m, look, span, ve, V[2], texW, texH, maxSteps);
  // The thickened copy that keeps each step from jumping over a feature (`sample(u, v, level)`).
  const level = thin ? 0 : levelFor(texelsCrossed(m, look, span, ve, V[2], texW, texH) / n, levels);
  // A solid: the image pushed straight through the thickness. The light through it is the least that gets
  // past any step (a solid feature anywhere on the way stops it: crisp, one continuous shadow), darkened
  // further only for a path longer than the thickness (end on): (min T)^(max(1, path in plan ÷ thickness)).
  const k = thin ? 1 : Math.max(1, span * Math.hypot(V[0], V[1]) / (2 * m.half));
  const least = [1, 1, 1];
  for (let i = 0; i < n; i++) {
    const t = r.lo + span * (i + 0.5) / n;
    const x = O[0] + t * V[0], y = O[1] + t * V[1], z = O[2] + t * V[2];
    const u = pieceU(m, ((x - m.ax) * m.ex + (y - m.ay) * m.ey) / m.len), v = (m.top - z) / (m.top - m.bottom);
    const iuv = imageUv(look, u, v, m.sway ?? 0);
    const T = iuv ? texelTransmission(gradeTexel(sample(iuv[0], iuv[1], level), look), look) : look.repeat ? [1, 1, 1] : fillTransmission(look);
    for (let c = 0; c < 3; c++) least[c] = Math.min(least[c], T[c]);
  }
  return least.map(v => Math.max(0, v) ** k);
}

/**
 * How many steps a ray takes through a thick mural: one and a half per image texel its path crosses inside
 * (along the wall and up it, through Scale), at least 2, at most maxSteps (Quality; never past MAX_SAMPLES). A steep or long path, or an
 * image stretched small, gets more.
 */
export function steps(m, look, span, ve, vz, texW, texH, maxSteps = MAX_SAMPLES) {
  return Math.min(Math.min(MAX_SAMPLES, maxSteps), Math.max(2, Math.ceil(texelsCrossed(m, look, span, ve, vz, texW, texH) * STEPS_PER_TEXEL) + 1));
}

/** The heights that cast (the image's, cut to its clip); murals made before 0.5.1 cast their whole height. */
export const castBottom = m => m.castBottom ?? m.bottom;
export const castTop = m => m.castTop ?? m.top;

/** Where along the whole image (0–1) a point along this piece (0–1) falls: its slice [u0, u1]. */
export const pieceU = (m, t) => (m.u0 ?? 0) + ((m.u1 ?? 1) - (m.u0 ?? 0)) * t;

/** How many image texels a path through the mural crosses (the most of along the wall and up it). */
export function texelsCrossed(m, look, span, ve, vz, texW, texH) {
  const du = Math.abs(span * ve) / m.len * Math.abs((m.u1 ?? 1) - (m.u0 ?? 0)) * texW / Math.abs(look.scaleX);
  const dv = Math.abs(span * vz) / (m.top - m.bottom) * texH / Math.abs(look.scaleY);
  return Math.max(du, dv);
}

/**
 * Where this mural's shadow can fall from this light: a convex polygon (flat
 * [x, y, …], world px), a little larger than needed, or null for "anywhere
 * in reach" (a lamp inside the mural, or with it all round).
 */
export function footprint(m, rig) {
  const zs = [Math.max(castBottom(m), rig.floor), castTop(m)];
  const offs = m.half > 0 ? [-m.half, m.half] : [0];
  const corners = [];
  for (const o of offs) for (const [x, y] of [[m.ax, m.ay], [m.bx, m.by]]) for (const z of zs) corners.push([x + o * m.nx, y + o * m.ny, z]);
  const pts = corners.map(([x, y]) => [x, y]);
  if (rig.kind === "directional") {
    const hx = rig.dx / rig.dz, hy = rig.dy / rig.dz;
    for (const [x, y, z] of corners) pts.push([x - (z - rig.floor) * hx, y - (z - rig.floor) * hy]);
    return grow(hull(pts), 2);
  }
  // A lamp inside the mural's box (in plan): its shadow goes every way.
  const lx = rig.x - m.ax, ly = rig.y - m.ay, along = lx * m.ex + ly * m.ey, across = lx * m.nx + ly * m.ny;
  if (along >= -1 && along <= m.len + 1 && Math.abs(across) <= m.half + 1) return null;
  const far = rig.radius * 1.05, h = rig.z - rig.floor;
  let clamped = false;
  for (const [x, y, z] of corners) {
    const dx = x - rig.x, dy = y - rig.y, d = Math.hypot(dx, dy);
    if (!(d > 1e-6)) return null;
    let s = z < rig.z - 1e-6 ? h / (rig.z - z) : Infinity;
    if (s * d > far) { s = far / d; clamped = true; }
    pts.push([rig.x + s * dx, rig.y + s * dy]);
  }
  if (clamped) {
    // The far side follows the light's edge: arc points (every 10°) between the corners' outermost directions.
    const mid = Math.atan2((m.ay + m.by) / 2 - rig.y, (m.ax + m.bx) / 2 - rig.x);
    let lo = Infinity, hi = -Infinity;
    for (const [x, y] of corners) {
      let a = Math.atan2(y - rig.y, x - rig.x) - mid;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      lo = Math.min(lo, a); hi = Math.max(hi, a);
    }
    if (hi - lo >= Math.PI - 0.01) return null;
    const steps = Math.max(1, Math.ceil((hi - lo) / (Math.PI / 18)));
    for (let i = 0; i <= steps; i++) {
      const a = mid + lo + (hi - lo) * i / steps;
      pts.push([rig.x + far * Math.cos(a), rig.y + far * Math.sin(a)]);
    }
  }
  return grow(hull(pts), 2);
}

/** Convex hull (monotone chain), flat [x, y, …], counter-clockwise in screen terms. */
export function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p.flat();
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), q) <= 0) lower.pop(); lower.push(q); }
  for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), q) <= 0) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1)).flat();
}

/** A convex polygon pushed out by `by` px from its centre (cheap padding). */
function grow(flat, by) {
  const n = flat.length / 2;
  if (n < 3) return flat;
  let cx = 0, cy = 0;
  for (let i = 0; i < flat.length; i += 2) { cx += flat[i]; cy += flat[i + 1]; }
  cx /= n; cy /= n;
  const out = [];
  for (let i = 0; i < flat.length; i += 2) {
    const dx = flat[i] - cx, dy = flat[i + 1] - cy, d = Math.hypot(dx, dy) || 1;
    out.push(flat[i] + by * dx / d, flat[i + 1] + by * dy / d);
  }
  return out;
}

/** Is (x, y) inside a convex polygon (flat, either winding)? */
export function insideConvex(flat, x, y) {
  let sign = 0;
  for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) {
    const c = (flat[i] - flat[j]) * (y - flat[j + 1]) - (flat[i + 1] - flat[j + 1]) * (x - flat[j]);
    if (Math.abs(c) < 1e-9) continue;
    const s = Math.sign(c);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

/**
 * The mask's world rect and size for a set of footprints (null = the whole
 * bound), within `bound` [x, y, w, h]: on a grid of `texel` px (at least
 * minTexel, doubled until the longest side fits maxSide), so a light that
 * moves a little keeps its texels where they were. Null if nothing's inside.
 */
export function maskLayout(footprints, bound, { minTexel = 2, maxSide = 1024 } = {}) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const f of footprints) {
    if (f === null) { x0 = bound[0]; y0 = bound[1]; x1 = bound[0] + bound[2]; y1 = bound[1] + bound[3]; break; }
    for (let i = 0; i < f.length; i += 2) { x0 = Math.min(x0, f[i]); x1 = Math.max(x1, f[i]); y0 = Math.min(y0, f[i + 1]); y1 = Math.max(y1, f[i + 1]); }
  }
  x0 = Math.max(x0, bound[0]); y0 = Math.max(y0, bound[1]);
  x1 = Math.min(x1, bound[0] + bound[2]); y1 = Math.min(y1, bound[1] + bound[3]);
  if (!(x1 > x0 && y1 > y0)) return null;
  let texel = minTexel;
  while (Math.max(x1 - x0, y1 - y0) / texel > maxSide) texel *= 2;
  const gx0 = Math.floor(x0 / texel) * texel, gy0 = Math.floor(y0 / texel) * texel;
  const tw = Math.max(1, Math.ceil((x1 - gx0) / texel)), th = Math.max(1, Math.ceil((y1 - gy0) / texel));
  return { rect: [gx0, gy0, tw * texel, th * texel], tw, th, texel };
}

/** Distance from (px, py) to the segment a–b. */
export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  const t = L2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / L2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/**
 * A core door's leaves at rest, closed or open: [{ segment: [ax, ay, bx, by], u: [u0, u1] }] (0.6.0). Slow Doors'
 * own leaf layout (its edges follow it, and it matches core's door pictures), given by Slow Doors 1.44.1 for doors
 * without it; equal to Slow Doors' own in 180 combinations of type, double, direction, strength and state.
 * u: the slice of the door image the leaf carries; empty when slid into the wall (skip it). Ascend / Descend:
 * one leaf along the wall; open, its bottom / top shift by the door's height (coreDoorHeights).
 * `wall`: { c, ds, animation }; `OPEN`: CONST.WALL_DOOR_STATES.OPEN.
 */
export function coreDoorLeaves(wall, OPEN = 1) {
  const [x1, y1, x2, y2] = wall.c;
  const a = wall.animation ?? {};
  const type = a.type === "ascend" || a.type === "descend" ? "slide" : (a.type || "swing");
  const s = a.strength ?? 1, dir = Number(a.direction ?? 1), rev = dir === 2 || dir === -1;
  const t = Number(wall.ds) === OPEN ? 1 : 0;
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const turn = (px, py, cx, cy, ang) => [cx + (px - cx) * Math.cos(ang) - (py - cy) * Math.sin(ang), cy + (px - cx) * Math.sin(ang) + (py - cy) * Math.cos(ang)];
  const ang = (Math.PI / 2) * s * t;
  // Ascend / Descend: the leaf stays along the wall; it moves up or down (coreDoorHeights).
  if (a.type === "ascend" || a.type === "descend") return [{ segment: [x1, y1, x2, y2], u: [0, 1] }];
  if (!a.double) {
    if (type === "swing") return [{ segment: [x1, y1, ...turn(x2, y2, x1, y1, rev ? -ang : ang)], u: [0, 1] }];
    if (type === "swivel") return [{ segment: [...turn(x1, y1, mx, my, ang * dir), ...turn(x2, y2, mx, my, ang * dir)], u: [0, 1] }];
    if (type === "slide") {
      const f = t * s, shown = Math.min(Math.max(f, 0), 1);
      return rev ? [{ segment: [x1 + f * (x2 - x1), y1 + f * (y2 - y1), x2, y2], u: [0, 1 - shown] }]
                 : [{ segment: [x1, y1, x2 + f * (x1 - x2), y2 + f * (y1 - y2)], u: [shown, 1] }];
    }
    return [{ segment: [x1, y1, x2, y2], u: [0, 1] }];
  }
  if (type === "swing") {
    const A = rev ? -ang : ang, B = rev ? ang : -ang;
    return [{ segment: [x1, y1, ...turn(mx, my, x1, y1, A)], u: [0, 0.5] }, { segment: [...turn(mx, my, x2, y2, B), x2, y2], u: [0.5, 1] }];
  }
  if (type === "swivel") {
    const g = ang * dir, ax = (x1 + mx) / 2, ay = (y1 + my) / 2, bx = (mx + x2) / 2, by = (my + y2) / 2;
    return [{ segment: [...turn(x1, y1, ax, ay, g), ...turn(mx, my, ax, ay, g)], u: [0, 0.5] },
            { segment: [...turn(mx, my, bx, by, -g), ...turn(x2, y2, bx, by, -g)], u: [0.5, 1] }];
  }
  if (type === "slide") {
    const f = t * s, shown = Math.min(Math.max(f, 0), 1) * 0.5;
    return [{ segment: [x1, y1, mx + f * (x1 - mx), my + f * (y1 - my)], u: [shown, 0.5] },
            { segment: [mx + f * (x2 - mx), my + f * (y2 - my), x2, y2], u: [0.5, 1 - shown] }];
  }
  return [{ segment: [x1, y1, x2, y2], u: [0, 1] }];
}

/** An open core Ascend / Descend door's leaf heights: raised or sunk by the door's height ({ bottom, top }, or null). */
export function coreDoorHeights(wall, bottom, top, OPEN = 1) {
  const type = wall.animation?.type;
  if (Number(wall.ds) !== OPEN || (type !== "ascend" && type !== "descend")) return null;
  const h = (top - bottom) * (wall.animation?.strength ?? 1);
  return type === "ascend" ? { bottom: bottom + h, top: top + h } : { bottom: bottom - h, top: top - h };
}

/** Does this piece carry any of the image (a leaf slid into the wall carries none)? */
export const carriesImage = p => Array.isArray(p?.u) && p.u.length >= 2 && p.u.every(Number.isFinite) && Math.abs(p.u[1] - p.u[0]) > 1e-4;
