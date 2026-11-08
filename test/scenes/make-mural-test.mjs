// Writes test/scenes/mural-test.json: a scene laid out like the tests (test/look.mjs), one booth per case.
// Run: node test/scenes/make-mural-test.mjs. Built in Foundry by mural-test-macro.js.
// Grid 100 px = 5 ft, padding 0: coordinates are grid squares; heights and light radii in feet.
// Each booth is 12 × 12 squares: its lamp above (north of) its mural, the shadow falling south.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const A = "modules/penumbra-wall-murals/assets/";
const img = k => `${A}test/${k}.webp`;
const STAINED = { opacity: 1, glass: 1 };
const booth = (col, row) => [col * 12, row * 12];

/** One booth: a mural wall (a → b, squares within the booth), its heights and look, and its lamp. */
function station(col, row, { title, about, a, b, bottom = 0, top, mural, lamp, door = null, blocksSight = false }) {
  const [ox, oy] = booth(col, row);
  return {
    title, about, label: [ox + 0.4, oy + 0.3],
    wall: { c: [ox + a[0], oy + a[1], ox + b[0], oy + b[1]], bottom, top, door, ...(blocksSight ? { sight: "normal" } : {}), mural: { blend: 3, glass: 0, ...mural } },   // Colour 0 unless the booth says (1 is the default since 0.13.1)
    lamp: { x: ox + lamp.x, y: oy + lamp.y, elevation: lamp.z, dim: lamp.dim ?? 25, bright: lamp.bright ?? 10, bulb: lamp.bulb ?? 0 }
  };
}

const stations = [
  station(0, 0, { title: "1 · Tree card, swaying", about: "A 25 ft tree card, lamp 40 ft up, Bulb 1. Sway on (Mural Motion).",
    a: [4, 4], b: [8, 4], top: 25, mural: { image: img("tree"), motion: { sway: { amount: 0.5, period: 4, gust: 0.5 } } }, lamp: { x: 6, y: 2, z: 40, dim: 30, bulb: 1 } }),
  station(1, 0, { title: "2 · Stained glass", about: "Opacity 1, Colour 1: coloured light, dark lead. 2–12 ft up, lamp 14 ft, Bulb 0.5.",
    a: [5, 4], b: [7, 4], bottom: 2, top: 12, mural: { image: img("stained-glass"), ...STAINED }, lamp: { x: 6, y: 2.8, z: 14, bulb: 0.5 } }),
  station(2, 0, { title: "3 · Smoked glass", about: "Colour 0.4: dim, coloured light. Lamp 14 ft, Bulb 1.",
    a: [5, 4], b: [7, 4], bottom: 2, top: 12, mural: { image: img("stained-glass"), opacity: 1, glass: 0.4 }, lamp: { x: 6, y: 2.8, z: 14, bulb: 1 } }),
  station(3, 0, { title: "4 · Window in a solid wall", about: "20 × 10 ft wall, Fit, Scale 0.5: a window in the middle; Fill grey at Opacity 1 round it. Bulb 1. Sight from the image (0.12.0): the wall blocks sight except through the window at eye level (turn on Token Vision, put a token south of it).",
    a: [4, 4], b: [8, 4], top: 10, blocksSight: true, mural: { image: img("stained-glass"), ...STAINED, fit: "fit", scaleX: 0.5, scaleY: 0.5, fillColor: "#000000", fillOpacity: 1, sight: "image" }, lamp: { x: 6, y: 2.8, z: 14, bulb: 1 } }),
  station(0, 1, { title: "5 · Glass: a blue frosted, rippled pane", about: "As 4, with Glass on (0.13.0): Tint #7090d0 at Strength 0.5, Frost 0.4, Ripple 0.4. The light through it is tinted, softer further out and wobbles; with Token Vision on, a token south of it sees the far side tinted, blurred and bent through the window.",
    a: [4, 4], b: [8, 4], top: 10, blocksSight: true, mural: { image: img("stained-glass"), ...STAINED, fit: "fit", scaleX: 0.5, scaleY: 0.5, fillColor: "#000000", fillOpacity: 1, sight: "image", glassOn: true, tint: "#7090d0", tintStrength: 0.5, frost: 0.4, ripple: 0.4 }, lamp: { x: 6, y: 2.8, z: 14, bulb: 1 } }),
  station(1, 1, { title: "6 · Tiled glass", about: "Repeat, Scale 0.25 × 0.5 on a 30 ft wall. Lamp 14 ft, no bulb (hard).",
    a: [3, 4], b: [9, 4], bottom: 2, top: 12, mural: { image: img("stained-glass"), ...STAINED, repeat: true, scaleX: 0.25, scaleY: 0.5 }, lamp: { x: 6, y: 2.8, z: 14 } }),
  station(2, 1, { title: "7 · Fence", about: "A 35 ft fence, 6 ft tall, lamp 15 ft up to one side. Bulb 1.",
    a: [2.5, 4], b: [9.5, 4], top: 6, mural: { image: img("fence") }, lamp: { x: 3, y: 2, z: 15, bulb: 1 } }),
  station(3, 1, { title: "8 · Hedge end on, 3 ft thick", about: "The lamp looks along the hedge: Thickness keeps its shadow solid.",
    a: [6, 3.5], b: [6, 9.5], top: 6, mural: { image: img("hedge"), thickness: 3 }, lamp: { x: 6, y: 1.5, z: 10, bulb: 0.5 } }),
  station(0, 2, { title: "9 · Railing 1 ft deep", about: "Thickness 1, lamp 22 ft up to the side. Bulb 1.",
    a: [4, 4], b: [9.5, 4], top: 8, mural: { image: img("fence"), thickness: 1 }, lamp: { x: 2, y: 2, z: 22, dim: 30, bulb: 1 } }),
  station(1, 2, { title: "10 · Lattice gate (door, @door), Bulb 1", about: "A double swinging door; its image is the door's own (@door). Open and close it: the shadow follows the leaves.",
    a: [5, 4], b: [7, 4], top: 9, door: { type: "swing", double: true, texture: img("lattice") }, mural: { image: "@door" }, lamp: { x: 6, y: 2.1, z: 12, bulb: 1 } }),
  station(2, 2, { title: "11 · Lattice, Bulb 2", about: "The gate's image on a plain wall, Bulb 2.",
    a: [5, 4], b: [7, 4], top: 9, mural: { image: img("lattice") }, lamp: { x: 6, y: 2.1, z: 12, bulb: 2 } }),
  station(3, 2, { title: "12 · Lattice, Bulb 4", about: "Bulb 4: so wide, this close, the lattice mostly washes out (as Penumbra's walls would).",
    a: [5, 4], b: [7, 4], top: 9, mural: { image: img("lattice") }, lamp: { x: 6, y: 2.1, z: 12, bulb: 4 } }),
  // 0.8.0
  station(2, 3, { title: "14 · Tree card turning to face the lamp", about: "Turn to face each light, Height from image: the lamp is off to its side (edge on, a plain card casts nothing). Move the lamp round it.",
    a: [4, 5], b: [8, 5], top: 10, mural: { image: img("tree"), face: true, heightFromImage: true }, lamp: { x: 10.5, y: 5, z: 50, dim: 35, bulb: 1 } }),
  station(3, 3, { title: "15 · Window turned 30°", about: "Rotation 30, Fit, Scale 0.5, red Fill at 0.5 round it. Bulb 1.",
    a: [4, 4], b: [8, 4], top: 10, mural: { image: img("stained-glass"), ...STAINED, fit: "fit", scaleX: 0.5, scaleY: 0.5, rotation: 30, fillColor: "#ff4040", fillOpacity: 0.5 }, lamp: { x: 6, y: 2.8, z: 14, bulb: 1 } })
];

// Row 3: the long broken stone wall (64 ft, 8 ft tall, 1.5 ft thick), two lamps.
const [sx, sy] = booth(0, 3);
const stone = {
  title: "13 · Broken stone wall, 64 ft", about: "A long solo wall, Thickness 1.5. Two lamps; try the directional light too (hidden: show it).",
  label: [sx + 0.4, sy + 0.3],
  wall: { c: [sx + 8, sy + 5, sx + 8 + 12.8, sy + 5], bottom: 0, top: 8, door: null, mural: { blend: 3, glass: 0, image: `${A}broken-stone-wall.webp`, thickness: 1.5 } },
  lamps: [{ x: sx + 11, y: sy + 3, elevation: 12, dim: 35, bright: 10, bulb: 1 }, { x: sx + 18, y: sy + 2.5, elevation: 20, dim: 40, bright: 10, bulb: 2 }]
};

const layout = {
  name: "Penumbra – Wall Murals test",
  about: "One booth per test case (test/look.mjs): a lamp north of a mural, its shadow falling south. Grid 100 px = 5 ft. Bulbs are Penumbra's (soft shadows); without Penumbra the shadows are hard.",
  grid: { size: 100, distance: 5, units: "ft" },
  squares: [48, 48],
  darkness: 0.7,
  background: "#7a7268",
  stations, stone,
  directional: { x: 36, y: 34, rotation: 15, altitude: 35, size: 1.5, hidden: true }
};
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "mural-test.json");
fs.writeFileSync(out, JSON.stringify(layout, null, 2) + "\n");
console.log(`wrote ${path.relative(process.cwd(), out)}: ${stations.length + 1} murals`);
