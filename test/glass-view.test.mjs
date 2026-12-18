// The view through glass (0.13.0, scripts/mural-glass-view.js) in headless Chromium against real PIXI 7.4:
// an overlay on the stage after everything copies the finished picture, and shows it again over the floor beyond a pane,
// tinted, blurred by Frost, the right way up and in the right place, panned and zoomed, to the screen or to a
// render texture; nothing outside the region changes; no viewer, no drawing.
// Run: node test/glass-view.test.mjs   (PLAYWRIGHT_PATH, PIXI_PATH to override)
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? "playwright");
const pixiDir = (() => { let d = path.dirname(require.resolve("pixi.js")); while (!fs.existsSync(path.join(d, "dist/pixi.min.js")) && d !== path.dirname(d)) d = path.dirname(d); return d; })();
const pixiFile = process.env.PIXI_PATH ?? path.join(pixiDir, "dist/pixi.min.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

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

const out = await page.evaluate(async () => {
  const res = [];
  const check = (name, ok, info = "") => res.push({ name, ok: !!ok, info: String(info) });
  const hooks = {};
  window.Hooks = { on: (k, f) => (hooks[k] ??= []).push(f), callAll: (k, ...a) => (hooks[k] ?? []).forEach(f => f(...a)) };
  window.game = { user: { isGM: true } };
  const V = await import("http://t/scripts/mural-glass-view.js");
  const G = await import("http://t/scripts/mural-geometry.js");

  const W = 200, H = 160;
  const renderer = new PIXI.Renderer({ width: W, height: H, backgroundColor: 0x000000, preserveDrawingBuffer: true, antialias: false });
  const stage = new PIXI.Container(), rendered = new PIXI.Container(), environment = new PIXI.Container(), after = new PIXI.Container();
  stage.addChild(rendered); rendered.addChild(environment, after);
  // The scene (world px = screen px at scale 1): red grows left → right, green top → bottom; a sharp white bar at
  // x 100–104 (for the blur), all of it opaque.
  const sc = document.createElement("canvas"); sc.width = W; sc.height = H;
  const g = sc.getContext("2d"), img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4, bar = x >= 100 && x < 104;
    img.data.set(bar ? [255, 255, 255, 255] : [Math.round(x / W * 255), Math.round(y / H * 255), 60, 255], o);
  }
  g.putImageData(img, 0, 0);
  environment.addChild(new PIXI.Sprite(PIXI.Texture.from(sc)));
  const sceneAt = (x, y) => { const o = (y * W + x) * 4; return [img.data[o], img.data[o + 1], img.data[o + 2]]; };

  // A glass wall along y = 80 from x 20 to 180; the eye below it at (100, 150): the region is above the wall.
  let look = G.lookFrom({ tint: "#ff8000" });
  const entry = () => ({ id: "w", wall: "w", doc: { flags: {} }, mural: { ax: 20, ay: 80, bx: 180, by: 80, bottom: 0, top: 100, solid: false, look } });
  let tokens = [{ vision: { data: { x: 100, y: 150 } }, center: { x: 100, y: 150 } }];
  window.canvas = { stage, environment, dimensions: { size: 100, width: W, height: H }, get tokens() { return { controlled: tokens, placeables: [] }; } };
  V.installGlassView({ currentMurals: () => [entry()], pxPerUnit: () => 1, sightOf: () => null, eyeLevel: () => 50 });
  Hooks.callAll("canvasReady");
  const node = V._test.node;
  check("view: the overlay sits on the stage after everything (as Slow Doors' glass)", node && node.parent === stage && stage.children.at(-1) === node);

  const gl = renderer.gl;
  const readScreen = () => { const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); return (x, y) => { const o = ((H - 1 - y) * W + x) * 4; return [px[o], px[o + 1], px[o + 2]]; }; };
  const near = (a, b, t = 3) => a.every((v, i) => Math.abs(v - b[i]) <= t);
  const tintOf = c => [c[0], Math.round(c[1] * 128 / 255), 0];

  // 1. Hard glass (Frost 0), the screen: inside, the scene × the tint, the same way up; outside, untouched.
  renderer.render(stage);
  let at = readScreen();
  const inP = [[100, 40], [60, 60], [140, 20], [100, 5]], outP = [[100, 120], [5, 75], [195, 75], [100, 100]];
  check("view: inside, the scene × the tint, the right way up", inP.every(([x, y]) => near(at(x, y), tintOf(sceneAt(x, y)))), inP.map(([x, y]) => `${at(x, y)}|${tintOf(sceneAt(x, y))}`).join(" "));
  check("view: outside the region, untouched", outP.every(([x, y]) => near(at(x, y), sceneAt(x, y))), outP.map(([x, y]) => `${at(x, y)}|${sceneAt(x, y)}`).join(" "));
  check("view: one region drawn", V.stats.regions === 1 && V.stats.frames >= 1, JSON.stringify(V.stats));

  // 2. Frost: the sharp bar blurs inside the region (0.32 squares = 32 px at 1; here Frost 0.25, 8 px), not outside.
  look = G.lookFrom({ frost: 0.25 });
  renderer.render(stage);
  at = readScreen();
  const barIn = at(102, 40), sideIn = at(108, 40), barOut = at(102, 120), sideOut = at(108, 120);
  check("view: Frost blurs the bar beyond the glass", barIn[2] < 200 && sideIn[2] > 75, `${barIn} ${sideIn}`);
  check("view: and not on this side", near(barOut, [255, 255, 255]) && near(sideOut, sceneAt(108, 120)), `${barOut} ${sideOut}`);
  // Far from any edge the blur keeps the colour (a smooth gradient blurred is itself).
  check("view: a smooth part stays as it was", near(at(60, 40), sceneAt(60, 40), 8), `${at(60, 40)} ${sceneAt(60, 40)}`);

  // 3. Panned and zoomed: the region stays in world place. Scale 2 about the origin, moved by (−100, −40).
  look = G.lookFrom({ tint: "#ff8000" });
  stage.scale.set(2); stage.position.set(-100, -40);
  renderer.render(stage);
  at = readScreen();
  // World (100, 40) is on screen at (100, 40); world (100, 100) (this side) at (100, 160) is off screen; world (60, 60) at (20, 80).
  const s = (wx, wy) => [wx * 2 - 100, wy * 2 - 40];
  const [sx, sy] = s(100, 40), [tx, ty] = s(60, 60), [ux, uy] = s(100, 90);
  // The tint (#ff8000) takes all the blue (the scene has 60 everywhere but the bar).
  // The first frame after a zoom: the copy must already sit under the new view (no frame of lag). The scene's
  // own sharp bar (world x 100–104) is at screen x 100–108 now; beyond the glass it must be there too.
  const barZ = at(104, 30);
  check("view: zoomed, the copy lines up in the first frame", barZ[1] > 100 && barZ[0] > 200, `${barZ}`);
  check("view: zoomed and panned, inside tinted (no blue)", at(sx, sy)[2] < 4 && at(tx, ty)[2] < 4, `${at(sx, sy)} ${at(tx, ty)}`);
  check("view: zoomed, this side of the wall untouched (blue left in)", at(ux, uy)[2] > 50, `${at(ux, uy)}`);
  stage.scale.set(1); stage.position.set(0, 0);

  // 4. To a render texture (Foundry may render the stage through one): the same.
  const rt = PIXI.RenderTexture.create({ width: W, height: H });
  renderer.render(stage, { renderTexture: rt });
  const px = renderer.extract.pixels(rt);
  const rAt = (x, y) => { const o = (y * W + x) * 4; return [px[o], px[o + 1], px[o + 2]]; };
  check("view: to a render texture, inside tinted the right way up", inP.every(([x, y]) => near(rAt(x, y), tintOf(sceneAt(x, y)))), inP.map(([x, y]) => `${rAt(x, y)}|${tintOf(sceneAt(x, y))}`).join(" "));
  check("view: to a render texture, outside untouched", outP.every(([x, y]) => near(rAt(x, y), sceneAt(x, y))));

  // 0.15.0: soft edges (as Foundry's vision edges, ~10 px here), not a hard line.
  look = G.lookFrom({ tint: "#ff8000" });
  renderer.render(stage);
  at = readScreen();
  // 0.70.0 (the user: a light line where the view meets the next wall's dark): the soft edge all inside the region.
  check("view: soft edge: inside the wall's line, partly tinted; at and past it untouched", at(60, 74)[2] > 5 && at(60, 74)[2] < 55 && near(at(60, 82), sceneAt(60, 82)) && near(at(60, 92), sceneAt(60, 92)), `${at(60, 74)} ${at(60, 82)} ${at(60, 92)}`);
  // 0.15.19 (Slow Doors 1.47.24): the edge is cut after Frost's blur (at half resolution past 8 px) and Ripple, at
  // full resolution: the same edge as hard glass, along the whole wall (blue is 60 everywhere there, the tint takes it).
  {
    const edge = () => { const a = readScreen(); const out = []; for (const x of [40, 61, 83, 117, 139]) for (let y = 74; y <= 90; y++) out.push(a(x, y)[2]); return out; };
    const hard = edge();
    for (const [nm, lk, tol] of [["Frost 0.5 (its blur at half resolution)", { frost: 0.5 }, 2], ["Ripple 0.6 (what it bends in from outside the pane is cut again)", { ripple: 0.6, ripplePhase: 0.3 }, 10]]) {
      look = G.lookFrom({ tint: "#ff8000", ...lk });
      renderer.render(stage);
      const e = edge(), worst = Math.max(...e.map((v, i) => Math.abs(v - hard[i])));
      check(`view: ${nm}: the glass's edge as crisp as hard glass's (cut after it)`, worst <= tol, `worst ${worst}`);
    }
    look = G.lookFrom({ tint: "#ff8000" });
    renderer.render(stage);
  }
  // A new tint reuses the slot: no new sprite, no first-frame shred (the user).
  const slot0 = node.slots[0].sprite;
  look = G.lookFrom({ tint: "#ffb060" });
  renderer.render(stage);
  check("view: a new tint reuses the slot (no new sprite)", node.slots.length === 1 && node.slots[0].sprite === slot0 && node.slots[0].holder?.children[0] === slot0 && node.slots[0].holder.filters?.[0] === node.slots[0].renorm, node.slots.length);
  // Frost blurs only what's seen through the glass: a bright band on this side doesn't bleed in, and no tinted halo
  // goes out past the pane.
  const band = new PIXI.Graphics().beginFill(0xffffff).drawRect(0, 84, W, 12).endFill();
  environment.addChild(band);
  look = G.lookFrom({ tint: "#ff8000", frost: 0.5 });
  renderer.render(stage);
  at = readScreen();
  check("view: Frost: the bright floor on this side doesn't bleed in (past the soft edge)", at(60, 64)[1] < 60 && at(60, 64)[2] < 4, `${at(60, 64)}`);
  check("view: Frost: no tinted halo past the pane", near(at(60, 94), [255, 255, 255]), `${at(60, 94)}`);
  environment.removeChild(band); band.destroy();
  // Ripple: its filter compiles and draws (0.15.0: it didn't link before; no test drew it).
  look = G.lookFrom({ tint: "#ff8000", ripple: 0.5 });
  const f0 = V.stats.frames;
  renderer.render(stage);
  // 0.38.0 (the user: Ripple bent the grid and tokens seen through): the view through is never bent; Ripple is the image's.
  check("view: Ripple doesn't bend the view (tinted, no ripple filter)", V.stats.frames > f0 && !V.stats.lastError && !node.slots.some(S => S.sprite.visible && S.sprite.filters?.includes(S.ripple)) && node.slots.some(S => S.sprite.visible), V.stats.lastError);
  look = G.lookFrom({ tint: "#ff8000" });

  // 5. No viewer (a GM with nothing selected): plain, nothing drawn. Glass off: nothing either.
  tokens = [];
  renderer.render(stage);
  at = readScreen();
  check("view: no viewer, nothing drawn", near(at(100, 40), sceneAt(100, 40)) && V.stats.regions === 0);
  tokens = [{ vision: { data: { x: 100, y: 150 } }, center: { x: 100, y: 150 } }];
  look = G.lookFrom({});
  renderer.render(stage);
  at = readScreen();
  check("view: no Tint, Frost or Ripple (0.19.0), nothing drawn", near(at(100, 40), sceneAt(100, 40)) && V.stats.regions === 0);
  // Eyes over the glass (eye level 150 on a 0–100 pane): nothing.
  look = G.lookFrom({ tint: "#ff8000" });
  V.installGlassView({ currentMurals: () => [entry()], pxPerUnit: () => 1, sightOf: () => null, eyeLevel: () => 150 });
  renderer.render(stage);
  // 0.72.0: eyes over the glass see through it down onto the floor near it: one region, short of the far floor.
  check("0.72 view: eyes over the glass, a region (through it onto the floor near it)", V.stats.regions === 1, V.stats.regions);
  V.installGlassView({ currentMurals: () => [entry()], pxPerUnit: () => 1, sightOf: () => null, eyeLevel: () => 150, eyeCovers: () => false });
  // 6. (0.25.0, the user: Frost should not blur the eye shadow) With the eye shadow's mask: right of x 100 hidden. The
  // copy isn't drawn there (its own edge stays), and the blur near it averages only what's seen (no white bar in it).
  {
    const mc = document.createElement("canvas"); mc.width = W; mc.height = H;
    const mg = mc.getContext("2d"); mg.fillStyle = "#000"; mg.fillRect(0, 0, W, H); mg.fillStyle = "#fff"; mg.fillRect(0, 0, 100, H);
    const seen = PIXI.Texture.from(mc);
    look = G.lookFrom({ frost: 0.25 });
    V.installGlassView({ currentMurals: () => [entry()], pxPerUnit: () => 1, sightOf: () => null, eyeLevel: () => 50, eyeSeenMask: () => ({ texture: seen, rect: [0, 0, W, H], cut: 0.15 }) });
    renderer.render(stage);
    at = readScreen();
    check("0.25 view: where the eye shadow hides, Frost leaves the picture as it is", near(at(140, 40), sceneAt(140, 40)) && near(at(102, 40), [255, 255, 255]), `${at(140, 40)} ${at(102, 40)}`);
    check("0.25 view: next to it, the blur takes in only what's seen (no hidden bar bleeds in)", at(94, 40)[2] < 80, `${at(94, 40)}`);
    check("0.25 view: no errors", !V.stats.lastError, V.stats.lastError);
  }
  check("view: no errors", !V.stats.lastError, V.stats.lastError);
  return res;
});

await browser.close();
let fails = 0;
for (const r of out) { if (!r.ok) { fails++; console.log("FAIL", r.name, r.info); } }
console.log(`glass view: ${out.length - fails} passed${fails ? `, ${fails} FAILED` : ""}`);
process.exit(fails ? 1 : 0);
