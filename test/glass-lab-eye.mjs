// The glass lab from a token's eyes (step 2 check): the lab's scene (tools/make-glass-lab.py, glass-lab-macro.js),
// the floor lit by the lamp through the window, then what the eye shadow lets a token south of it see.
// Not pass / fail: writes test/out/glass-lab-eye.png. Run: node test/glass-lab-eye.mjs
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? "playwright");
const pixiDir = (() => { let d = path.dirname(require.resolve("pixi.js")); while (!fs.existsSync(path.join(d, "dist/pixi.min.js")) && d !== path.dirname(d)) d = path.dirname(d); return d; })();
const pixiFile = process.env.PIXI_PATH ?? path.join(pixiDir, "dist/pixi.min.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outFile = path.join(root, "test/out/glass-lab-eye.png");
const cases = JSON.parse(process.env.LAB_CASES ?? "null");

const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage();
page.on("console", m => console.log("[page]", m.text()));
await page.route("http://t/**", route => {
  const url = new URL(route.request().url());
  if (url.pathname === "/") return route.fulfill({ body: `<!doctype html><html><body><script src="http://t/pixi.js"></script></body></html>`, contentType: "text/html" });
  if (url.pathname === "/pixi.js") return route.fulfill({ path: pixiFile, contentType: "text/javascript" });
  return route.fulfill({ path: path.join(root, url.pathname), contentType: url.pathname.endsWith(".webp") ? "image/webp" : "text/javascript" });
});
await page.goto("http://t/");

const dataUrl = await page.evaluate(async cases => {
  const G = await import("http://t/scripts/mural-geometry.js");
  const R = await import("http://t/scripts/mural-render.js");
  const renderer = new PIXI.Renderer({ width: 64, height: 64 });
  const painter = new R.MuralPainter(renderer);
  const b = await (await fetch("http://t/assets/test/glass-lab.webp")).blob();
  const bm = await createImageBitmap(b, { premultiplyAlpha: "none" });
  const lab = document.createElement("canvas"); lab.width = bm.width; lab.height = bm.height; lab.getContext("2d").drawImage(bm, 0, 0);
  const solidC = document.createElement("canvas"); solidC.width = solidC.height = 4;
  { const g = solidC.getContext("2d"); g.fillStyle = "#000"; g.fillRect(0, 0, 4, 4); }
  const texOf = c => PIXI.Texture.from(c, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF });
  const labT = texOf(lab), solidT = texOf(solidC);
  // The lab (glass-lab-macro.js): 100 px a square, 5 ft; 20 px a foot. The scene 1500 × 1200.
  const ft = 20, W = 1500, H = 1200, P = 450, S = W / P, PH = Math.round(H / S);
  const plain = [[200, 550], [950, 1300]].map(([a, c]) => ({ ax: a, ay: 500, bx: c, by: 500, bottom: 0, top: 12 * ft }));
  const lamp = { x: 818, y: 114, z: 19 * ft, dim: 1264, bright: 800 };   // the user's diagnose: the lamp at 380 px (19 ft)
  const eye = { x: 750, y: 750, z: 14.45 * ft };   // the user's token, raised 10 ft (Token#losHeight 14.45)
  const list = cases ?? [
    { title: "As set: Gain 1, darkness 0.85", eye },
    { title: "Gamma 0.3", eye, look: { alphaGamma: 0.3 } },
    { title: "Gain 0.1 (lead and panes thin)", eye, look: { alphaGain: 0.1 } },
    { title: "As set, darkness 0 (same blocking)", eye, ambient: 1 },
    { title: "Eye 5 ft (token on the floor)", eye: { ...eye, z: 5 * ft } },
    { title: "Invert (bars are glass), raised token", eye, look: { alphaInvert: true } },
    { title: "Invert, eye 5 ft: the hole is above the eyes", eye: { ...eye, z: 5 * ft }, look: { alphaInvert: true } }
  ];
  const COLS = 3, ROWS = Math.ceil(list.length / COLS);
  const run = (rig, items, grey) => {
    const layout = { rect: [0, 0, W, H], tw: P, th: PH, texel: S };
    const rt = PIXI.RenderTexture.create({ width: P, height: PH });
    painter.paint(rt, layout, rig, items.filter(i => G.relevant(i.mural, rig)).map(i => ({ ...i, footprint: G.footprint(i.mural, rig) })), { lightSamples: grey ? 1 : 8, grey, maxSteps: G.MAX_SAMPLES });
    const px = renderer.extract.pixels(rt); rt.destroy(true); return px;
  };
  const sheet = document.createElement("canvas"); sheet.width = P * COLS; sheet.height = (PH + 26) * ROWS;
  const sg = sheet.getContext("2d"); sg.fillStyle = "#1b1b1b"; sg.fillRect(0, 0, sheet.width, sheet.height);
  const out = [];
  for (const [k, cs] of list.entries()) {
    const win = G.muralFrom({ ax: 550, ay: 500, bx: 950, by: 500, bottom: 1 * ft, top: 11 * ft, ...(cs.look ?? {}) });
    const walls = plain.map(m => ({ mural: G.muralFrom(m), texture: solidT }));
    const lightRig = { ...G.pointRig({ x: lamp.x, y: lamp.y, z: lamp.z, floor: 0, radius: lamp.dim }), bulb: 15 };
    const L = run(lightRig, [{ mural: win, texture: labT }, ...walls], false);
    const eyeRig = G.pointRig({ x: cs.eye.x, y: cs.eye.y, z: cs.eye.z, floor: 0, radius: 3000 });
    const E = run(eyeRig, [{ mural: win, texture: labT }, ...walls], true);
    const O = run(eyeRig, [{ mural: win, texture: labT }, ...walls], "overlay");
    const img = sg.createImageData(P, PH);
    const stats = { beyondMean: 0, n: 0 };
    for (let j = 0; j < PH; j++) for (let i = 0; i < P; i++) {
      const x = (i + 0.5) * S, y = (j + 0.5) * S, o = (j * P + i) * 4;
      const grid = (x % 100 < 3 || y % 100 < 3) ? 0.82 : 1;
      const floor = [0.54 * grid, 0.52 * grid, 0.47 * grid];
      const d = Math.hypot(x - lamp.x, y - lamp.y);
      const k0 = d >= lamp.dim ? 0 : d < lamp.bright ? 1 : 0.5 * (1 - (d - lamp.bright) / (lamp.dim - lamp.bright)) + 0.25;
      const seen = E[o] / 255;   // Foundry's vision mask: seen or not (0.20.0)
      if (y < 480 && Math.abs(x - 750) < 250) { stats.beyondMean += seen * O[o + 1] / 255; stats.n++; }
      for (let c = 0; c < 3; c++) {
        const amb = cs.ambient ?? 0.15;
        const lit = Math.min(1, floor[c] * (amb + 1.3 * k0 * L[o + c] / 255));
        // Foundry: the vision mask picks between what's lit and the dark (unexplored: black); then the overlay.
        img.data[o + c] = Math.round(255 * lit * seen * O[o + c] / 255);
      }
      img.data[o + 3] = 255;
    }
    const ox = (k % COLS) * P, oy = Math.floor(k / COLS) * (PH + 26);
    sg.putImageData(img, ox, oy + 26);
    sg.save(); sg.translate(ox, oy + 26); sg.scale(1 / S, 1 / S);
    sg.strokeStyle = "#fff"; sg.lineWidth = 6; for (const m of plain) { sg.beginPath(); sg.moveTo(m.ax, m.ay); sg.lineTo(m.bx, m.by); sg.stroke(); }
    sg.strokeStyle = "#4ad"; sg.beginPath(); sg.moveTo(550, 500); sg.lineTo(950, 500); sg.stroke();
    sg.fillStyle = "#ffd84a"; sg.beginPath(); sg.arc(lamp.x, lamp.y, 18, 0, 6.283); sg.fill();
    sg.fillStyle = "#e33"; sg.beginPath(); sg.arc(cs.eye.x, cs.eye.y, 22, 0, 6.283); sg.fill();
    sg.restore();
    sg.fillStyle = "#eee"; sg.font = "13px sans-serif"; sg.fillText(cs.title, ox + 6, oy + 17);
    out.push({ title: cs.title, beyondSeenMean: +(stats.beyondMean / stats.n).toFixed(3) });
  }
  console.log(JSON.stringify(out));
  return sheet.toDataURL("image/png");
}, cases);
await browser.close();
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, Buffer.from(dataUrl.split(",")[1], "base64"));
console.log(`glass lab eye: wrote ${path.relative(root, outFile)}`);
