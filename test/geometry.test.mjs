// Mural geometry in Node: shadow lengths against the textbook formulas, the
// sums against an independent brute-force ray march, thickness against two
// separate faces, glass colours, footprints always holding the shadow.
// Run: node test/geometry.test.mjs
import * as G from "../scripts/mural-geometry.js";

let passed = 0;
const fails = [];
const check = (name, ok, extra = "") => { if (ok) passed++; else fails.push(`${name} ${extra}`); };
const near = (a, b, tol = 1e-3) => Math.abs(a - b) <= tol;

const solid = () => [0, 0, 0, 1];
const grey = (u, v) => [0.5, 0.5, 0.5, 0.5];   // half see-through
// A smooth image: alpha and colour vary across it (no edges, so independent sums agree closely).
const smooth = (u, v) => [0.5 + 0.4 * Math.sin(5 * u), 0.5 + 0.4 * Math.cos(3 * v), 0.5, 0.25 + 0.7 * (0.5 + 0.5 * Math.sin(7 * u + 4 * v))];

// A wall along x from (0, 0) to (400, 0), 100 px tall (floor 0).
const wall = (extra = {}) => G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 100, ...extra });

// ---- Directional: shadow length = height ÷ tan(altitude) ---------------------
for (const alt of [45, 30, 60]) {
  const rig = G.directionalRig({ toLight: 270, altitude: alt, floor: 0 });   // light to the north: shadow to the south (+y)
  const L = 100 / Math.tan(alt * Math.PI / 180);
  const m = wall();
  check(`dir ${alt}: shadowed just inside`, G.transmissionAt(m, rig, 200, L * 0.95, solid)[0] < 1e-3);
  check(`dir ${alt}: lit just past`, G.transmissionAt(m, rig, 200, L * 1.05, solid)[0] > 0.999);
  check(`dir ${alt}: lit on the light's side`, G.transmissionAt(m, rig, 200, -10, solid)[0] > 0.999);
}

// ---- Point lamp: above the top, a finite shadow; below, past the light's reach --------------
{
  const D = 200, Lz = 300, h = 100;   // lamp 200 px north of the wall, 300 px up
  const rig = G.pointRig({ x: 200, y: -D, z: Lz, floor: 0, radius: 2000 });
  const end = D * Lz / (Lz - h) - D;   // the shadow's far end, measured from the wall
  const m = wall();
  check("lamp above: shadowed inside", G.transmissionAt(m, rig, 200, end * 0.97, solid)[0] < 1e-3);
  check("lamp above: lit past the end", G.transmissionAt(m, rig, 200, end * 1.03, solid)[0] > 0.999);
  const low = G.pointRig({ x: 200, y: -D, z: 60, floor: 0, radius: 2000 });
  check("lamp below the top: shadow goes on", G.transmissionAt(m, low, 200, 1500, solid)[0] < 1e-3);
  check("lamp below the bottom: not relevant", !G.relevant(G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 80, top: 150 }), low));
  check("lamp far away: not relevant", !G.relevant(m, G.pointRig({ x: 200, y: -3000, z: 300, floor: 0, radius: 500 })));
  // A hanging mural: light passes under it near the wall.
  const hang = G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 50, top: 100 });
  check("hanging: lit right behind", G.transmissionAt(hang, rig, 200, 5, solid)[0] > 0.999);
  check("hanging: shadowed further out", G.transmissionAt(hang, rig, 200, 100, solid)[0] < 1e-3);
}

// ---- Thin murals against an independent ray march ---------------------------------------
{
  const m = G.muralFrom({ ax: 50, ay: 30, bx: 330, by: 170, bottom: 10, top: 140 });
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
        want = G.texelTransmission(smooth(u, (m.top - z) / (m.top - m.bottom)), m.glass);
        break;
      }
      worst = Math.max(worst, ...got.map((g, c) => Math.abs(g - want[c])));
    }
  }
  check("thin: matches an independent ray march", worst < 2e-3, `worst ${worst}`);
}

// ---- Thickness: face on = front × back; end on = still a shadow --------------------------
{
  const thick = wall({ thickness: 20 });
  const front = G.muralFrom({ ax: 0, ay: -10, bx: 400, by: -10, bottom: 0, top: 100 });
  const back = G.muralFrom({ ax: 0, ay: 10, bx: 400, by: 10, bottom: 0, top: 100 });
  const rig = G.directionalRig({ toLight: 270, altitude: 45, floor: 0 });
  let worst = 0;
  for (let k = 0; k < 60; k++) {
    const px = 20 + k * 6, py = 15 + (k % 7) * 9;
    const got = G.transmissionAt(thick, rig, px, py, smooth);
    const f = G.transmissionAt(front, rig, px, py, smooth), b = G.transmissionAt(back, rig, px, py, smooth);
    worst = Math.max(worst, ...got.map((g, c) => Math.abs(g - f[c] * b[c])));
  }
  check("thick face on: front × back", worst < 0.02, `worst ${worst}`);
  // Light straight along the wall: a thin mural casts nothing, a thick one does.
  const along = G.directionalRig({ toLight: 180, altitude: 45, floor: 0 });   // light to the west: shadow east, past b
  check("end on: thin casts nothing", G.transmissionAt(wall(), along, 450, 0, solid)[0] > 0.999);
  check("end on: thick casts its end", G.transmissionAt(thick, along, 450, 0, solid)[0] < 1e-3);
  check("end on: grey stays as dark as two faces", near(G.transmissionAt(thick, along, 450, 0, grey)[0], 0.25, 0.01), G.transmissionAt(thick, along, 450, 0, grey)[0]);
}

// ---- Glass -------------------------------------------------------------------------------
{
  const red = () => [1, 0, 0, 1];
  const rig = G.directionalRig({ toLight: 270, altitude: 45, floor: 0 });
  const T = glass => G.transmissionAt(wall({ glass }), rig, 200, 50, red);
  check("glass 1: red passes red", near(T(1)[0], 1) && near(T(1)[1], 0) && near(T(1)[2], 0), T(1));
  check("glass 0: a solid shadow", T(0).every(v => near(v, 0)), T(0));
  check("glass 0.5: half the red", near(T(0.5)[0], 0.5) && near(T(0.5)[1], 0), T(0.5));
  const half = G.transmissionAt(wall(), rig, 200, 50, () => [0.2, 0.9, 0.3, 0.5]);
  check("alpha 0.5, glass 0: half the light", half.every(v => near(v, 0.5)), half);
  const clear = G.transmissionAt(wall({ glass: 1 }), rig, 200, 50, () => [0, 0, 0, 0]);
  check("alpha 0: clear", clear.every(v => near(v, 1)));
}

// ---- Footprints hold the whole shadow ---------------------------------------------------
{
  let missed = 0, total = 0, nulls = 0;
  const cases = [];
  for (let k = 0; k < 24; k++) {
    const m = G.muralFrom({ ax: 100 + (k * 13) % 50, ay: 200, bx: 300, by: 260 + (k * 7) % 60, bottom: k % 3 === 0 ? 30 : 0, top: 80 + (k * 11) % 90, thickness: k % 2 ? 0 : 16 });
    const rig = k % 4 === 3
      ? G.directionalRig({ toLight: (k * 47) % 360, altitude: 20 + (k * 9) % 60, floor: 0 })
      : G.pointRig({ x: 50 + (k * 71) % 400, y: 40 + (k * 31) % 400, z: 40 + (k * 29) % 300, floor: 0, radius: 300 + (k * 17) % 300 });
    cases.push([m, rig]);
  }
  for (const [m, rig] of cases) {
    if (!G.relevant(m, rig)) continue;
    const f = G.footprint(m, rig);
    if (f === null) { nulls++; continue; }
    for (let y = -400; y <= 900; y += 9) for (let x = -400; x <= 900; x += 9) {
      if (rig.kind === "point" && Math.hypot(x - rig.x, y - rig.y) > rig.radius) continue;
      const T = G.transmissionAt(m, rig, x, y, solid);
      if (T[0] > 0.999) continue;
      total++;
      if (!G.insideConvex(f, x, y)) missed++;
    }
  }
  check("footprints hold every shadowed point", missed === 0 && total > 1000, `missed ${missed} of ${total} (null ${nulls})`);
  // A lamp inside a thick mural: everywhere.
  check("lamp inside: footprint is everywhere", G.footprint(wall({ thickness: 20 }), G.pointRig({ x: 200, y: 0, z: 50, radius: 500 })) === null);
}

// ---- The look: opacity, grading, placement --------------------------------------------------
{
  const L = o => G.lookFrom(o);
  const uv = (o, u, v) => G.imageUv(L(o), u, v);
  check("uv: defaults are the wall", JSON.stringify(uv({}, 0.3, 0.7)) === "[0.3,0.7]");
  check("uv: half scale, no repeat: clear past it", JSON.stringify(uv({ scaleX: 0.5 }, 0.25, 0.5)) === "[0.5,0.5]" && uv({ scaleX: 0.5 }, 0.75, 0.5) === null);
  check("uv: repeat tiles", near(uv({ scaleX: 0.5, repeat: true }, 0.75, 0.5)[0], 0.5));
  check("uv: offset moves it", near(uv({ offsetX: 0.25 }, 0.5, 0.5)[0], 0.25) && uv({ offsetX: 0.25 }, 0.1, 0.5) === null);
  check("uv: negative scale mirrors", near(uv({ scaleX: -1 }, 0.2, 0.5)[0], 0.8) && near(uv({ scaleY: -1 }, 0.5, 0.1)[1], 0.9));
  check("uv: offset with repeat wraps", near(uv({ offsetX: 0.25, repeat: true }, 0.1, 0.5)[0], 0.85));
  const g = (o, t) => G.gradeTexel(t, L(o));
  check("grade: defaults leave it", JSON.stringify(g({}, [0.2, 0.4, 0.6, 0.8])) === JSON.stringify([0.2, 0.4, 0.6, 0.8]));
  const grey = g({ saturation: -1 }, [1, 0, 0, 1]);
  check("grade: saturation −1 is grey", near(grey[0], grey[1]) && near(grey[1], grey[2]) && near(grey[0], 0.2126));
  check("grade: brightness", near(g({ brightness: 0.5 }, [0.8, 0.4, 0.2, 1])[0], 0.4) && near(g({ brightness: 2 }, [0.8, 0.4, 0.2, 1])[0], 1));
  check("grade: contrast", near(g({ contrast: 1 }, [0.75, 0.5, 0.25, 1])[0], 1) && near(g({ contrast: -1 }, [0.75, 0.5, 0.25, 1])[0], 0.5));
  check("grade: opacity", near(g({ opacity: 0.5 }, [0, 0, 0, 1])[3], 0.5) && near(g({ opacity: 2 }, [0, 0, 0, 0.3])[3], 0.6));
  const rig = G.directionalRig({ toLight: 270, altitude: 45, floor: 0 });
  check("opacity 0.5 on an opaque image: half the light", near(G.transmissionAt(wall({ opacity: 0.5 }), rig, 200, 50, solid)[0], 0.5));
  check("scale 0.5, no repeat: the far half casts nothing", G.transmissionAt(wall({ scaleX: 0.5 }), rig, 100, 50, solid)[0] < 1e-3 && G.transmissionAt(wall({ scaleX: 0.5 }), rig, 300, 50, solid)[0] > 0.999);
  check("scale 0.5, repeat: both halves", G.transmissionAt(wall({ scaleX: 0.5, repeat: true }), rig, 300, 50, solid)[0] < 1e-3);
  check("defaults: no change from before", G.transmissionAt(wall({}), rig, 200, 50, smooth).every((v, c) => near(v, G.transmissionAt(G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 100 }), rig, 200, 50, smooth)[c], 1e-9)));
}

// ---- Mask layout ------------------------------------------------------------------------
{
  const a = G.maskLayout([[10, 10, 300, 10, 300, 200]], [0, 0, 1000, 1000]);
  check("layout on the texel grid", a.rect[0] % a.texel === 0 && a.rect[1] % a.texel === 0 && a.tw * a.texel === a.rect[2]);
  const big = G.maskLayout([null], [0, 0, 6000, 3000], { maxSide: 1024 });
  check("layout fits maxSide", big.tw <= 1024 && big.th <= 1024, `${big.tw}x${big.th}`);
  check("layout outside the bound: none", G.maskLayout([[2000, 2000, 2100, 2000, 2100, 2100]], [0, 0, 1000, 1000]) === null);
}

if (fails.length) { console.log(fails.join("\n")); console.log(`geometry: ${passed} passed, ${fails.length} FAILED`); process.exit(1); }
console.log(`geometry: ${passed} passed`);
