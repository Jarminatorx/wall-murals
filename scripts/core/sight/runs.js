import { wallTexel } from "../look/wall-texel.js";

/*
 * Foundry's sight is flat, so the mural is read along one row, at the viewer's eye level. `open` and `limited` are the
 * least shares of sight that pass as open and as Limited. The rest are in grid squares: the row averages over ± eyeBand
 * up and down and `smooth` along, and a run narrower than minRun joins its neighbours. Quality has no say in it.
 */
export const SIGHT = Object.freeze({ open: 0.4, limited: 0.15, eyeBand: 0.15, smooth: 0.2, minRun: 0.25 });

/** Half the width of the sight ramp centred on SIGHT.limited, as a share of the light let through. */
export const EYE_CUT_W = 0.05;

/** Sight hides what passes less than this share. */
export const SOLID_CUT = 0.05;

/** The sight let through per column along row `v` (0 top, 1 bottom). A row off the wall sees over or under it: all open. */
export function sightProfile(look, read, { columns = 64, v = 0.5, vBand = 0, solid = false } = {}) {
  const out = new Float32Array(columns);
  if (!(v >= 0 && v <= 1)) return out.fill(1);
  const rows = vBand > 0 ? [-1, -0.5, 0, 0.5, 1].map(k => Math.min(1, Math.max(0, v + k * vBand))) : [v];
  for (let i = 0; i < columns; i++) {
    const u = (i + 0.5) / columns;
    let s = 0;
    for (const vv of rows) s += wallTexel(look, u, vv, 0, 0, 0, read, { solid, eye: true })[0];
    out[i] = s / rows.length;
  }
  return out;
}

/** The profile as runs that cover the wall, `from` and `to` in shares of it. `lenUnits` is its length in grid squares. */
export function sightRuns(profile, lenUnits, { open = SIGHT.open, limited = SIGHT.limited, smooth = SIGHT.smooth, minRun = SIGHT.minRun } = {}) {
  const n = profile.length;
  if (!n) return [];
  const per = lenUnits > 0 ? n / lenUnits : n;   // columns per grid square
  const r = Math.max(0, Math.round(smooth * per / 2));
  const kinds = [];
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) { s += profile[k]; c++; }
    const m = s / c;
    kinds.push(m >= open ? "open" : m >= limited ? "limited" : "block");
  }
  let runs = [];
  for (let i = 0; i < n; i++) {
    if (runs.length && runs.at(-1).kind === kinds[i]) runs.at(-1).to = i + 1;
    else runs.push({ from: i, to: i + 1, kind: kinds[i] });
  }
  // The narrowest run goes first and joins its wider neighbour.
  const least = Math.max(1, minRun * per);
  for (;;) {
    let k = -1;
    runs.forEach((x, i) => { if (runs.length > 1 && x.to - x.from < least && (k < 0 || x.to - x.from < runs[k].to - runs[k].from)) k = i; });
    if (k < 0) break;
    const L = runs[k - 1], R = runs[k + 1];
    const into = !L ? R : !R ? L : L.kind === R.kind ? L : (L.to - L.from >= R.to - R.from ? L : R);
    runs[k].kind = into.kind;
    const merged = [];
    for (const x of runs) { if (merged.length && merged.at(-1).kind === x.kind) merged.at(-1).to = x.to; else merged.push({ ...x }); }
    runs = merged;
  }
  return runs.map(x => ({ from: x.from / n, to: x.to / n, kind: x.kind }));
}

/** Eye level as a row of the wall: 0 at its top, 1 at its bottom, outside that over or under it. */
export const eyeRow = (eye, bottom, top) => (top > bottom ? (top - eye) / (top - bottom) : -1);

/** The stretches of a wall that pass any sight, open and Limited merged, as shares along it. */
export function paneSpans(runs) {
  const spans = [];
  for (const r of runs ?? []) {
    if (r.kind === "block") continue;
    if (spans.length && Math.abs(spans.at(-1)[1] - r.from) < 1e-9) spans.at(-1)[1] = r.to;
    else spans.push([r.from, r.to]);
  }
  return spans;
}
