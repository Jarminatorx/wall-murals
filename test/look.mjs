// A look sheet: mural shadows rendered on the GPU (MuralPainter, as in Foundry)
// over a lit stone floor, six cases side by side. Writes test/out/look.png.
// Not a pass / fail test: it's for looking at.
// Run: node test/look.mjs   (PLAYWRIGHT_PATH, PIXI_PATH to override)
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? "playwright");
const pixiDir = (() => { let d = path.dirname(require.resolve("pixi.js")); while (!fs.existsSync(path.join(d, "dist/pixi.min.js")) && d !== path.dirname(d)) d = path.dirname(d); return d; })();
const pixiFile = process.env.PIXI_PATH ?? path.join(pixiDir, "dist/pixi.min.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outFile = path.join(root, "test/out/look.png");

const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage();
page.on("console", m => { if (m.type() === "error") console.log("[page]", m.text()); });
await page.route("http://t/**", route => {
  const url = new URL(route.request().url());
  if (url.pathname === "/") return route.fulfill({ body: `<!doctype html><html><body><script src="http://t/pixi.js"></script></body></html>`, contentType: "text/html" });
  if (url.pathname === "/pixi.js") return route.fulfill({ path: pixiFile, contentType: "text/javascript" });
  return route.fulfill({ path: path.join(root, url.pathname), contentType: "text/javascript" });
});
await page.goto("http://t/");

const dataUrl = await page.evaluate(async () => {
  const G = await import("http://t/scripts/mural-geometry.js");
  const R = await import("http://t/scripts/mural-render.js");
  const C = await import("http://t/scripts/card-preview.js");
  const renderer = new PIXI.Renderer({ width: 64, height: 64 });
  const painter = new R.MuralPainter(renderer);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const canvasOf = (w, h, draw) => { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); return c; };

  // ---- Images (as a user would paint them: alpha for the shape) ----
  const tree = canvasOf(192, 256, (g, w, h) => {
    g.fillStyle = "#5a3a1e"; g.fillRect(w / 2 - 12, 140, 24, h - 140);
    g.strokeStyle = "#5a3a1e"; g.lineWidth = 7;
    for (const [x, y] of [[50, 90], [140, 80], [70, 50], [125, 120]]) { g.beginPath(); g.moveTo(w / 2, 150); g.lineTo(x, y); g.stroke(); }
    g.fillStyle = "#2f6b2a";
    for (let i = 0; i < 70; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 80; g.beginPath(); g.arc(96 + Math.cos(a) * r, 95 + Math.sin(a) * r * 0.85, 10 + rnd() * 16, 0, 6.283); g.fill(); }
    g.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 26; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 70; g.beginPath(); g.arc(96 + Math.cos(a) * r, 95 + Math.sin(a) * r * 0.85, 4 + rnd() * 9, 0, 6.283); g.fill(); }
  });
  const glass = canvasOf(128, 128, (g, w, h) => {
    const cols = ["#d22b2b", "#2b5bd2", "#e8c230", "#2ba84a", "#9b2bd2", "#e8782b"];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { g.fillStyle = cols[(i * 3 + j * 5) % cols.length]; g.globalAlpha = 0.35 + 0.1 * ((i + 2 * j) % 4); g.fillRect(i * 32, j * 32, 32, 32); }
    g.globalAlpha = 1; g.strokeStyle = "#111"; g.lineWidth = 5;
    for (let k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(k * 32, 0); g.lineTo(k * 32, h); g.moveTo(0, k * 32); g.lineTo(w, k * 32); g.stroke(); }
    g.beginPath(); g.arc(64, 64, 30, 0, 6.283); g.stroke();
  });
  const fence = canvasOf(512, 96, (g, w, h) => {
    g.fillStyle = "#6b4a2b";
    for (let x = 4; x < w; x += 40) { g.beginPath(); g.moveTo(x, 12); g.lineTo(x + 6, 2); g.lineTo(x + 12, 12); g.lineTo(x + 12, h); g.lineTo(x, h); g.fill(); }
    g.fillRect(0, 24, w, 9); g.fillRect(0, 62, w, 9);
  });
  // A lattice gate (diamond iron bars in a frame), for the door cases.
  const lattice = canvasOf(256, 256, (g, w, h) => {
    g.strokeStyle = "#2a2a2a"; g.lineWidth = 7;
    g.strokeRect(4, 4, w - 8, h - 8);
    g.lineWidth = 5;
    for (let k = -h; k < w; k += 40) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + h, h); g.stroke(); g.beginPath(); g.moveTo(k + h, 0); g.lineTo(k, h); g.stroke(); }
    g.lineWidth = 9; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
  });
  const hedge = canvasOf(256, 64, (g, w, h) => {
    g.fillStyle = "#2c5e26"; g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) g.lineTo(x, 6 + rnd() * 10);
    g.lineTo(w, h); g.fill();
    g.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 30; i++) { g.beginPath(); g.arc(rnd() * w, 20 + rnd() * 40, 2 + rnd() * 4, 0, 6.283); g.fill(); }
  });
  // The image, and its blurred copies as murals.js builds them (soft edges from a bulb, 0.7.0).
  const texCache = new Map();
  const tex = c => {
    if (texCache.has(c)) return texCache.get(c);
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    // 0.24.0: and its pane map as one more row, as murals.js builds it.
    const pc = document.createElement("canvas"); pc.width = c.width; pc.height = 2 * c.height;
    pc.getContext("2d").drawImage(c, 0, 0);
    pc.getContext("2d").putImageData(new ImageData(G.paneRow(d, c.width, c.height), c.width, c.height), 0, c.height);
    const t = PIXI.Texture.from(pc, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF });
    t.penumbraLevels = 1; t.penumbraRows = 2;
    const pyr = G.blurPyramid(d, c.width, c.height), lay = G.pyramidLayout(pyr);
    const bc = document.createElement("canvas"); bc.width = lay.W; bc.height = lay.H;
    pyr.forEach((l, k) => bc.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(l.data), l.w, l.h), lay.rects[k][0], lay.rects[k][1]));
    t.penumbraBlur = { texture: PIXI.Texture.from(bc, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF }), ...lay };
    texCache.set(c, t);
    return t;
  };

  // 0.24.0: a bars grille (as Slow Doors' bars-grille: dark iron slats, anti-aliased), for Glass.
  const grille = canvasOf(256, 128, (g, w, h) => {
    g.fillStyle = "#2b2b2b";
    for (let y = 10; y < h; y += 26) g.fillRect(0, y, w, 9);
    g.fillRect(6, 0, 8, h); g.fillRect(w / 2 - 4, 0, 8, h); g.fillRect(w - 14, 0, 8, h);
    g.save(); g.translate(w / 2, h / 2); g.rotate(-0.35); g.fillRect(-w, -4, 2 * w, 8); g.restore();
  });
  // 0.19.0: the glass lab's window (tools/make-glass-lab.py): lead solid, panes glass at alpha 0.55–0.85, a hole.
  const lab = await (async () => { const b = await (await fetch("http://t/assets/test/glass-lab.webp")).blob(), bm = await createImageBitmap(b, { premultiplyAlpha: "none" }); return canvasOf(bm.width, bm.height, g => g.drawImage(bm, 0, 0)); })();
  // ---- Cases (1000 × 1000 world px, 100 px = 5 ft: 20 px a foot) ----
  const ft = 20;
  const cases = [
    { title: "Tree card (25 ft), lamp 20 ft up", img: tree, m: { ax: 350, ay: 450, bx: 650, by: 450, bottom: 0, top: 25 * ft }, lamp: { x: 500, y: 230, z: 20 * ft, r: 750 } },
    { title: "Same tree, lamp 40 ft up", img: tree, m: { ax: 350, ay: 450, bx: 650, by: 450, bottom: 0, top: 25 * ft }, lamp: { x: 500, y: 230, z: 40 * ft, r: 750 } },
    { title: "Stained glass (panes at alpha 0.35–0.65), lamp behind", img: glass, m: { ax: 400, ay: 420, bx: 600, by: 420, bottom: 2 * ft, top: 12 * ft }, lamp: { x: 500, y: 300, z: 14 * ft, r: 750 } },
    { title: "Fence, directional 35°, slanting", img: fence, m: { ax: 150, ay: 380, bx: 850, by: 380, bottom: 0, top: 6 * ft }, dir: { toLight: 235, altitude: 35 } },
    { title: "Hedge end on, no thickness", img: hedge, m: { ax: 500, ay: 250, bx: 500, by: 650, bottom: 0, top: 6 * ft }, dir: { toLight: 265, altitude: 30 } },
    { title: "Hedge end on, 3 ft thick", img: hedge, m: { ax: 500, ay: 250, bx: 500, by: 650, bottom: 0, top: 6 * ft, thickness: 3 * ft }, dir: { toLight: 265, altitude: 30 } },
    { title: "Glass tiled: Repeat, Scale 0.25 × 0.5", img: glass, m: { ax: 200, ay: 420, bx: 800, by: 420, bottom: 2 * ft, top: 12 * ft, repeat: true, scaleX: 0.25, scaleY: 0.5 }, lamp: { x: 500, y: 300, z: 14 * ft, r: 750 } },
    { title: "Glass graded: Sat 1, Contrast 0.6, Bright 1.3", img: glass, m: { ax: 400, ay: 420, bx: 600, by: 420, bottom: 2 * ft, top: 12 * ft, saturation: 1, contrast: 0.6, brightness: 1.3 }, lamp: { x: 500, y: 300, z: 14 * ft, r: 750 } },
    { title: "Tree at Gain 0.5, mirrored (Scale X −1)", img: tree, m: { ax: 350, ay: 450, bx: 650, by: 450, bottom: 0, top: 25 * ft, alphaGain: 0.5, scaleX: -1 }, lamp: { x: 500, y: 230, z: 40 * ft, r: 750 } },
    { title: "Railing 1 ft deep, lamp 22 ft up to the side", img: fence, m: { ax: 400, ay: 300, bx: 700, by: 300, bottom: 0, top: 8 * ft, thickness: 1 * ft }, lamp: { x: 120, y: 60, z: 22 * ft, r: 1000 } },
    { title: "Same railing, 3 ft deep", img: fence, m: { ax: 400, ay: 300, bx: 700, by: 300, bottom: 0, top: 8 * ft, thickness: 3 * ft }, lamp: { x: 120, y: 60, z: 22 * ft, r: 1000 } },
    ...[[0, "closed"], [40, "swinging (40°)"], [90, "open"]].map(([deg, what]) => {
      const a = deg * Math.PI / 180, L = 100;
      const pieces = [   // open: the leaves still stand, swung (0.6.0)
        { ax: 400, ay: 520, bx: 400 + L * Math.cos(a), by: 520 + L * Math.sin(a), u0: 0, u1: 0.5 },
        { ax: 600 - L * Math.cos(a), ay: 520 + L * Math.sin(a), bx: 600, by: 520, u0: 0.5, u1: 1 }
      ];
      return { title: `Lattice gate (@door), ${what}`, img: lattice, ms: pieces.map(p => ({ ...p, bottom: 0, top: 9 * ft })), lamp: { x: 500, y: 330, z: 12 * ft, r: 750 } };
    }),
    { title: "Smoked glass: Tint grey", img: glass, m: { ax: 400, ay: 420, bx: 600, by: 420, bottom: 2 * ft, top: 12 * ft, tint: "#707070" }, lamp: { x: 500, y: 300, z: 14 * ft, r: 750 } },
    { title: "Window: Scale 0.5, Fill blue glass at 0.3", img: glass, m: { ax: 300, ay: 420, bx: 700, by: 420, bottom: 0, top: 10 * ft, scaleX: 0.5, scaleY: 0.5, fillColor: "#7090d0", fillOpacity: 0.3 }, lamp: { x: 500, y: 300, z: 14 * ft, r: 750 } },
    { title: "Window in a solid wall: Fill opacity 1", img: glass, m: { ax: 300, ay: 420, bx: 700, by: 420, bottom: 0, top: 10 * ft, scaleX: 0.5, scaleY: 0.5, fillColor: "#000000", fillOpacity: 1 }, lamp: { x: 500, y: 300, z: 14 * ft, r: 750 } },
    { title: "Card: 20 × 10 ft wall, Fit, Scale 0.5, Fill", img: glass, card: { length: 20, height: 10, look: { fit: "fit", scaleX: 0.5, scaleY: 0.5, fillColor: "#7090d0", fillOpacity: 0.3 } } },
    { title: "Card: same wall, Stretch (no Fit)", img: glass, card: { length: 20, height: 10, look: { scaleX: 0.5, scaleY: 0.5, fillColor: "#7090d0", fillOpacity: 0.3 } } },
    // 0.7.0: soft edges from Penumbra's bulb (Bulb size is a diameter in grid squares; 100 px a square here).
    { title: "Lattice gate closed, Bulb 1", img: lattice, ms: [{ ax: 400, ay: 520, bx: 600, by: 520, bottom: 0, top: 9 * ft }], lamp: { x: 500, y: 330, z: 12 * ft, r: 750, bulb: 50 } },
    { title: "Lattice gate closed, Bulb 2", img: lattice, ms: [{ ax: 400, ay: 520, bx: 600, by: 520, bottom: 0, top: 9 * ft }], lamp: { x: 500, y: 330, z: 12 * ft, r: 750, bulb: 100 } },
    { title: "Lattice gate closed, Bulb 4 (soft)", img: lattice, ms: [{ ax: 400, ay: 520, bx: 600, by: 520, bottom: 0, top: 9 * ft }], lamp: { x: 500, y: 330, z: 12 * ft, r: 750, bulb: 200 } },
    { title: "Smoked glass, Bulb 4 (soft)", img: glass, m: { ax: 400, ay: 420, bx: 600, by: 420, bottom: 2 * ft, top: 12 * ft, tint: "#707070" }, lamp: { x: 500, y: 300, z: 14 * ft, r: 750, bulb: 200 } },
    { title: "Tree, lamp 20 ft up, Bulb 2", img: tree, m: { ax: 350, ay: 450, bx: 650, by: 450, bottom: 0, top: 25 * ft }, lamp: { x: 500, y: 230, z: 20 * ft, r: 750, bulb: 100 } },
    { title: "Fence, directional 35°, size 1.5°", img: fence, m: { ax: 150, ay: 380, bx: 850, by: 380, bottom: 0, top: 6 * ft }, dir: { toLight: 235, altitude: 35, size: 1.5 } },
    { title: "Window with Fill, Bulb 3", img: glass, m: { ax: 300, ay: 420, bx: 700, by: 420, bottom: 0, top: 10 * ft, scaleX: 0.5, scaleY: 0.5, fillColor: "#000000", fillOpacity: 1 }, lamp: { x: 500, y: 300, z: 14 * ft, r: 750, bulb: 150 } },
    { title: "Railing 3 ft deep, Bulb 2", img: fence, m: { ax: 400, ay: 300, bx: 700, by: 300, bottom: 0, top: 8 * ft, thickness: 3 * ft }, lamp: { x: 120, y: 60, z: 22 * ft, r: 1000, bulb: 100 } },
    { title: "Window turned 30° (Rotation), Fill 0.5 red", img: glass, m: { ax: 300, ay: 420, bx: 700, by: 420, bottom: 0, top: 10 * ft, scaleX: 0.3, scaleY: 0.6, rotation: 30, aspect: 2, fillColor: "#ff4040", fillOpacity: 0.5 }, lamp: { x: 500, y: 300, z: 14 * ft, r: 750 } },
    { title: "Card: rotated window, red Fill 0.5, dotted wall", img: glass, card: { length: 20, height: 10, frame: 8, look: { scaleX: 0.3, scaleY: 0.6, rotation: 30, fillColor: "#ff4040", fillOpacity: 0.5 } } },
    { title: "Card: a door, doorway 0–7 of 10 ft, solid round it", img: lattice, card: { length: 6, height: 10, frame: 8, band: { from: 0.3, to: 1 }, look: { fillOpacity: 1 } } },
    { title: "Glass lab: the floor through the window", img: lab, m: { ax: 350, ay: 420, bx: 650, by: 420, bottom: 1 * ft, top: 11 * ft }, lamp: { x: 500, y: 250, z: 14 * ft, r: 900 } },
    { title: "Glass lab: what the eye sees past it", img: lab, grey: true, m: { ax: 350, ay: 420, bx: 650, by: 420, bottom: 1 * ft, top: 11 * ft }, lamp: { x: 500, y: 250, z: 5 * ft, r: 900 } },
    { title: "Glass lab: Invert (bars are glass)", img: lab, m: { ax: 350, ay: 420, bx: 650, by: 420, bottom: 1 * ft, top: 11 * ft, alphaInvert: true }, lamp: { x: 500, y: 250, z: 14 * ft, r: 900 } },
    { title: "Glass lab: Gain 0.5 (thin lead and panes)", img: lab, m: { ax: 350, ay: 420, bx: 650, by: 420, bottom: 1 * ft, top: 11 * ft, alphaGain: 0.5 }, lamp: { x: 500, y: 250, z: 14 * ft, r: 900 } },
    { title: "Glass lab: Lift 0.6 (the hole fills in)", img: lab, m: { ax: 350, ay: 420, bx: 650, by: 420, bottom: 1 * ft, top: 11 * ft, alphaLift: 0.6 }, lamp: { x: 500, y: 250, z: 14 * ft, r: 900 } },
    { title: "Card: the glass lab (Image colours)", img: lab, card: { length: 15, height: 10, mode: "image", look: {} } },
    { title: "Card preview: tiled glass, 30 × 10 ft", img: glass, card: { length: 30, height: 10, look: { repeat: true, scaleX: 0.25, scaleY: 0.5, offsetX: 0.1, saturation: 0.5 } } },
    // 0.24.0: Glass. The grille as it is, at Gain 0 (no dark outline left), Bars are glass, Gaps are glass.
    { title: "Grille, Glass None", img: grille, m: { ax: 330, ay: 420, bx: 670, by: 420, bottom: 0, top: 9 * ft }, lamp: { x: 500, y: 280, z: 13 * ft, r: 900 } },
    { title: "Grille, Gain 0: clear, no outline", img: grille, m: { ax: 330, ay: 420, bx: 670, by: 420, bottom: 0, top: 9 * ft, alphaGain: 0 }, lamp: { x: 500, y: 280, z: 13 * ft, r: 900 } },
    { title: "Grille, Bars are glass (Tint blue)", img: grille, m: { ax: 330, ay: 420, bx: 670, by: 420, bottom: 0, top: 9 * ft, glassParts: "bars", tint: "#5090ff" }, lamp: { x: 500, y: 280, z: 13 * ft, r: 900 } },
    { title: "Grille, Gaps are glass (Tint amber)", img: grille, m: { ax: 330, ay: 420, bx: 670, by: 420, bottom: 0, top: 9 * ft, glassParts: "gaps", tint: "#ffb040" }, lamp: { x: 500, y: 280, z: 13 * ft, r: 900 } },
    { title: "Grille, Gaps are glass, Frost 0.6", img: grille, m: { ax: 330, ay: 420, bx: 670, by: 420, bottom: 0, top: 9 * ft, glassParts: "gaps", tint: "#ffb040", frost: 0.6 }, lamp: { x: 500, y: 280, z: 13 * ft, r: 900 } },
    { title: "Grille, Bars are glass: what the eye sees", img: grille, grey: true, m: { ax: 330, ay: 420, bx: 670, by: 420, bottom: 0, top: 9 * ft, glassParts: "bars" }, lamp: { x: 500, y: 280, z: 5 * ft, r: 900 } }
  ];
  const P = 300, S = 1000 / P;   // panel px, world px per panel px
  const sheet = document.createElement("canvas");
  sheet.width = 3 * P; sheet.height = Math.ceil(cases.length / 3) * (P + 26);
  const sg = sheet.getContext("2d");
  sg.fillStyle = "#1b1b1b"; sg.fillRect(0, 0, sheet.width, sheet.height);
  for (const [k, cs] of cases.entries()) {
    if (cs.card) {
      // The sheet's card, as drawn there (pop-out size).
      const g = cs.img.getContext("2d"), id = g.getImageData(0, 0, cs.img.width, cs.img.height);
      const cv = document.createElement("canvas");
      C.drawCard(cv, { pixels: { data: id.data, w: cs.img.width, h: cs.img.height }, look: cs.card.look, length: cs.card.length, height: cs.card.height, band: cs.card.band ?? null, frame: cs.card.frame ?? 0, mode: cs.card.mode, width: P - 20, maxHeight: P - 20 });
      const px = (k % 3) * P, py = Math.floor(k / 3) * (P + 26) + 26;
      sg.drawImage(cv, px + 10, py + (P - cv.height) / 2);
      sg.fillStyle = "#eee"; sg.font = "14px sans-serif"; sg.fillText(cs.title, px + 8, py - 8);
      continue;
    }
    const ms = (cs.ms ?? [cs.m]).map(x => G.muralFrom(x)), m = ms[0];
    const rig0 = cs.lamp ? G.pointRig({ x: cs.lamp.x, y: cs.lamp.y, z: cs.lamp.z, floor: 0, radius: cs.lamp.r }) : G.directionalRig({ ...cs.dir, floor: 0 });
    const rig = cs.lamp?.bulb ? { ...rig0, bulb: cs.lamp.bulb } : cs.dir?.size ? { ...rig0, bulb: Math.tan(cs.dir.size * Math.PI / 180) } : rig0;
    const layout = { rect: [0, 0, 1000, 1000], tw: P, th: P, texel: S };
    const rt = PIXI.RenderTexture.create({ width: P, height: P });
    const t = tex(cs.img);
    painter.paint(rt, layout, rig, ms.filter(x => G.relevant(x, rig)).map(x => ({ mural: x, texture: t, footprint: G.footprint(x, rig) })), { lightSamples: 16, grey: !!cs.grey });
    const T = renderer.extract.pixels(rt);
    rt.destroy(true);
    const img = sg.createImageData(P, P);
    for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) {
      const x = (i + 0.5) * S, y = (j + 0.5) * S, o = (j * P + i) * 4;
      // Stone floor with a 5 ft grid.
      const grid = (x % 100 < 2.5 || y % 100 < 2.5) ? 0.8 : 1;
      const n = 0.93 + 0.07 * Math.sin(x * 0.07) * Math.cos(y * 0.05);
      const floor = [0.74 * grid * n, 0.70 * grid * n, 0.63 * grid * n];
      let k0 = 1;
      if (cs.lamp) { const d = Math.hypot(x - cs.lamp.x, y - cs.lamp.y) / cs.lamp.r; k0 = d >= 1 ? 0 : d < 0.4 ? 1 : 1 - (d - 0.4) / 0.6; }
      for (let c = 0; c < 3; c++) img.data[o + c] = Math.round(255 * Math.min(1, floor[c] * (0.12 + 0.95 * k0 * T[o + c] / 255)));
      img.data[o + 3] = 255;
    }
    const px = (k % 3) * P, py = Math.floor(k / 3) * (P + 26) + 26;
    sg.putImageData(img, px, py);
    // The wall (a white line, or its thickness), the lamp, the light's direction.
    sg.save(); sg.translate(px, py); sg.scale(1 / S, 1 / S);
    sg.strokeStyle = "rgba(255,255,255,0.9)"; sg.lineWidth = 4; sg.lineCap = "butt";
    if (cs.ms) {
      // Door leaves (or, open, the doorway's line, dashed).
      if (!ms.length) { sg.setLineDash([16, 12]); sg.beginPath(); sg.moveTo(400, 520); sg.lineTo(600, 520); sg.stroke(); sg.setLineDash([]); }
      for (const x of ms) { sg.beginPath(); sg.moveTo(x.ax, x.ay); sg.lineTo(x.bx, x.by); sg.stroke(); }
    } else if (m.half > 0) {
      // A thick mural: its outline.
      const ox = m.nx * m.half, oy = m.ny * m.half;
      sg.beginPath(); sg.moveTo(m.ax + ox, m.ay + oy); sg.lineTo(m.bx + ox, m.by + oy); sg.lineTo(m.bx - ox, m.by - oy); sg.lineTo(m.ax - ox, m.ay - oy); sg.closePath(); sg.stroke();
    } else { sg.beginPath(); sg.moveTo(cs.m.ax, cs.m.ay); sg.lineTo(cs.m.bx, cs.m.by); sg.stroke(); }
    if (cs.lamp) {
      sg.fillStyle = "#ffd84a"; sg.beginPath(); sg.arc(cs.lamp.x, cs.lamp.y, 14, 0, 6.283); sg.fill();
      // The bulb (as Penumbra draws it: a dotted ring).
      if (cs.lamp.bulb) { sg.strokeStyle = "rgba(255,216,74,0.8)"; sg.lineWidth = 3; sg.setLineDash([10, 10]); sg.beginPath(); sg.arc(cs.lamp.x, cs.lamp.y, cs.lamp.bulb, 0, 6.283); sg.stroke(); sg.setLineDash([]); }
    }
    else {
      const t = cs.dir.toLight * Math.PI / 180, cx = 880, cy = 120, L = 70;
      sg.strokeStyle = "#ffd84a"; sg.lineWidth = 8; sg.beginPath(); sg.moveTo(cx + Math.cos(t) * L, cy + Math.sin(t) * L); sg.lineTo(cx - Math.cos(t) * L, cy - Math.sin(t) * L); sg.stroke();
      sg.fillStyle = "#ffd84a"; sg.beginPath(); sg.arc(cx - Math.cos(t) * L, cy - Math.sin(t) * L, 14, 0, 6.283); sg.fill();
    }
    sg.restore();
    // The image itself, small, in the corner.
    const th = 60, tw = th * cs.img.width / cs.img.height;
    sg.fillStyle = "rgba(255,255,255,0.15)"; sg.fillRect(px + 6, py + P - th - 6, Math.min(tw, 120), th);
    sg.drawImage(cs.img, px + 6, py + P - th - 6, Math.min(tw, 120), th);
    sg.fillStyle = "#eee"; sg.font = "14px sans-serif"; sg.fillText(cs.title, px + 8, py - 8);
  }
  return sheet.toDataURL("image/png");
});
await browser.close();
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, Buffer.from(dataUrl.split(",")[1], "base64"));
console.log(`look: wrote ${path.relative(root, outFile)}`);
