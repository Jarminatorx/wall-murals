import { footprint, groupTransmission, insideConvex, maskLayout, relevant, solidAlpha } from "../../../support/core.js";
import { check, paintMask } from "./lab.js";

const CLOSE = 0.06;
const BOUND = [-600, -600, 1600, 1600];

const errorOf = (got, want) => Math.max(...got.map((value, c) => Math.abs(value - want[c])));

/** The items as the painter adds them up: those of a group in one line, each other alone. */
const linesOf = items => [...items.filter(item => !item.group).map(item => [item]), ...Object.values(Object.groupBy(items.filter(item => item.group), item => item.group))];

/** The mask's four channels at a floor point by the CPU. `scale` stretches the picture, and with it a thick mural's step count. */
function wantedAt({ lines, rig, source, options }, x, y, scale = 1) {
  const { w, h } = source.picture, { sample, levels, blur } = source;
  let light = [1, 1, 1], alpha = 1;
  for (const line of lines) {
    const murals = line.filter(item => !item.footprint || insideConvex(item.footprint, x, y)).map(item => item.mural);
    const T = groupTransmission(murals, rig, x, y, sample, { ...options, texW: w * scale, texH: h * scale, levels, blur });
    light = light.map((value, c) => value * T[c]);
    alpha *= solidAlpha(T.solid);
  }
  return [...light, alpha];
}

/**
 * At an edge between two texels, or where a thick mural's step count rounds up, the GPU and the CPU can land on either
 * side. True when the CPU gives `got` a third of a mask texel away, or at a step count close by.
 */
function matchesNearby(scene, x, y, got) {
  const d = scene.layout.texel / 3;
  return [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d], [d, -d], [-d, d]].some(([dx, dy]) => errorOf(got, wantedAt(scene, x + dx, y + dy)) <= CLOSE)
    || [0.97, 0.985, 1.015, 1.03].some(scale => errorOf(got, wantedAt(scene, x, y, scale)) <= CLOSE);
}

function tallyOf(scene, pixels) {
  const { rect: [left, top], tw, th, texel } = scene.layout, tally = { texels: tw * th, bad: [], flips: 0, error: 0, shaded: 0 };
  for (let i = 0; i < tw * th; i++) {
    const x = left + (i % tw + 0.5) * texel, y = top + (Math.floor(i / tw) + 0.5) * texel;
    const got = Array.from(pixels.subarray(i * 4, i * 4 + 4), value => value / 255), want = wantedAt(scene, x, y), error = errorOf(got, want);
    tally.error += error;
    if (want[0] < 0.9) tally.shaded++;
    if (error <= CLOSE) continue;
    if (matchesNearby(scene, x, y, got)) tally.flips++;
    else tally.bad.push({ x, y, got, want });
  }
  return tally;
}

/**
 * Paints a mask and compares it with the CPU, texel by texel. `groups` holds the indices of murals that add up as one
 * line, and `shadow: false` allows light with no shade in it. Any other key is an option of the painter.
 */
export function compare(name, { rig, murals, source, bound = BOUND, groups = [], shadow = true, ...more }) {
  const options = { maxSteps: 24, lightSamples: 1, ...more };
  const groupOf = i => { const k = groups.findIndex(group => group.includes(i)); return k < 0 ? null : `g${k}`; };
  const items = murals.map((mural, i) => ({ mural, texture: source.texture, footprint: footprint(mural, rig), group: groupOf(i) })).filter(({ mural }) => relevant(mural, rig));
  const layout = maskLayout(items.map(item => item.footprint), bound, { minTexel: 4, maxSide: 256 });
  const { texels, bad, flips, error, shaded } = tallyOf({ lines: linesOf(items), rig, source, options, layout }, paintMask(layout, rig, items, options));
  check(`${name}: matches the CPU`, bad.length / texels < 0.002 && flips / texels < 0.05 && error / texels < 0.01,
    `bad ${bad.length}/${texels} edge flips ${flips} mean ${(error / texels).toFixed(4)} first bad ${JSON.stringify(bad[0])}`);
  if (shadow) check(`${name}: has a shadow`, shaded > 20, `shaded ${shaded}`);
}
