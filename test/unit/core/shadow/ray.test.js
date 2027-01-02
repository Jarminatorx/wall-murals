import { describe } from "vitest";
import { check } from "../../../support/checks.js";
import * as G from "../../../support/core.js";
import { grey, mural, near, smooth, solid, wall } from "../../../support/shapes.js";

describe("a directional light", () => {
  for (const alt of [45, 30, 60]) {
    const rig = G.directionalRig({ toLight: 270, altitude: alt, floor: 0 });   // light to the north: shadow to the south (+y)
    const L = 100 / Math.tan(alt * Math.PI / 180);
    const m = wall();
    check(`dir ${alt}: shadowed just inside`, G.transmissionAt(m, rig, 200, L * 0.95, solid)[0] < 1e-3);
    check(`dir ${alt}: lit just past`, G.transmissionAt(m, rig, 200, L * 1.05, solid)[0] > 0.999);
    check(`dir ${alt}: lit on the light's side`, G.transmissionAt(m, rig, 200, -10, solid)[0] > 0.999);
  }
});

describe("a lamp", () => {
  const D = 200, Lz = 300, h = 100;   // lamp 200 px north of the wall, 300 px up
  const rig = G.pointRig({ x: 200, y: -D, z: Lz, floor: 0, radius: 2000 });
  const end = D * Lz / (Lz - h) - D;   // the shadow's far end, measured from the wall
  const m = wall();
  check("lamp above: shadowed inside", G.transmissionAt(m, rig, 200, end * 0.97, solid)[0] < 1e-3);
  check("lamp above: lit past the end", G.transmissionAt(m, rig, 200, end * 1.03, solid)[0] > 0.999);
  const low = G.pointRig({ x: 200, y: -D, z: 60, floor: 0, radius: 2000 });
  check("lamp below the top: shadow goes on", G.transmissionAt(m, low, 200, 1500, solid)[0] < 1e-3);
  check("lamp below the bottom: not relevant", !G.relevant(mural({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 80, top: 150 }), low));
  check("lamp far away: not relevant", !G.relevant(m, G.pointRig({ x: 200, y: -3000, z: 300, floor: 0, radius: 500 })));
  // A hanging mural: light passes under it near the wall.
  const hang = mural({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 50, top: 100 });
  check("hanging: lit right behind", G.transmissionAt(hang, rig, 200, 5, solid)[0] > 0.999);
  check("hanging: shadowed further out", G.transmissionAt(hang, rig, 200, 100, solid)[0] < 1e-3);
});

describe("a thin mural", () => {
  const m = mural({ ax: 50, ay: 30, bx: 330, by: 170, bottom: 10, top: 140 });
  const rigs = [G.pointRig({ x: 120, y: -150, z: 220, floor: 0, radius: 3000 }), G.directionalRig({ toLight: 250, altitude: 40, floor: 0 })];
  let worst = 0;
  for (const rig of rigs) {
    for (let k = 0; k < 400; k++) {
      const px = -200 + ((k * 37) % 41) * 20, py = -100 + ((k * 53) % 29) * 20;
      const got = G.transmissionAt(m, rig, px, py, smooth);
      // Independent: march the ray, find the crossing of the wall's plane by sign change, sample there.
      const { O, V } = G.rayFrom(m, rig, px, py);
      const side = t => (O[0] + t * V[0] - m.ax) * m.nx + (O[1] + t * V[1] - m.ay) * m.ny;
      let want = [1, 1, 1];
      const N = 4000;
      for (let i = 0; i < N; i++) {
        const t0 = i / N, t1 = (i + 1) / N;
        if (Math.sign(side(t0)) === Math.sign(side(t1)) || side(t0) === 0) continue;
        const t = t0 + (t1 - t0) * side(t0) / (side(t0) - side(t1));
        const x = O[0] + t * V[0], y = O[1] + t * V[1], z = O[2] + t * V[2];
        const u = ((x - m.ax) * m.ex + (y - m.ay) * m.ey) / m.len;
        if (u < 0 || u > 1 || z < m.bottom || z > m.top) break;
        want = G.texelTransmission(smooth(u, (m.top - z) / (m.top - m.bottom)), m.look);
        break;
      }
      worst = Math.max(worst, ...got.map((g, c) => Math.abs(g - want[c])));
    }
  }
  check("thin: matches an independent ray march", worst < 2e-3, `worst ${worst}`);
});

describe("a thick mural", () => {
  const thick = wall({ thickness: 20 });
  const rig = G.directionalRig({ toLight: 270, altitude: 45, floor: 0 });
  // An image that changes only along the wall: face on, the ray keeps its u, so thick = thin exactly.
  const alongOnly = u => [0.4, 0.6, 0.2, 0.2 + 0.7 * (0.5 + 0.5 * Math.sin(9 * u))];
  let worst = 0;
  for (let k = 0; k < 40; k++) {
    const px = 30 + k * 9, py = 25 + (k % 5) * 12;
    const a = G.transmissionAt(thick, rig, px, py, alongOnly), b = G.transmissionAt(wall(), rig, px, py - 0, alongOnly);
    worst = Math.max(worst, ...a.map((v, c) => Math.abs(v - b[c])));
  }
  check("thick face on: the image's own shadow (no darker)", worst < 0.03, `worst ${worst}`);
  // Light straight along the wall: a thin mural casts nothing; a thick one is a solid, darker the longer the path.
  const along = G.directionalRig({ toLight: 180, altitude: 45, floor: 0 });   // light to the west: shadow east, past b
  check("end on: thin casts nothing", G.transmissionAt(wall(), along, 450, 0, solid)[0] > 0.999);
  check("end on: thick casts its end", G.transmissionAt(thick, along, 450, 0, solid)[0] < 1e-3);
  // From (450, 0) the ray enters the end at x = 400 (z = 50) and leaves through the top at x = 350: 50 px of path.
  const g = G.transmissionAt(thick, along, 450, 0, grey)[0];
  check("end on: half see-through goes as 0.5^(path ÷ thickness)", near(g, 0.5 ** (50 / 20), 0.01), g);
  // 1 ft deep (20 px), lamp 22 ft up (440), 15 ft tall (300), a thin opaque rail across it
  // (v 0.45–0.55, z 135–165). The front (5 px) throws it to y 37–52, the back to 52–68: one continuous
  // shadow between, no ghost copies or gaps. The lamp stands to one side, so half of the thickness stops its light.
  const rail = (u, v) => [0, 0, 0, v >= 0.45 && v <= 0.55 ? 1 : 0];
  const m1 = mural({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 300, thickness: 20 });
  const lamp = G.pointRig({ x: 200, y: -100, z: 440, floor: 0, radius: 3000 });
  let gaps = 0, spill = 0;
  for (let y = 39; y <= 65; y += 0.5) if (G.transmissionAt(m1, lamp, 200, y, rail, { texW: 64, texH: 64 })[0] > 0.05) gaps++;
  for (const y of [15, 22, 30, 75, 84, 95]) if (G.transmissionAt(m1, lamp, 200, y, rail, { texW: 64, texH: 64 })[0] < 0.95) spill++;
  check("thick at a slant: one continuous smear, no gaps", gaps === 0, `gaps ${gaps}`);
  check("thick at a slant: nothing past its two faces", spill === 0, `spill ${spill}`);
  // Steps: more for a longer or steeper path, at least 2, at most MAX_SAMPLES.
  const L = G.lookFrom({});
  const few = G.steps(m1, L, 0.01, 10, 10, 64, 64), many = G.steps(m1, L, 0.2, 10, 200, 64, 64), cap = G.steps(m1, L, 1, 400, 4000, 512, 512);
  check("steps: grow with the path", few >= 2 && many > few && cap === G.MAX_SAMPLES, `${few} ${many} ${cap}`);
  check("steps: a finer image or Scale below 1 needs more", G.steps(m1, G.lookFrom({ scaleY: 0.25 }), 0.05, 10, 200, 64, 64) > G.steps(m1, L, 0.05, 10, 200, 64, 64));
});

describe("Frost", () => {
  // Half the image red glass, half clear (the edge at x = 200); a tall wall, a lamp 300 px north and 300 px up.
  const half = (u, v) => (u < 0.5 ? [1, 0.1, 0.1, 0.5] : [0, 0, 0, 0]);
  const lampN = G.pointRig({ x: 200, y: -300, z: 300, floor: 0, radius: 6000 });
  // How wide the red-to-white edge is on the floor at row y: the stretch where green is between 0.2 and 0.9.
  const blurOf = (frost, y) => {
    const m = mural({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 4000, frost });
    // A box-blurred image to read, as the module's blurred copies (enough to see a soft edge).
    const blur = (u, v, k) => { const w = Math.pow(2, k) / 64; const t = Math.min(1, Math.max(0, (0.5 - u) / w + 0.5)); return [1, 0.1, 0.1, 0.5 * t]; };
    let n = 0;
    for (let x = 100; x <= 300; x += 0.5) { const v = G.transmissionAt(m, lampN, x, y, half, { texW: 64, texH: 32, blur, blurLevels: 6 })[1]; if (v > 0.6 && v < 0.95) n++; }
    return n * 0.5;
  };
  const near0 = blurOf(0, 10), far0 = blurOf(0, 200);
  const nearF = blurOf(1, 10), farF = blurOf(1, 200);
  check("frost: 0 leaves a crisp edge near and far", near0 < 3 && far0 < 3, `${near0} ${far0}`);
  // the light stays crisp with Frost.
  check("frost: Frost 1 leaves the light's edge as crisp as Frost 0, near and far", nearF < 3 && farF < 3, `${nearF} ${farF}`);
  check("frost: in the look (0–1), default 0", G.lookFrom({}).frost === 0 && G.lookFrom({ frost: 3 }).frost === 1);
});

describe("a thick mural in line with a lamp", () => {
  const slab = mural({ ax: 0, ay: 0, bx: 200, by: 0, bottom: 0, top: 240, thickness: 60, soft: 4 });
  const at = (y, py) => G.transmissionAt(slab, G.pointRig({ x: -350, y, z: 500, floor: 0, radius: 1600 }), 260, py, solid)[0];
  const across = [-34, -31.5, -31, -30.5, -29.5, 0, 29.5, 30.5, 31, 31.5, 34];
  check("in line: no lines of light beside its faces", [-5, 0, 5].every(y => across.filter(py => Math.abs(py) < 32).every(py => at(y, py) < 1e-3)), across.map(py => at(5, py)));
  check("off to one side: none inside it", across.filter(py => py > -26 && py < 30).every(py => at(-40, py) < 1e-3), across.map(py => at(-40, py)));
});

describe("a thick mural's foot", () => {
  // 3 ft thick, its faces 30 px either side of the line, with the soft edges that murals have.
  const slab = mural({ ax: 0, ay: 0, bx: 200, by: 0, bottom: 0, top: 200, thickness: 60, soft: 8 });
  const at = (x, y, py) => G.transmissionAt(slab, G.pointRig({ x, y, z: 500, floor: 0, radius: 3000 }), 100, py, solid)[0];
  const aside = [[100, 400], [-300, 400], [500, 300]];
  check("light to one side: a quarter of the thickness in front of the line, whichever side", aside.every(([x, y]) => [1, -1].every(s => at(x, s * y, s * 14) < 0.01 && at(x, s * y, s * 18) > 0.99)));
  check("light to one side: dark behind the line", aside.every(([x, y]) => [1, -1].every(s => [1, 15, 29].every(d => at(x, s * y, -s * d) < 0.01))));
  check("light in line: the full thickness on both sides", [-29, -20, -4, 1, 15, 29].every(py => at(-350, 0, py) < 0.01));
  // How far the shadow reaches in front of the line as the lamp goes round from in line with it.
  const reach = deg => { const a = deg * Math.PI / 180; let d = 0; while (d < 40 && at(100 - 600 * Math.cos(a), -600 * Math.sin(a), -d - 0.5) < 0.5) d += 0.5; return d; };
  const reaches = Array.from({ length: 31 }, (_, deg) => reach(deg));
  check("light going round: the front thins without a jump", reaches[0] >= 29 && Math.abs(reaches[30] - 15.5) <= 1 && reaches.every((d, i) => !i || (d <= reaches[i - 1] + 0.5 && reaches[i - 1] - d < 3)), reaches);
});

describe("a thick mural with a light nearly in line", () => {
  // A tree: a narrow trunk under a wide crown. The soft edge beside the wall must not draw a ghost of the far side.
  const tree = (u, v) => [0, 0, 0, Math.abs(u - 0.5) < (v < 0.7 ? 0.45 : 0.08) ? 1 : 0];
  const card = soft => mural({ ax: 0, ay: 0, bx: 180, by: 0, bottom: 0, top: 200, thickness: 60, soft });
  const soft = card(8), hard = card(0), at = (m, rig, x, y) => G.transmissionAt(m, rig, x, y, tree, { texW: 192, texH: 256 })[0];
  const strays = [];
  for (const deg of [-20, -12, -5, 0, 3, 5, 8, 12, 16, 20, 45]) {
    const a = deg * Math.PI / 180, rig = G.pointRig({ x: 90 - 520 * Math.cos(a), y: 520 * Math.sin(a), z: 500, floor: 0, radius: 3000 });
    for (let x = 0; x <= 500; x += 10) for (let y = -60; y <= 60; y += 3) {
      // Right beside an edge the two may differ.
      const around = [[0, 0], [0, 4], [0, -4], [4, 0], [-4, 0]].map(([dx, dy]) => at(hard, rig, x + dx, y + dy)), lit = at(soft, rig, x, y);
      if (lit < Math.min(...around) - 0.1 || lit > Math.max(...around) + 0.1) strays.push([deg, x, y, lit, around[0]]);
    }
  }
  check("its soft edge adds no ghost shadow and no sliver of light", strays.length === 0, `${strays.length}: ${JSON.stringify(strays.slice(0, 4))}`);
});
