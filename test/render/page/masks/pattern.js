import { animatedLook, makePattern, patternSize, placeLook } from "../../../support/core.js";
import { check, farPoint, muralAlong, paintOne, rowOf, wholeLayout } from "./lab.js";
import { blurredTexture } from "./pictures.js";

const LAYOUT = wholeLayout([0, 200, 640, 400]);

/** An 8 ft wall, 80 px a foot, of 1 ft bars every 2 ft. A bar covers x 280 to 360, and a gap x 200 to 280. */
function barsMural(more) {
  const m = muralAlong([0, 200, 640, 200], { top: 100, source: "pattern", pattern: "bars", patternSize: 1, patternGap: 1, ...more });
  return { ...m, look: placeLook(m.look, 6.4, 1, { w: 8, h: 1.25 }) };
}

function barsTexture() {
  const spec = { pattern: "bars", size: 1, gap: 1, seed: 1 }, { W, H, ppu } = patternSize(spec);
  return blurredTexture({ data: makePattern(spec, W, H, ppu), w: W, h: H });
}

function checkCast(texture) {
  const cast = more => paintOne(LAYOUT, farPoint(320, 0, 300), { mural: barsMural(more), texture });
  const barAndGap = at => [at(320, 250), at(232, 250)];
  const plain = cast({}), [bar, gap] = barAndGap(plain), [invertedBar, invertedGap] = barAndGap(cast({ alphaInvert: true })), none = barAndGap(cast({ alphaGain: 0 }));
  check("pattern: a bar blocks, the gap beside it passes", bar < 30 && gap > 225, `${bar} ${gap}`);
  check("pattern: Invert swaps them", invertedBar > 225 && invertedGap < 30, `${invertedBar} ${invertedGap}`);
  check("pattern: Gain 0, nothing stopped", Math.min(...none) > 240, none);
  const floorRow = at => rowOf(at, 250, [8, 632]);
  const turned = floorRow(cast({ rotation: 90 })), low = Math.min(...turned), high = Math.max(...turned);
  check("pattern: Rotation 90 lays the bars along the wall (the floor row even)", high - low < 40, `${low} ${high}`);
  const dark = floorRow(plain).map(value => value < 60), first = dark.indexOf(true), last = dark.lastIndexOf(true);
  check("pattern: upright, stripes to both ends", first >= 0 && first < 20 && last > dark.length - 20, `${first} ${last} of ${dark.length}`);
}

function checkSwirledSight(texture) {
  const seen = more => {
    const m = barsMural(more), look = animatedLook(m.look, 0, { lenPx: 640, heightPx: 100, grid: 80 }, { still: true });
    const at = paintOne(LAYOUT, farPoint(320, 120, 50), { mural: { ...m, look }, texture }, { eye: true });
    return Array.from({ length: LAYOUT.th }, (_, row) => rowOf(at, 202 + row * 4, [2, 640])).flat();
  };
  const still = seen({}), swirled = seen({ swirl: 180, swirlRadius: 2 }), most = Math.max(...still.map((value, i) => Math.abs(value - swirled[i])));
  check("sight: Swirl bends the eye shadow", most > 100, most);
}

export function checkPattern() {
  const texture = barsTexture();
  checkCast(texture);
  checkSwirledSight(texture);
}
