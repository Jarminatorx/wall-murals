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
// Colour 0 unless a test says otherwise (0.13.1 made 1 the default; these tests are about shape, not colour).
const wall = (extra = {}) => G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 100, glass: 0, ...extra });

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
  const m = G.muralFrom({ ax: 50, ay: 30, bx: 330, by: 170, bottom: 10, top: 140, glass: 0 });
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

// ---- Thickness (0.3.0): a solid, the image pushed through it --------------------------------
{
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
  // The user's case: 1 ft deep (20 px), lamp 22 ft up (440), 15 ft tall (300), a thin opaque rail across it
  // (v 0.45–0.55, z 135–165). The front face throws it to y 29.8–44, the back face to 58.7–76: one continuous
  // shadow between, no ghost copies or gaps.
  const rail = (u, v) => [0, 0, 0, v >= 0.45 && v <= 0.55 ? 1 : 0];
  const m1 = G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 300, thickness: 20 });
  const lamp = G.pointRig({ x: 200, y: -100, z: 440, floor: 0, radius: 3000 });
  let gaps = 0, spill = 0;
  for (let y = 32; y <= 73; y += 0.5) if (G.transmissionAt(m1, lamp, 200, y, rail, { texW: 64, texH: 64 })[0] > 0.05) gaps++;
  for (const y of [15, 22, 84, 95]) if (G.transmissionAt(m1, lamp, 200, y, rail, { texW: 64, texH: 64 })[0] < 0.95) spill++;
  check("thick at a slant: one continuous smear, no gaps", gaps === 0, `gaps ${gaps}`);
  check("thick at a slant: nothing past its two faces", spill === 0, `spill ${spill}`);
  // Steps: more for a longer or steeper path, at least 2, at most MAX_SAMPLES.
  const L = G.lookFrom({});
  const few = G.steps(m1, L, 0.01, 10, 10, 64, 64), many = G.steps(m1, L, 0.2, 10, 200, 64, 64), cap = G.steps(m1, L, 1, 400, 4000, 512, 512);
  check("steps: grow with the path", few >= 2 && many > few && cap === G.MAX_SAMPLES, `${few} ${many} ${cap}`);
  check("steps: a finer image or Scale below 1 needs more", G.steps(m1, G.lookFrom({ scaleY: 0.25 }), 0.05, 10, 200, 64, 64) > G.steps(m1, L, 0.05, 10, 200, 64, 64));
}

// ---- Glass -------------------------------------------------------------------------------
{
  const red = () => [1, 0, 0, 1];
  const rig = G.directionalRig({ toLight: 270, altitude: 45, floor: 0 });
  // 0.10.0: Opacity (0–1) is how much of the image is there; Colour (glass) what it does with the light.
  const T = (glass, opacity = 1) => G.transmissionAt(wall({ glass, opacity }), rig, 200, 50, red);
  check("colour 1, opacity 1: stained glass, red passes red", near(T(1)[0], 1) && near(T(1)[1], 0) && near(T(1)[2], 0), T(1));
  check("colour 0, opacity 1: a solid shadow", T(0).every(v => near(v, 0)), T(0));
  check("colour 0.5: red half, the rest stopped", near(T(0.5)[0], 0.5) && near(T(0.5)[1], 0), T(0.5));
  check("colour 1, opacity 0.5: half there (red, and half the rest)", near(T(1, 0.5)[0], 1) && near(T(1, 0.5)[1], 0.5), T(1, 0.5));
  check("opacity 0: no wall at all, whatever the colour", T(1, 0).every(v => near(v, 1)) && T(0, 0).every(v => near(v, 1)));
  check("a clear texel: neither stops nor tints", G.transmissionAt(wall({ glass: 1, opacity: 1 }), rig, 200, 50, () => [1, 0, 0, 0]).every(v => near(v, 1)));
  check("opacity at most 1", G.lookFrom({ opacity: 2, blend: 3 }).opacity === 1);
  // Older murals read as they cast. 0.6.0–0.9.x (blend 2): the same light through an opaque texel.
  const b2 = (o, g) => G.blendFrom({ opacity: o, glass: g, blend: 2 });
  const was2 = ([r, g, b, a], o, gl) => [r, g, b].map(c => (1 - o * a) * (1 - gl * a + gl * a * c));
  for (const [o, gl] of [[1, 0], [0, 1], [0.6, 1], [0.3, 0.5]]) {
    const now = G.texelTransmission([0.8, 0.3, 0.1, 1], b2(o, gl)), then = was2([0.8, 0.3, 0.1, 1], o, gl);
    check(`0.6.0–0.9.x: opacity ${o} glass ${gl} casts the same light (opaque texel)`, now.every((v, i) => near(v, then[i], 1e-6)), [now, then]);
  }
  check("0.6.0–0.9.x: stained glass (Opacity 0, Colour 1) reads as Opacity 1, Colour 1", near(b2(0, 1).opacity, 1) && near(b2(0, 1).glass, 1));
  // Before 0.6.0 (no blend): the same model as now.
  const was = ([r, g, b, a], o, gl) => [r, g, b].map(c => Math.min(1, 1 - o * a + gl * o * a * c));
  for (const [o, gl] of [[1, 0], [1, 1], [0.5, 1], [0.6, 0]]) {
    const now = G.texelTransmission([0.8, 0.3, 0.1, 0.9], G.blendFrom({ opacity: o, glass: gl })), then = was([0.8, 0.3, 0.1, 0.9], o, gl);
    check(`before 0.6.0: opacity ${o} glass ${gl} casts the same light`, now.every((v, i) => near(v, then[i], 1e-6)), [now, then]);
  }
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
  const L = o => G.lookFrom({ vivid: 0, ...o });
  const uv = (o, u, v) => G.imageUv(L(o), u, v);
  check("uv: defaults are the wall", JSON.stringify(uv({}, 0.3, 0.7)) === "[0.3,0.7]");
  // 0.6.0: Scale about the wall's middle.
  check("uv: half scale sits in the middle, clear past it", JSON.stringify(uv({ scaleX: 0.5 }, 0.5, 0.5)) === "[0.5,0.5]" && near(uv({ scaleX: 0.5 }, 0.3, 0.5)[0], 0.1) && uv({ scaleX: 0.5 }, 0.2, 0.5) === null && uv({ scaleX: 0.5 }, 0.8, 0.5) === null);
  check("uv: half scale both ways: a window in the middle", uv({ scaleX: 0.5, scaleY: 0.5 }, 0.5, 0.5) !== null && uv({ scaleX: 0.5, scaleY: 0.5 }, 0.5, 0.1) === null);
  check("uv: offset moves the middle", JSON.stringify(uv({ scaleX: 0.5, offsetX: 0.25 }, 0.75, 0.5)) === "[0.5,0.5]");
  check("uv: repeat tiles", near(uv({ scaleX: 0.5, repeat: true }, 0.625, 0.5)[0], 0.75) && near(uv({ scaleX: 0.5, repeat: true }, 0.1, 0.5)[0], 0.7));
  // Fit / Cover keep the image's shape (a 20 × 10 wall, a square image).
  const P = (fit, ia = 1) => G.placeLook(L({ fit }), 2, ia);
  check("fit: a square image on a 2:1 wall fills its height, half its length", near(P("fit").scaleX, 0.5) && near(P("fit").scaleY, 1));
  check("cover: fills its length, half the height shows", near(P("cover").scaleX, 1) && near(P("cover").scaleY, 2));
  check("fit: a 4:1 image on a 2:1 wall fills its length", near(P("fit", 4).scaleX, 1) && near(P("fit", 4).scaleY, 0.5));
  check("stretch: as it is", near(P("stretch").scaleX, 1) && near(P("stretch").scaleY, 1));
  check("fit keeps Scale: 0.5 halves it", near(G.placeLook(L({ fit: "fit", scaleX: 0.5, scaleY: 0.5 }), 2, 1).scaleX, 0.25));
  check("uv: offset moves it", near(uv({ offsetX: 0.25 }, 0.5, 0.5)[0], 0.25) && uv({ offsetX: 0.25 }, 0.1, 0.5) === null);
  check("uv: negative scale mirrors", near(uv({ scaleX: -1 }, 0.2, 0.5)[0], 0.8) && near(uv({ scaleY: -1 }, 0.5, 0.1)[1], 0.9));
  check("uv: offset with repeat wraps", near(uv({ offsetX: 0.25, repeat: true }, 0.1, 0.5)[0], 0.85));
  const g = (o, t) => G.gradeTexel(t, L(o));
  check("grade: defaults leave it", JSON.stringify(g({}, [0.2, 0.4, 0.6, 0.8])) === JSON.stringify([0.2, 0.4, 0.6, 0.8]));
  const grey = g({ saturation: -1 }, [1, 0, 0, 1]);
  check("grade: saturation −1 is grey", near(grey[0], grey[1]) && near(grey[1], grey[2]) && near(grey[0], 0.2126));
  check("grade: brightness", near(g({ brightness: 0.5 }, [0.8, 0.4, 0.2, 1])[0], 0.4) && near(g({ brightness: 2 }, [0.8, 0.4, 0.2, 1])[0], 1));
  check("grade: contrast", near(g({ contrast: 1 }, [0.75, 0.5, 0.25, 1])[0], 1) && near(g({ contrast: -1 }, [0.75, 0.5, 0.25, 1])[0], 0.5));
  // 0.10.0: Saturation and Contrast 0–2, 1 as it is (older murals' −1…1 read as 0…2).
  const g3 = (o, t) => G.gradeTexel(t, G.lookFrom({ blend: 3, vivid: 0, ...o }));
  check("grade 0.10.0: saturation 0 is grey, 1 as it is", near(g3({ saturation: 0 }, [1, 0, 0, 1])[1], 0.2126) && JSON.stringify(g3({}, [0.2, 0.4, 0.6, 1])) === JSON.stringify([0.2, 0.4, 0.6, 1]));
  check("grade 0.10.0: contrast 0 flat, 2 doubled", near(g3({ contrast: 0 }, [0.75, 0.5, 0.25, 1])[0], 0.5) && near(g3({ contrast: 2 }, [0.75, 0.5, 0.25, 1])[0], 1));
  check("grade 0.10.0: no negatives", G.lookFrom({ blend: 3, saturation: -1, contrast: -1 }).saturation === 0 && G.lookFrom({ blend: 3, contrast: -1 }).contrast === 0);
  check("grade: older murals (−1…1) read on the new scale", G.lookFrom({ saturation: -1, contrast: 0.5 }).saturation === 0 && G.lookFrom({ contrast: 0.5 }).contrast === 1.5);
  check("a look read twice stays the same", JSON.stringify(G.lookFrom(G.lookFrom({ saturation: 0.5, opacity: 0.4, glass: 1, blend: 2 }))) === JSON.stringify(G.lookFrom({ saturation: 0.5, opacity: 0.4, glass: 1, blend: 2 })));
  check("grade: the alpha as it is (Opacity applies when it casts)", near(g({ opacity: 0.5 }, [0, 0, 0, 0.4])[3], 0.4));
  check("opacity 2 thickens a see-through texel", near(G.texelTransmission([0, 0, 0, 0.3], { opacity: 2 })[0], 0.4));
  const rig = G.directionalRig({ toLight: 270, altitude: 45, floor: 0 });
  check("opacity 0.5 on an opaque image: half the light", near(G.transmissionAt(wall({ opacity: 0.5 }), rig, 200, 50, solid)[0], 0.5));
  check("scale 0.5, no repeat: the middle casts, the ends don't", G.transmissionAt(wall({ scaleX: 0.5 }), rig, 200, 50, solid)[0] < 1e-3 && G.transmissionAt(wall({ scaleX: 0.5 }), rig, 50, 50, solid)[0] > 0.999 && G.transmissionAt(wall({ scaleX: 0.5 }), rig, 350, 50, solid)[0] > 0.999);
  // Fill: the rest of the wall, like Slow Doors' glass (colour × (1 − opacity)).
  const filled = o => G.transmissionAt(wall({ scaleX: 0.5, fillColor: "#ff8000", ...o }), rig, 350, 50, solid);
  // 0.10.2: the light takes Fill's colour by its Opacity: mix(1, colour, o); 0 nothing, 1 exactly the colour.
  check("fill: opacity 0 is nothing there, whatever the colour", filled({}).every(v => near(v, 1)), filled({}));
  const f5 = filled({ fillOpacity: 0.5 });
  check("fill: opacity 0.5 tints halfway", near(f5[0], 1) && near(f5[1], 0.5 + 0.5 * 128 / 255, 1e-3) && near(f5[2], 0.5), f5);
  check("fill: pure red at 0.99 is red, not black (the user's note)", (t => t[0] > 0.99 && t[1] < 0.02 && t[2] < 0.02)(G.transmissionAt(wall({ scaleX: 0.5, fillColor: "#ff0000", fillOpacity: 0.99 }), rig, 350, 50, solid)));
  check("fill: black (the default colour) at 1 is solid", G.transmissionAt(wall({ scaleX: 0.5, fillOpacity: 1 }), rig, 350, 50, solid).every(v => near(v, 0)));
  check("fill: white at 0 is nothing there", G.transmissionAt(wall({ scaleX: 0.5 }), rig, 350, 50, solid).every(v => near(v, 1)));
  check("fill: not with Repeat (the image covers the wall)", G.transmissionAt(wall({ scaleX: 0.5, repeat: true, fillColor: "#000000", fillOpacity: 1 }), rig, 350, 50, () => [0, 0, 0, 0]).every(v => near(v, 1)));
  check("fill: the image itself unchanged", G.transmissionAt(wall({ scaleX: 0.5, fillColor: "#ff0000", fillOpacity: 0.3 }), rig, 200, 50, () => [0, 0, 0, 0]).every(v => near(v, 1)));
  check("a look read twice keeps its fill", near(G.lookFrom(G.lookFrom({ fillColor: "#00ff00" })).fillR, 0) && near(G.lookFrom(G.lookFrom({ fillColor: "#00ff00" })).fillG, 1));
  check("scale 0.5, repeat: both halves", G.transmissionAt(wall({ scaleX: 0.5, repeat: true }), rig, 300, 50, solid)[0] < 1e-3);
  check("defaults: no change from before (Colour 0 pinned)", G.transmissionAt(wall({}), rig, 200, 50, smooth).every((v, c) => near(v, G.transmissionAt(G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 100, glass: 0 }), rig, 200, 50, smooth)[c], 1e-9)));
}

// ---- Sway (mural-motion.js) and the step cap -------------------------------------------------
{
  const Mo = await import("../scripts/mural-motion.js");
  let worst = 0, seen = new Set();
  for (let t = 0; t < 20000; t += 37) { const o = Mo.swayOffset({ amount: 2, period: 3, gust: 1 }, t); worst = Math.max(worst, Math.abs(o)); seen.add(o.toFixed(2)); }
  check("sway: never past its amount", worst <= 2 + 1e-9 && worst > 1, worst);
  check("sway: moves", seen.size > 50);
  check("sway: amount 0 is still", Mo.swayOffset({ amount: 0, period: 3 }, 1234) === 0 && !Mo.swaying({ amount: 0 }) && !Mo.swaying(null) && Mo.swaying({ amount: 0.5 }));
  check("sway: steady swing at gust 0 is a sine of its period", near(Mo.swayOffset({ amount: 1, period: 4, gust: 0, epoch: 0 }, 1000), 1, 1e-9));
  check("sway: phase puts neighbours out of step", Mo.phaseOf("a") !== Mo.phaseOf("b") && Mo.phaseOf("a") === Mo.phaseOf("a"));
  check("sway: motionsOf as Penumbra's (defaults filled)", JSON.stringify(Mo.motionsOf({ flags: { m: { motion: { sway: { amount: 3 } } } } }, "m")) === JSON.stringify({ sway: { amount: 3, speed: 0.25, gust: 0.5 } }));
  check("sway 0.10.2: Speed (higher is faster); an older Period still read", near(Mo.withSpeed({ amount: 1, period: 4 }).speed, 0.25) && Mo.withSpeed({ speed: 2 }).speed === 2 && near(Mo.swayOffset({ amount: 1, speed: 0.25, gust: 0, epoch: 0 }, 1000), Mo.swayOffset({ amount: 1, period: 4, gust: 0, epoch: 0 }, 1000), 1e-12));
  check("sway: faster with a higher speed (a quarter swing in 0.5 s at speed 0.5)", near(Mo.swayOffset({ amount: 1, speed: 0.5, gust: 0, epoch: 0 }, 500), 1, 1e-9));
  const L = G.lookFrom({});
  check("sway: the foot stays, the top leans", JSON.stringify(G.imageUv(L, 0.5, 1, 0.1)) === "[0.5,1]" && near(G.imageUv(L, 0.5, 0, 0.1)[0], 0.4));
  const m1 = G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 300, thickness: 20 });
  check("steps: capped by Quality", G.steps(m1, L, 1, 400, 4000, 512, 512, 6) === 6);
}

// ---- Thickened copies (0.4.0) -----------------------------------------------------------------
{
  // One opaque red texel in a clear 16 × 4 image: level 2 widens it to 4 texels, keeping its colour.
  const w = 16, h = 4, d = new Uint8ClampedArray(w * h * 4);
  d.set([255, 0, 0, 255], (1 * w + 7) * 4);
  const L = G.dilate(d, w, h, 3);
  const alphaRow = (lvl, y) => [...Array(w)].map((_, x) => L[lvl].data[(y * w + x) * 4 + 3]);
  check("dilate: level 0 is the image", alphaRow(0, 1).filter(a => a).length === 1);
  check("dilate: level 2 spans 4 texels across", alphaRow(2, 1).filter(a => a === 255).length === 4, alphaRow(2, 1).join(","));
  check("dilate: and up", [0, 1, 2, 3].filter(y => L[2].data[(y * w + 7) * 4 + 3] === 255).length >= 3);
  check("dilate: the colour kept (alpha-weighted)", L[2].data[(1 * w + 6) * 4] === 255 && L[2].data[(1 * w + 6) * 4 + 1] === 0);
  check("levelFor", G.levelFor(1, 5) === 0 && G.levelFor(2, 5) === 1 && G.levelFor(3, 5) === 2 && G.levelFor(100, 5) === 4 && G.levelFor(100, 1) === 0);
  // A long thick wall of thin posts (1 texel in every 4), seen nearly end on, at 6 steps: without the copies
  // rays slip between the posts (streaks); with them, none do.
  const W2 = 256, H2 = 16, posts = new Uint8ClampedArray(W2 * H2 * 4);
  for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x += 4) posts.set([0, 0, 0, 255], (y * W2 + x) * 4);
  const PL = G.dilate(posts, W2, H2);
  const nearest = lvl => (u, v) => { const x = Math.min(W2 - 1, Math.floor(u * W2)), y = Math.min(H2 - 1, Math.floor(v * H2)), o = (y * W2 + x) * 4; return [0, 0, 0, PL[lvl].data[o + 3] / 255]; };
  const fence = G.muralFrom({ ax: 0, ay: 0, bx: 1200, by: 0, bottom: 0, top: 100, thickness: 30 });
  const rig = G.pointRig({ x: -300, y: -20, z: 160, floor: 0, radius: 4000 });
  let plainLit = 0, thickLit = 0, n = 0;
  for (let x = 1210; x < 1500; x += 3) for (const y of [2, 6, 10]) {
    n++;
    if (G.transmissionAt(fence, rig, x, y, nearest(0), { texW: W2, texH: H2, maxSteps: 6, levels: 1 })[0] > 0.5) plainLit++;
    if (G.transmissionAt(fence, rig, x, y, (u, v, l) => nearest(l)(u, v), { texW: W2, texH: H2, maxSteps: 6, levels: G.LEVELS })[0] > 0.5) thickLit++;
  }
  check("grazing posts at 6 steps: streaks without the copies", plainLit > n * 0.2, `${plainLit}/${n}`);
  check("grazing posts at 6 steps: none with them", thickLit === 0, `${thickLit}/${n}`);
}

// ---- Door pieces (0.5.0): each carries its slice of the image ---------------------------------
{
  // A closed double door: two leaves side by side carrying [0, 0.5] and [0.5, 1] cast exactly what one whole wall does.
  const whole = wall({ thickness: 0 });
  const left = G.muralFrom({ ax: 0, ay: 0, bx: 200, by: 0, bottom: 0, top: 100, u0: 0, u1: 0.5, glass: 0 });
  const right = G.muralFrom({ ax: 200, ay: 0, bx: 400, by: 0, bottom: 0, top: 100, u0: 0.5, u1: 1, glass: 0 });
  const rig = G.directionalRig({ toLight: 250, altitude: 40, floor: 0 });
  let worst = 0;
  for (let k = 0; k < 80; k++) {
    const px = -50 + k * 6, py = 20 + (k % 6) * 12;
    const a = G.transmissionAt(whole, rig, px, py, smooth);
    const l = G.transmissionAt(left, rig, px, py, smooth), r = G.transmissionAt(right, rig, px, py, smooth);
    worst = Math.max(worst, ...a.map((v, c) => Math.abs(v - l[c] * r[c])));
  }
  check("pieces: two leaves = the whole door (one continuous image)", worst < 1e-9, worst);
  // A leaf swung open 90° about end a still carries its slice (the image turns with it).
  const swung = G.muralFrom({ ax: 0, ay: 0, bx: 0, by: 200, bottom: 0, top: 100, u0: 0, u1: 0.5 });
  check("pieces: a swung leaf casts its own slice", G.transmissionAt(swung, G.directionalRig({ toLight: 180, altitude: 45, floor: 0 }), 50, 100, (u, v) => [0, 0, 0, u < 0.5 ? 1 : 0])[0] < 1e-3);
  check("pieces: a slice half as wide crosses half the texels", near(G.texelsCrossed(left, G.lookFrom({}), 0.5, 100, 0, 64, 64) * 2, G.texelsCrossed(G.muralFrom({ ax: 0, ay: 0, bx: 200, by: 0, bottom: 0, top: 100 }), G.lookFrom({}), 0.5, 100, 0, 64, 64), 1e-9));
}

// ---- A leaf rising into the lintel (0.5.1): casts only within the wall, its image fixed to the leaf ----
{
  // Wall 0–100, the leaf risen to 40–140; its image's top half (v < 0.5, the leaf's 90–140) is opaque.
  const leaf = G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 40, top: 140, clipBottom: 0, clipTop: 100 });
  const topHalf = (u, v) => [0, 0, 0, v < 0.5 ? 1 : 0];
  const rig = G.directionalRig({ toLight: 270, altitude: 45, floor: 0 });   // floor y = height crossed
  const T = y => G.transmissionAt(leaf, rig, 200, y, topHalf)[0];
  check("risen leaf: its opaque top casts below the lintel (z 90–100)", T(95) < 1e-3, T(95));
  check("risen leaf: its clear lower part lets light through", T(70) > 0.999);
  check("risen leaf: nothing above the wall's top casts", T(120) > 0.999 && T(135) > 0.999);
  check("risen leaf: footprint stops at the wall's top", G.footprint(leaf, rig).filter((v, i) => i % 2).every(y => y <= 103));
  const sunk = G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: -60, top: 40, clipBottom: 0, clipTop: 100 });
  check("sunk leaf: the part above the floor casts with its image", near(G.transmissionAt(sunk, rig, 200, 20, (u, v) => [0, 0, 0, v < 0.3 ? 1 : 0])[0], 0, 1e-3) && G.transmissionAt(sunk, rig, 200, 35, (u, v) => [0, 0, 0, v > 0.5 ? 1 : 0])[0] > 0.999);
  check("a leaf wholly in the lintel: nothing", G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 110, top: 200, clipBottom: 0, clipTop: 100 }) === null);
}

// ---- Soft edges from the light's bulb (0.7.0), matching Penumbra's Soft Shadows ----
{
  const solidAll = () => [0, 0, 0, 1];
  const m = G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 100 });
  const hard = G.pointRig({ x: 200, y: -200, z: 300, floor: 0, radius: 2000 });
  const soft = { ...hard, bulb: 40 };
  const T = (rig, x, y, n = 16) => G.transmissionAt(m, rig, x, y, solidAll, { lightSamples: n })[0];
  check("bulb 0: the hard shadow as before", T(hard, 200, 100) < 1e-6 && T(hard, 200, 200) > 0.999);
  check("bulb: lit, shadow, and a penumbra between", T(soft, 200, 70) < 0.01 && T(soft, 200, 130) > 0.99 && T(soft, 200, 100) > 0.3 && T(soft, 200, 100) < 0.7, [T(soft, 200, 70), T(soft, 200, 100), T(soft, 200, 130)].join());
  // The shadow's far edge (y = 100 hard) softens over a width that grows with the distance from the wall.
  // The side edge (behind the wall's end, x = 200 + 200 (y + 200) / 200 hard): 10–90% across x, near and far from the wall.
  const edgeWidth = y => { const x0 = 200 + (y + 200); let lo = null, hi = null;
    for (let d = -80; d <= 80; d += 0.5) { const t = T(soft, x0 + d, y, 64); if (lo === null && t > 0.1) lo = d; if (hi === null && t > 0.9) hi = d; }
    return hi - lo; };
  const nearW = edgeWidth(10), farW = edgeWidth(90);
  check("contact hardening: the side edge near the wall is sharper than the far edge", nearW < farW, `${nearW} ${farW}`);
  // Penumbra's own Soft Shadows maths for the same wall (a 100 px top) and bulb: the same light, within a little.
  const P = await import("../../penumbra/scripts/soft-geometry.js");
  const light = { x: 200, y: -200, r: 40, z: 300, floor: 0 };
  let worst = 0, sum = 0, n = 0;
  for (let y = 20; y <= 320; y += 10) for (const x of [-60, 0, 60, 200, 340, 400, 460]) {
    const theirs = 1 - Math.min(1, P.segmentOcclusion(x, y, light, 0, 0, 400, 0, 100, 100));
    const ours = T(soft, x, y, 16);
    worst = Math.max(worst, Math.abs(ours - theirs)); sum += Math.abs(ours - theirs); n++;
  }
  check("matches Penumbra's Soft Shadows (same wall, same bulb): mean within 0.03", sum / n < 0.03, `mean ${(sum / n).toFixed(4)} worst ${worst.toFixed(3)}`);
  check("matches Penumbra's Soft Shadows: never far off", worst < 0.2, worst.toFixed(3));
  // Against a fine average over the bulb (1600 points): 16 points are close.
  let fineErr = 0;
  for (const [x, y] of [[200, 140], [200, 160], [410, 100], [395, 130], [-5, 90]]) {
    let f = 0; const N = 1600;
    for (let i = 0; i < N; i++) f += G.transmissionAt(m, G.rigSample(soft, G.bulbOffset(i, N)), x, y, solidAll)[0] / N;
    fineErr = Math.max(fineErr, Math.abs(T(soft, x, y, 16) - f));
  }
  check("16 bulb points: within 0.08 of a fine average", fineErr < 0.08, fineErr.toFixed(3));
  // Directional: an angular bulb (tan of its radius) softens the same way, more the further from the wall.
  const sun = { ...G.directionalRig({ toLight: 270, altitude: 45, floor: 0 }), bulb: Math.tan(3 * Math.PI / 180) };
  const Td = y => G.transmissionAt(m, sun, 200, y, solidAll, { lightSamples: 16 })[0];
  check("directional bulb: soft round the hard edge (y 100)", Td(70) < 0.02 && Td(130) > 0.98 && Td(100) > 0.25 && Td(100) < 0.75, [Td(70), Td(100), Td(130)].join());
  // Footprints hold the softened shadow; a bulb's mural is relevant if any of it is.
  const fp = G.footprint(m, soft);
  let held = true;
  for (let y = -20; y <= 400; y += 7) for (let x = -200; x <= 600; x += 7) if (T(soft, x, y, 16) < 0.999 && !G.insideConvex(fp, x, y)) held = false;
  check("bulb footprint holds the whole soft shadow", held);
  // Blurred copies: level k averages 2^k texels; one opaque texel of four at level 1 is a quarter.
  const img = new Uint8ClampedArray(2 * 2 * 4); img.set([255, 0, 0, 255], 0);
  const py = G.blurPyramid(img, 2, 2, 3);
  check("blur pyramid: halves each level, averages premultiplied", py[1].w === 1 && py[1].h === 1 && py[1].data[3] === 64 && py[1].data[0] === 255 && py.length === 3, Array.from(py[1].data).join());
  const lay = G.pyramidLayout(G.blurPyramid(new Uint8ClampedArray(64 * 32 * 4), 64, 32));
  check("pyramid layout: level 0 left, the rest stacked right", lay.W === 96 && lay.H === 32 && lay.rects[1].join() === "64,0,32,16" && lay.rects[2].join() === "64,16,16,8", JSON.stringify(lay));
  check("bulb gap: none without a bulb or with one point", G.bulbGap(hard, 16, 0.5, 300) === 0 && G.bulbGap(soft, 1, 0.5, 300) === 0 && G.gapLod(m, m.look, 0, 256, 256) === 0);
  // As Penumbra caps it: a lamp's bulb no wider than just under its distance from the mural.
  check("bulb capped by the lamp's distance from the mural", Math.abs(G.muralRig(m, { ...hard, bulb: 500 }).bulb - 0.999 * 200) < 1e-6 && G.muralRig(m, soft).bulb === 40);
  {
    const big = { ...hard, bulb: 500 }, light = { x: 200, y: -200, r: 500, z: 300, floor: 0 };
    let s2 = 0, k = 0;
    for (let y = 20; y <= 320; y += 20) for (const x of [0, 200, 400]) { s2 += Math.abs(T(big, x, y, 16) - (1 - Math.min(1, P.segmentOcclusion(x, y, light, 0, 0, 400, 0, 100, 100)))); k++; }
    check("a bulb bigger than the gap: still Penumbra's light (mean within 0.04)", s2 / k < 0.04, (s2 / k).toFixed(4));
  }
  check("steps per bulb point: fewer with many points", G.stepsPerSample(24, 16) === 6 && G.stepsPerSample(24, 1) === 24 && G.stepsPerSample(6, 16) === 3);
}

// ---- 0.8.0: turning to face the light, height from the image; 0.10.0: rotation ----
{
  // 0.10.0: rotation, about the image's middle, keeping its shape on a wall that isn't square.
  const L2 = G.placeLook(G.lookFrom({ blend: 3, scaleX: 0.25, scaleY: 0.5, rotation: 90 }), 2, 1);
  check("rotation 0: as before", JSON.stringify(G.imageQ(G.lookFrom({ blend: 3 }), 0.3, 0.7)) === JSON.stringify([0.3, 0.7].map(v => +(v).toFixed(15))) || near(G.imageQ(G.lookFrom({ blend: 3 }), 0.3, 0.7)[0], 0.3));
  // A 2:1 wall, a square window (Scale 0.25 × 0.5) turned 90°: a point right of the middle on the wall is above
  // the middle of the image (clockwise turn), the same distance in the wall's own units.
  const qr = G.imageQ(L2, 0.5 + 0.0625, 0.5);
  check("rotation 90°: right of the middle on the wall is up the image, its shape kept", near(qr[0], 0.5) && near(qr[1], 0.25), qr);
  check("rotation: the middle stays put", G.imageQ(L2, 0.5, 0.5).every(v => near(v, 0.5)));
  // 0.10.2: Spin and Drift, as Penumbra's gobos.
  const base = G.lookFrom({ blend: 3, repeat: true, scaleX: 0.25, scaleY: 0.5, spin: 30, drift: 1, driftAngle: 0 });
  const at2 = G.animatedLook(base, 2, { lenPx: 400, heightPx: 100, grid: 100 });
  check("spin: 30°/s turns it 60° in 2 s", near(at2.rotation, 60));
  check("drift: 1 square/s along the image, wrapped to one copy (100 px wide on a 400 px wall)", near(at2.offsetX, (200 % 100) / 400) && near(at2.offsetY, 0) && near(G.animatedLook(base, 0.5, { lenPx: 400, heightPx: 100, grid: 100 }).offsetX, 50 / 400));
  check("drift: only when it tiles", G.animatedLook({ ...base, repeat: false, spin: 0 }, 2, { lenPx: 400, heightPx: 100 }) .offsetX === 0);
  check("drift: down the image at 90°", near(G.animatedLook({ ...base, spin: 0, driftAngle: 90 }, 0.2, { lenPx: 400, heightPx: 100, grid: 100 }).offsetY, 20 / 100));
  check("still: the look as it is", G.animatedLook(G.lookFrom({ blend: 3 }), 5, { lenPx: 400, heightPx: 100 }) !== undefined);
  // An east–west card 200 px long; a lamp due east, level with it: edge on, it casts nothing; turned, a full shadow.
  const card = G.muralFrom({ ax: 100, ay: 0, bx: 300, by: 0, bottom: 0, top: 150 });
  const east = G.pointRig({ x: 700, y: 0, z: 200, floor: 0, radius: 2000 });
  const faced = G.faceLight(card, east);
  check("face: turned square to the light, about its middle, the same length", near(faced.ex, 0) && near(Math.abs(faced.ey), 1) && near((faced.ax + faced.bx) / 2, 200) && near(Math.hypot(faced.bx - faced.ax, faced.by - faced.ay), 200));
  const solidAll = () => [0, 0, 0, 1];
  check("face: edge on it casts nothing; turned, a full shadow", G.transmissionAt(card, east, 100, 60, solidAll)[0] > 0.999 && G.transmissionAt(faced, east, 100, 60, solidAll)[0] < 1e-6);
  // Read left to right as the light sees it: a lamp due north looks south; its left is east, so u = 0 is east.
  const north = G.pointRig({ x: 200, y: -500, z: 200, floor: 0, radius: 2000 });
  const fn = G.faceLight(card, north);
  check("face: the image reads left to right from the light (lamp north: u 0 at the east end)", fn.ax > fn.bx && near(fn.ay, 0), [fn.ax, fn.bx]);
  check("face: a directional light turns it too", near(Math.abs(G.faceLight(card, G.directionalRig({ toLight: 0, altitude: 40 })).ey), 1));
  check("face: a light right above its middle leaves it", G.faceLight(card, G.pointRig({ x: 200, y: 0, z: 400, floor: 0, radius: 900 })) === card);
  check("height from image: 20 ft wall, a 3 : 4 image: 26.7 ft", near(G.heightFromImage(20, 3, 4), 80 / 3) && G.heightFromImage(0, 3, 4) === null);
}

// ---- Seams (0.12.0): pieces on one wall line add up what they stop: no strip of light between them ----------
{
  // The user's case: Wall Top 20 ft (400 px), Door Top 10 ft (200 px); a lamp north, 30 ft up.
  const solidAll = () => [0, 0, 0, 1];
  const lamp = G.pointRig({ x: 200, y: -200, z: 600, floor: 0, radius: 3000 });
  const pieces = [
    G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 200, fillOpacity: 1 }),
    G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 200, top: 400, fillOpacity: 1, solid: true })
  ];
  const product = (ms, rig, x, y, s = solidAll) => ms.reduce((t, m) => t * G.transmissionAt(m, rig, x, y, s, { lightSamples: 16 })[0], 1);
  const summed = (ms, rig, x, y, s = solidAll) => G.groupTransmission(ms, rig, x, y, s, { lightSamples: 16 })[0];
  // The seam (200 px up) lands 100 px south of the wall; the most light anywhere across it.
  const peak = (f, bulb) => { let worst = 0; for (let y = 60; y <= 140; y++) worst = Math.max(worst, f(pieces, { ...lamp, bulb }, 200, y)); return worst; };
  check("seam: the doorway and the wall above are one line group", JSON.stringify(G.lineGroups(pieces)) === "[[0,1]]");
  check("seam: multiplied, a strip of light (what 0.11 did)", peak(product, 40) > 0.15, peak(product, 40).toFixed(3));
  for (const bulb of [8, 40, 120]) check(`seam: added up, no strip (bulb ${bulb} px)`, peak(summed, bulb) < 0.01, peak(summed, bulb).toFixed(4));
  // Its free edge keeps its soft fade: the wall's top (400 px up) lands 400 px south.
  const far = y => summed(pieces, { ...lamp, bulb: 40 }, 200, y);
  check("seam: the top edge still soft", far(400) > 0.2 && far(400) < 0.8 && far(300) < 0.02 && far(500) > 0.98, [far(300), far(400), far(500)].map(v => v.toFixed(2)).join());
  // Fill's share adds too: the solid wall above, as dark as one wall, right up to the doorway's shadow.
  const sol = y => G.groupTransmission(pieces, { ...lamp, bulb: 40 }, 200, y, solidAll, { lightSamples: 16 }).solid;
  check("seam: Fill's share adds (1 well inside the wall's shadow, never past 1)", sol(250) > 0.99 && sol(100) <= 1, [sol(100), sol(250)].map(v => v.toFixed(2)).join());
  // A double door's closed leaves of glass: the same light as one pane of it.
  const glass = () => [1, 0.6, 0.2, 1];
  const whole = G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 200, glass: 0.8 });
  const leaves = [
    G.muralFrom({ ax: 0, ay: 0, bx: 200, by: 0, bottom: 0, top: 200, glass: 0.8, u0: 0, u1: 0.5 }),
    G.muralFrom({ ax: 200, ay: 0, bx: 400, by: 0, bottom: 0, top: 200, glass: 0.8, u0: 0.5, u1: 1 })
  ];
  const rig = { ...lamp, bulb: 40 };
  let diff = 0, diffMul = 0;
  for (let x = 150; x <= 250; x += 2) for (const y of [20, 60]) {
    const one = G.transmissionAt(whole, rig, x, y, glass, { lightSamples: 16 }), two = G.groupTransmission(leaves, rig, x, y, glass, { lightSamples: 16 });
    const mul = leaves.map(m => G.transmissionAt(m, rig, x, y, glass, { lightSamples: 16 }));
    for (let c = 0; c < 3; c++) { diff = Math.max(diff, Math.abs(one[c] - two[c])); diffMul = Math.max(diffMul, Math.abs(one[c] - mul[0][c] * mul[1][c])); }
  }
  check("seam: glass leaves cast as one pane across the middle", diff < 0.01, `${diff.toFixed(4)} (multiplied: ${diffMul.toFixed(3)})`);
  // A swung leaf stands off the wall line: not in the group (it multiplies, as any other mural).
  check("seam: a swung leaf is no part of the line", G.lineGroups([G.muralFrom({ ax: 0, ay: 0, bx: 0, by: 200, bottom: 0, top: 200 }), pieces[1]]).length === 0);
  // A reversed piece on the same line (b → a) still counts; a parallel one beside it doesn't.
  check("seam: the same line either way round", G.lineGroups([pieces[0], G.muralFrom({ ax: 400, ay: 0, bx: 0, by: 0, bottom: 200, top: 400 })]).length === 1);
  check("seam: a parallel wall a little off isn't", G.lineGroups([pieces[0], G.muralFrom({ ax: 0, ay: 3, bx: 400, by: 3, bottom: 200, top: 400 })]).length === 0);
  // Hard light: solid across the seam either way.
  check("seam: hard light, dark across the seam", peak(summed, 0) < 1e-6 && peak(product, 0) < 1e-6);
}

// ---- Sight from the image (0.12.0) ---------------------------------------------------------------------
{
  // A 20 × 10 ft wall (4 × 2 squares) of solid stone with a diamond window: centre (0.5, 0.5), half-width 0.15 of
  // the wall at its middle, half-height 0.3 of it.
  const diamond = (u, v) => (Math.abs(u - 0.5) / 0.15 + Math.abs(v - 0.5) / 0.3 <= 1 ? [0, 0, 0, 0] : [0.4, 0.4, 0.4, 1]);
  const look = G.lookFrom({ blend: 3 });
  const runsAt = (v, read = diamond, L = look, len = 4, vBand = 0) => G.sightRuns(G.sightProfile(L, read, { columns: 128, v, vBand }), len);
  const mid = runsAt(0.5);
  const win = mid.find(r => r.kind === "open");
  check("sight: the diamond's middle row: block, open, block", mid.map(r => r.kind).join() === "block,open,block", JSON.stringify(mid));
  check("sight: the opening is the diamond's width there (0.35–0.65)", win && near(win.from, 0.35, 0.02) && near(win.to, 0.65, 0.02), JSON.stringify(win));
  const high = runsAt(0.22);   // eyes near the diamond's tip: 0.02 of a 4-square wall wide (0.08 squares)
  check("sight: near its tip the opening is narrower than a quarter square: closed", high.length === 1 && high[0].kind === "block", JSON.stringify(high));
  const lower = runsAt(0.6);
  const w2 = lower.find(r => r.kind === "open");
  check("sight: lower down, the diamond's narrower width (0.38–0.62)", w2 && near(w2.from, 0.38, 0.02) && near(w2.to, 0.62, 0.02), JSON.stringify(w2));
  check("sight: eyes over the wall's top: all open", JSON.stringify(G.sightRuns(G.sightProfile(look, diamond, { columns: 64, v: -0.2 }), 4)) === JSON.stringify([{ from: 0, to: 1, kind: "open" }]));
  check("sight: eye row from heights (5 ft eyes on a 0–10 ft wall: its middle; 12 ft: over it)", near(G.eyeRow(5, 0, 10), 0.5) && G.eyeRow(12, 0, 10) < 0);
  // A fine mesh (half its texels solid, 2-texel cells) reads as one see-through screen, not a hundred slits.
  const mesh = (u, v) => ((Math.floor(u * 256 / 2) + Math.floor(v * 128 / 2)) % 2 ? [0.3, 0.3, 0.3, 1] : [0, 0, 0, 0]);
  const m1 = runsAt(0.5, mesh, look, 4, 0.05);
  check("sight: a fine mesh is one run", m1.length === 1, JSON.stringify(m1));
  // A denser mesh (three quarters solid): Limited (sight passes one such wall, not two).
  const dense = (u, v) => ((Math.floor(u * 256 / 2) % 2) && (Math.floor(v * 128 / 2) % 2) ? [0, 0, 0, 0] : [0.3, 0.3, 0.3, 1]);
  const m2 = runsAt(0.5, dense, look, 4, 0.05);
  check("sight: a denser mesh is Limited", m2.length === 1 && m2[0].kind === "limited", JSON.stringify(m2));
  // Stained glass (Opacity 1, Colour 1): deep red still sees through; the opaque look (Colour 0) doesn't.
  const red = () => [0.85, 0.1, 0.1, 1];
  check("sight: red stained glass (Glass on) is see-through", runsAt(0.5, red, G.lookFrom({ blend: 3, glass: 1, glassOn: true }))[0].kind === "open");
  check("sight: the same image, Colour 0, blocks", runsAt(0.5, red, G.lookFrom({ blend: 3, glass: 0, glassOn: true }))[0].kind === "block");
  // 0.13.1: Colour 1 is the default now; without the Glass box an opaque image (a painting) blocks, whatever its colours.
  check("defaults: Colour is 1 (0.13.1)", G.lookFrom({}).glass === 1 && G.lookFrom({ blend: 2 }).glass === 0);
  check("sight: Colour 1 without Glass (a painting) blocks", runsAt(0.5, red, G.lookFrom({ blend: 3, glass: 1 }))[0].kind === "block" && runsAt(0.5, () => [1, 1, 1, 1], G.lookFrom({ blend: 3 }))[0].kind === "block");
  // Thin mullions (0.1 square) in a long window don't cut it up; a post 0.5 square wide does.
  const mullions = (u, v) => ((u * 40) % 10 < 0.1 * 10 / 4 ? [0.2, 0.2, 0.2, 1] : [0, 0, 0, 0]);
  check("sight: thin mullions vanish", runsAt(0.5, mullions, look, 10).length === 1);
  const post = (u, v) => (u > 0.5 && u < 0.55 ? [0.2, 0.2, 0.2, 1] : [0, 0, 0, 0]);
  check("sight: a half-square post blocks", runsAt(0.5, post, look, 10).map(r => r.kind).join() === "open,block,open");
  // Fill round a window counts: a window (Scale 0.3) in a solid Fill is a window; in a clear Fill the wall is open.
  const pane = () => [0, 0, 0, 0];
  const inSolid = runsAt(0.5, pane, G.lookFrom({ blend: 3, scaleX: 0.3, scaleY: 0.3, fillOpacity: 1 }));
  check("sight: a window in solid Fill", inSolid.map(r => r.kind).join() === "block,open,block" && near(inSolid[1].from, 0.35, 0.02), JSON.stringify(inSolid));
  check("sight: a clear Fill round it: all open", runsAt(0.5, pane, G.lookFrom({ blend: 3, scaleX: 0.3, scaleY: 0.3 })).length === 1);
}

// ---- Frost (0.12.0): frosted glass blurs what it casts, more the further from the wall ------------------
{
  // Half the image red glass, half clear (the edge at x = 200); a tall wall, a lamp 300 px north and 300 px up.
  const half = (u, v) => (u < 0.5 ? [1, 0.1, 0.1, 1] : [0, 0, 0, 0]);
  const lampN = G.pointRig({ x: 200, y: -300, z: 300, floor: 0, radius: 6000 });
  // How wide the red-to-white edge is on the floor at row y: the stretch where green is between 0.2 and 0.9.
  const blurOf = (frost, y) => {
    const m = G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 4000, glass: 1, frost, glassOn: true });
    // A box-blurred image to read, as the module's blurred copies (enough to see a soft edge).
    const blur = (u, v, k) => { const w = Math.pow(2, k) / 64; const t = Math.min(1, Math.max(0, (0.5 - u) / w + 0.5)); return [1, 0.1, 0.1, t]; };
    let n = 0;
    for (let x = 100; x <= 300; x += 0.5) { const v = G.transmissionAt(m, lampN, x, y, half, { texW: 64, texH: 32, blur, blurLevels: 6 })[1]; if (v > 0.2 && v < 0.9) n++; }
    return n * 0.5;
  };
  const near0 = blurOf(0, 10), far0 = blurOf(0, 200);
  const nearF = blurOf(1, 10), farF = blurOf(1, 200);
  check("frost: 0 leaves a crisp edge near and far", near0 < 3 && far0 < 3, `${near0} ${far0}`);
  check("frost: near the wall still fairly crisp, further out much softer", nearF < farF / 3 && farF > 30, `${nearF} ${farF}`);
  check("frost: half as much, about half as soft", Math.abs(blurOf(0.5, 200) / farF - 0.5) < 0.2, `${blurOf(0.5, 200)} ${farF}`);
  check("frost: in the look (0–1), default 0; only with Glass on (0.13.0)", G.lookFrom({}).frost === 0 && G.lookFrom({ frost: 3 }).frost === 1 && G.frostWidth(G.lookFrom({ frost: 1, glassOn: true }), 100) === 50 && G.frostWidth(G.lookFrom({ frost: 1 }), 100) === 0);
  // The footprint holds the softened edge: a shadow edge past the hard one is still drawn.
  const m = G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 100, frost: 1, glassOn: true });
  const fp = G.footprint(m, G.pointRig({ x: 200, y: -200, z: 300, floor: 0, radius: 1200 }));
  check("frost: the footprint reaches past the hard shadow's end", G.insideConvex(fp, 200, 120) && G.insideConvex(fp, 430, 60), "");
}

// ---- Glass (0.13.0): Tint × Strength, Ripple, the view through glass ----------------------------------
{
  const clear = () => [0, 0, 0, 0];
  const on = G.lookFrom({ glassOn: true, tint: "#ff8000", tintStrength: 0.5 });
  const off = G.lookFrom({ tint: "#ff8000", tintStrength: 0.5 });
  const T = L => G.wallTexel(L, 0.5, 0.5, 0, 0, 0, clear);
  check("glass: off, no tint", JSON.stringify(T(off)) === "[1,1,1]");
  check("glass: on, the light × mix(1, tint, Strength)", near(T(on)[0], 1) && near(T(on)[1], 0.5 + 0.5 * 128 / 255, 1e-3) && near(T(on)[2], 0.5), T(on).map(v => v.toFixed(3)).join());
  // Over Fill too (a window in tinted Fill): Fill × the tint.
  const wf = G.lookFrom({ glassOn: true, tint: "#0000ff", tintStrength: 1, scaleX: 0.3, scaleY: 0.3, fillColor: "#ffffff", fillOpacity: 0.5 });
  check("glass: Fill tinted too", near(G.wallTexel(wf, 0.05, 0.5, 0, 0, 0, clear)[0], 0) && near(G.wallTexel(wf, 0.05, 0.5, 0, 0, 0, clear)[2], 1));
  // Not the solid wall round a doorway.
  check("glass: the solid wall round a doorway isn't glass", JSON.stringify(G.wallTexel({ ...on, fillOpacity: 1 }, 0.5, 0.5, 0, 0, 0, clear, { solid: true })) === "[0,0,0]");
  // Thick glass deepens at a slant (Beer–Lambert through Thickness): pale green glass, 1 ft thick, a lamp straight
  // in front vs. one far along the wall.
  const pale = { glassOn: true, tint: "#40ff40", tintStrength: 0.3 };
  const thick = G.muralFrom({ ax: 0, ay: 0, bx: 2000, by: 0, bottom: 0, top: 400, thickness: 20, ...pale });
  const front = G.transmissionAt(thick, G.pointRig({ x: 1000, y: -200, z: 300, floor: 0, radius: 9000 }), 1000, 100, clear);
  const slant = G.transmissionAt(thick, G.pointRig({ x: 100, y: -30, z: 300, floor: 0, radius: 9000 }), 1500, 30, clear);
  check("glass: thick glass is deeper at a slant (red, light crossing more glass)", slant[0] < front[0] - 0.2 && near(front[0], 1 - 0.3 * (1 - 64 / 255), 0.01) && near(slant[1], 1, 1e-6), `${front.map(v => v.toFixed(2))} ${slant.map(v => v.toFixed(2))}`);
  // Ripple: only with Glass on; moves with time; shimmer between 1 − 0.25·r and 1.
  const r1 = G.lookFrom({ glassOn: true, ripple: 1 });
  check("ripple: none with Glass off", G.rippleAt(G.lookFrom({ ripple: 1 }), 0.3, 0.3) === null && G.animatedLook(G.lookFrom({ ripple: 1 }), 5, {}) .ripplePhase === 0);
  const a0 = G.rippleAt(G.animatedLook(r1, 0, {}), 0.3, 0.4), a1 = G.rippleAt(G.animatedLook(r1, 2, {}), 0.3, 0.4);
  check("ripple: it moves with time", Math.abs(a0.du - a1.du) > 1e-3 && Math.abs(a0.du) <= G.RIPPLE_AMP + 1e-9, `${a0.du} ${a1.du}`);
  let lo = 1, hi = 0;
  for (let i = 0; i < 200; i++) { const k = G.rippleAt(r1, i / 200, (i * 7 % 200) / 200).k; lo = Math.min(lo, k); hi = Math.max(hi, k); }
  check("ripple: shimmer between 0.75 and 1", lo >= 0.75 - 1e-9 && hi <= 1 && hi - lo > 0.15, `${lo} ${hi}`);
  // A stripe image under Ripple: the light pattern bends (a texel near a stripe's edge reads the other side).
  const stripes = (u, v) => (Math.floor(u * 10) % 2 ? [0, 0, 0, 1] : [0, 0, 0, 0]);
  const sl = G.lookFrom({ glassOn: true, ripple: 1 }), flat = G.lookFrom({ glassOn: true });
  let differ = 0;
  for (let i = 0; i < 100; i++) if (Math.abs(G.wallTexel(sl, i / 100 + 0.005, 0.37, 0, 0, 0, stripes)[0] - G.wallTexel(flat, i / 100 + 0.005, 0.37, 0, 0, 0, stripes)[0]) > 0.5) differ++;
  check("ripple: it bends the light pattern", differ > 3 && differ < 40, differ);
  check("glass: a plain pane image exists (Glass on, no image)", G.PLAIN_PANE.startsWith("data:image/png;base64,"));
  // The view through glass: what's seen past a pane, from the eye.
  const eye = { x: 0, y: 200, z: 100 };
  const reg = G.throughRegion(eye, [-100, 0, 100, 0], { bottom: 0, top: 200 }, 1000);
  const inside = (pts, x, y) => G.insideConvex(pts, x, y);
  check("view: the floor beyond the pane, between the rays past its ends", reg && inside(reg, 0, -300) && inside(reg, 140, -200) && !inside(reg, 0, 100) && !inside(reg, 300, -200), JSON.stringify(reg?.map(v => Math.round(v))));
  check("view: eyes over the glass, or under it, see past it", G.throughRegion({ ...eye, z: 250 }, [-100, 0, 100, 0], { bottom: 0, top: 200 }) === null && G.throughRegion({ ...eye, z: -5 }, [-100, 0, 100, 0], { bottom: 0, top: 200 }) === null);
  check("view: eyes on the pane's line, none", G.throughRegion({ x: 300, y: 0, z: 100 }, [-100, 0, 100, 0]) === null);
  check("view: see-through spans from sight runs", JSON.stringify(G.paneSpans([{ from: 0, to: 0.3, kind: "block" }, { from: 0.3, to: 0.5, kind: "open" }, { from: 0.5, to: 0.6, kind: "limited" }, { from: 0.6, to: 1, kind: "block" }])) === "[[0.3,0.6]]");
  check("view: Frost's blur, 0.32 squares at 1 (Slow Doors')", near(G.frostViewPx(1, 100), 32) && G.frostViewPx(0, 100) === 0);
}

// ---- Soft edges (0.13.3): free ends, top and bottom fade out past themselves; the light fades in behind the wall ----
{
  const black = () => [0, 0, 0, 1];
  const lamp = G.pointRig({ x: 200, y: 100, z: 300, floor: 0, radius: 2000 });
  const on = { soft: 12, softA: true, softB: true, softZ: true };
  const hard = wall(), soft = wall(on), shared = wall({ ...on, softA: false });
  const T = (m, x, y) => G.transmissionAt(m, lamp, x, y, black)[0];
  // At y = −30 the hard shadow's end a is at x = −60 (the ray from the lamp over (0, 0)).
  check("soft: inside the end, full as before", T(soft, -55, -30) < 0.02 && T(hard, -55, -30) < 0.02);
  check("soft: just past a free end, partly shaded (hard: lit)", T(soft, -64, -30) > 0.15 && T(soft, -64, -30) < 0.85 && T(hard, -64, -30) === 1, T(soft, -64, -30));
  check("soft: well past it, lit", T(soft, -80, -30) === 1);
  check("soft: an end shared with another mural wall stays hard", T(shared, -64, -30) === 1 && T(shared, -55, -30) < 0.02);
  check("soft: right behind the wall, full (0.14.3: no lit strip)", T(soft, 200, -0.01) < 0.02 && T(soft, 200, -3) < 0.02 && T(hard, 200, -3) < 0.02, [T(soft, 200, -0.01), T(soft, 200, -3)].join());
  check("soft: past the soft width behind the wall, full", T(soft, 200, -20) < 0.02);
  // The ramp lies on the light's side: full on the line, fading to nothing the soft width out (no step on the line).
  check("soft: on the light's side at the line, full (as just behind it)", T(soft, 200, 0.01) < 0.02, T(soft, 200, 0.01));
  // 0.15.0: a light's fade reaches only a quarter of the soft width in front (3 px of 12): no "cap" past the line.
  check("soft: on the light's side, half lit 1.5 px out, lit from a quarter of the width", Math.abs(T(soft, 200, 1.5) - 0.5) < 0.02 && T(soft, 200, 3.5) === 1 && T(hard, 200, 1.5) === 1, [T(soft, 200, 1.5), T(soft, 200, 3.5)].join());
  check("soft: the eye shadow's fade (softFront) reaches the whole width", Math.abs(G.transmissionAt({ ...soft, softFront: 12 }, lamp, 200, 3, black)[0] - 0.25) < 0.02);
  check("soft: the footprint holds the light's side of the line", G.insideConvex(G.footprint(soft, lamp), 200, 5));
  // The shadow's far edge (the wall's top): z ramps out too. Top 100 over a lamp at 300: the far edge at y = −50.
  check("soft: past the top's edge, partly shaded", T(soft, 200, -53) > 0.1 && T(soft, 200, -53) < 0.9 && T(hard, 200, -53) === 1, T(soft, 200, -53));
  const fp = G.footprint(soft, lamp);
  check("soft: the footprint holds the soft ends", G.insideConvex(fp, -64, -30) && G.insideConvex(fp, 200, -53));
  check("soft: none by default (old murals, tests)", hard.soft === 0 && !hard.softA);
  check("soft: the width in squares", G.EDGE_SOFT > 0 && G.EDGE_SOFT <= 0.2);
}

// ---- The eye texel (0.15.0): the outline from the alpha, crisp; the inside by its colours and Opacity, in proportion ----
{
  const eyeT = (look, a, rgb = [0.4, 0, 0]) => G.wallTexel(G.lookFrom({ blend: 3, ...look }), 0.5, 0.5, 0, 0, 0, () => [...rgb, a], { eye: true })[0];
  check("eye: an opaque painting hides all (Glass off: its colours dropped, as the eye shadow reads it)", eyeT({ glass: 0 }, 1) === 0);
  check("eye: Opacity 0.5 hides half, 0.6 hides 0.6 (no cut-off at 0.6: the user)", Math.abs(eyeT({ glass: 0, opacity: 0.5 }, 1) - 0.5) < 1e-9 && Math.abs(eyeT({ glass: 0, opacity: 0.6 }, 1) - 0.4) < 1e-9);
  check("eye: the outline is the alpha's, crisp: clear below 0.35, all there above 0.65", eyeT({ glass: 0 }, 0.3) === 1 && eyeT({ glass: 0 }, 0.7) === 0 && Math.abs(eyeT({ glass: 0 }, 0.5) - 0.5) < 1e-9);
  check("eye: Glass on, dark red glass lets its brightest channel by, the same up to its edge", Math.abs(eyeT({ glassOn: true, tintStrength: 0 }, 1) - 0.4) < 1e-9 && Math.abs(eyeT({ glassOn: true, tintStrength: 0 }, 0.7) - 0.4) < 1e-9);
  check("eye: Glass's tint counts (the brightest channel through it)", Math.abs(eyeT({ glassOn: true, tint: "#ff0000", tintStrength: 1 }, 1) - 0.4) < 1e-9 && eyeT({ glassOn: true, tint: "#0000ff", tintStrength: 1 }, 1) === 0);
}

// ---- Glass glow (0.18.0): Vivid and the light shader's gain ----------------------------------------
{
  const red06 = () => [0.6, 0, 0, 1];
  const rig = G.directionalRig({ toLight: 270, altitude: 45, floor: 0 });
  const T = o => G.transmissionAt(wall({ glass: 1, opacity: 1, ...o }), rig, 200, 50, red06);
  check("vivid: red 0.6 passes red at 1 (the default)", near(T({})[0], 1) && near(T({})[1], 0), T({}));
  check("vivid 0: as the image", near(T({ vivid: 0 })[0], 0.6), T({ vivid: 0 }));
  check("vivid 0.5: halfway", near(T({ vivid: 0.5 })[0], 0.8), T({ vivid: 0.5 }));
  check("vivid: a black lead line stays black", G.transmissionAt(wall({ glass: 1 }), rig, 200, 50, () => [0, 0, 0, 1]).every(v => near(v, 0)));
  check("vivid: Colour 0 (a plain shadow) unchanged", G.transmissionAt(wall({ glass: 0 }), rig, 200, 50, red06).every(v => near(v, 0)));
  check("vivid: sight reads the image as it is", G.sightProfile(G.lookFrom({ blend: 3, glass: 1, glassOn: true, tintStrength: 0 }), () => [0.3, 0.3, 0.3, 1], { columns: 4 })[0] < 0.31);
  check("vivid: the eye shadow too", near(G.wallTexel(G.lookFrom({ blend: 3, glass: 1, glassOn: true, tintStrength: 0 }), 0.5, 0.5, 0, 0, 0, () => [0.3, 0, 0, 1], { eye: true })[0], 0.3));
  check("gain: Glow ÷ how bright the light shows, from 0.15, at most 4", near(G.glassGain(0.3, 1), 1 / 0.3) && G.glassGain(0, 1) === 4 && near(G.glassGain(0.5, 2), 4) && G.glassGain(1, 1) === 1 && G.glassGain(0.3, 0) === 0 && G.glassGain(undefined, 1) === 1);
  const g = G.glowLight([0.3, 0.1, 0.1], 3), k = 1 + 2 * (1 - 0.1 / 0.3);
  check("glow: the coloured part raised, grey and clear kept", near(g[0], 0.3 * k) && near(g[1], 0.1 * k) && G.glowLight([0.2, 0.2, 0.2], 3).every(v => near(v, 0.2)) && G.glowLight([1, 1, 1], 3).every(v => near(v, 1)));
  check("glow: the note's case, red at 1 × gain at Brightness 0.5 (appears 0.3) lands at 1 after the light's 0.3", near(G.glowLight([1, 0, 0], G.glassGain(0.3, 1))[0] * 0.3, 1, 1e-6));
}

// ---- Mask layout ------------------------------------------------------------------------
{
  const a = G.maskLayout([[10, 10, 300, 10, 300, 200]], [0, 0, 1000, 1000]);
  check("layout on the texel grid", a.rect[0] % a.texel === 0 && a.rect[1] % a.texel === 0 && a.tw * a.texel === a.rect[2]);
  const big = G.maskLayout([null], [0, 0, 6000, 3000], { maxSide: 1024 });
  check("layout fits maxSide", big.tw <= 1024 && big.th <= 1024, `${big.tw}x${big.th}`);
  check("layout outside the bound: none", G.maskLayout([[2000, 2000, 2100, 2000, 2100, 2100]], [0, 0, 1000, 1000]) === null);
}

// ---- A directional light's bound: the view, snapped (0.17.1) ----------------------------------
{
  const scene = [0, 0, 4800, 4800], view = [252, 1098, 2496, 1404], b = G.viewBound(view, scene);
  check("view bound holds the view", b[0] <= view[0] && b[1] <= view[1] && b[0] + b[2] >= view[0] + view[2] && b[1] + b[3] >= view[1] + view[3], String(b));
  check("view bound: a small pan keeps it", String(G.viewBound([view[0] + 60, view[1] - 40, view[2], view[3]], scene)) === String(b));
  check("view bound: within the scene", String(G.viewBound([-500, -500, 2000, 1200], scene)) === "0,0,1536,768");
  check("view bound: no view, the scene; off the scene, none", G.viewBound(null, scene) === scene && G.viewBound([6000, 6000, 1000, 800], scene) === null);
  // The 48-square test scene at Quality 3: 8 px a texel for the scene, 2 for the view (the lattice was chunky).
  const old = G.maskLayout([null], scene, { minTexel: 2, maxSide: 1024 }), now = G.maskLayout([null], b, { minTexel: 2, maxSide: 2048 });
  check("view bound: Quality 3 at zoom 1, 2 px a texel (was 8)", old.texel === 8 && now.texel === 2, `${old.texel} → ${now.texel}`);
}

if (fails.length) { console.log(fails.join("\n")); console.log(`geometry: ${passed} passed, ${fails.length} FAILED`); process.exit(1); }
console.log(`geometry: ${passed} passed`);
