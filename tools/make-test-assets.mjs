// Writes assets/test/*.webp: the images the tests draw (test/look.mjs), at twice the size, for the test scene
// (test/scenes/mural-test.json). Run: node tools/make-test-assets.mjs
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || path.join(execSync("npm root -g").toString().trim(), "playwright"));
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent("<!doctype html><html><body></body></html>");

const images = await page.evaluate(() => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const S = 2;
  const canvasOf = (w, h, draw) => { const c = document.createElement("canvas"); c.width = w * S; c.height = h * S; const g = c.getContext("2d"); g.scale(S, S); draw(g, w, h); return c; };
  // The same drawings, in the same order (the same random numbers), as test/look.mjs.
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
  const out = {};
  for (const [k, c] of Object.entries({ tree, "stained-glass": glass, fence, lattice, hedge })) out[k] = c.toDataURL("image/webp", 0.92);
  return out;
});
await browser.close();
const dir = path.join(root, "assets", "test");
fs.mkdirSync(dir, { recursive: true });
for (const [k, url] of Object.entries(images)) {
  const buf = Buffer.from(url.split(",")[1], "base64");
  if (buf.subarray(8, 12).toString() !== "WEBP") throw new Error(`${k}: not a webp`);
  fs.writeFileSync(path.join(dir, `${k}.webp`), buf);
  console.log(`assets/test/${k}.webp ${buf.length} bytes`);
}
