// The GPU side in headless Chromium against real PIXI 7.4 (Foundry's renderer):
// - masks drawn by MuralPainter match mural-geometry.js's transmissionAt texel
//   for texel (point and directional lights, thin and thick, glass, two murals
//   multiplying, images premultiplied or not);
// - a light shader patched by injectMural multiplies its output by the mask at
//   the right place and the right way up;
// - with Penumbra's own patches (soft shadows' mask, the animation projection,
//   gobos), in either order: compiles, and the mural stays on the light's real
//   position when an animation is projected.
// Run: node test/render.test.mjs   (PLAYWRIGHT_PATH, PIXI_PATH, PENUMBRA_PATH to override)
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? "playwright");
const pixiDir = (() => { let d = path.dirname(require.resolve("pixi.js")); while (!fs.existsSync(path.join(d, "dist/pixi.min.js")) && d !== path.dirname(d)) d = path.dirname(d); return d; })();
const pixiFile = process.env.PIXI_PATH ?? path.join(pixiDir, "dist/pixi.min.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const penumbra = process.env.PENUMBRA_PATH ?? path.resolve(root, "../penumbra");
const havePenumbra = fs.existsSync(path.join(penumbra, "scripts/soft-geometry.js"));

const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage();
page.on("console", m => { if (m.type() === "error") console.log("[page]", m.text()); });
await page.route("http://t/**", route => {
  const url = new URL(route.request().url());
  if (url.pathname === "/") return route.fulfill({ body: `<!doctype html><html><body><script src="http://t/pixi.js"></script></body></html>`, contentType: "text/html" });
  if (url.pathname === "/pixi.js") return route.fulfill({ path: pixiFile, contentType: "text/javascript" });
  if (url.pathname.startsWith("/penumbra/")) return route.fulfill({ path: path.join(penumbra, url.pathname.slice("/penumbra/".length)), contentType: "text/javascript" });
  return route.fulfill({ path: path.join(root, url.pathname), contentType: "text/javascript" });
});
await page.goto("http://t/");

const result = await page.evaluate(async havePenumbra => {
  const G = await import("http://t/scripts/mural-geometry.js");
  const R = await import("http://t/scripts/mural-render.js");
  const out = { passed: 0, fails: [], notes: [] };
  const check = (name, ok, extra = "") => { if (ok) out.passed++; else out.fails.push(`${name} ${extra}`); };
  const renderer = new PIXI.Renderer({ width: 64, height: 64, backgroundAlpha: 0 });
  out.notes.push(`webgl ${renderer.context.webGLVersion}`);

  // ---- A test image: holes, an opaque frame, a translucent red pane ----
  const W = 64, H = 32, data = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const o = (j * W + i) * 4;
    let px = [80, 50, 20, 255];
    if (((i >> 3) + (j >> 3)) % 3 === 0) px = [0, 0, 0, 0];
    if (i >= 40 && i < 56 && j >= 8 && j < 24) px = [220, 40, 40, 200];
    if (i >= 4 && i < 20 && j >= 10 && j < 22) px = [40, 90, 230, 50 + 12 * (i - 4)];   // 0.19.0: a blue pane, alpha 50–230 (through the hole ramp)
    data.set(px, o);
  }
  // Bilinear with clamp to edge, as the GPU samples (LINEAR, CLAMP). A premultiplied texture is filtered
  // premultiplied (then the shader divides by alpha); a straight one straight.
  const texelOf = src => (i, j) => { const o = (Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))) * 4; return [0, 1, 2, 3].map(c => src[o + c] / 255); };
  const samplerOf = (src, premult) => { const texel = texelOf(src); return (u, v) => {
    const x = u * W - 0.5, y = v * H - 0.5, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const acc = [0, 0, 0, 0];
    for (const [di, dj, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
      const t = texel(i + di, j + dj), k = premult ? t[3] : 1;
      for (let c = 0; c < 3; c++) acc[c] += w * t[c] * k;
      acc[3] += w * t[3];
    }
    if (premult) for (let c = 0; c < 3; c++) acc[c] = acc[3] > 1e-4 ? acc[c] / acc[3] : 0;
    return acc;
  }; };
  const sampler = premult => samplerOf(data, premult);
  const samplers = new Map();
  const npm = PIXI.Texture.fromBuffer(data, W, H, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF, alphaMode: PIXI.ALPHA_MODES.NPM });
  const cnv = document.createElement("canvas"); cnv.width = W; cnv.height = H;
  const cctx = cnv.getContext("2d"); const id = cctx.createImageData(W, H); id.data.set(data); cctx.putImageData(id, 0, 0);
  const pma = PIXI.Texture.from(cnv, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF });
  samplers.set(npm, sampler(false)); samplers.set(pma, sampler(true));
  // The image and its thickened copies stacked, as murals.js loads it (a canvas: premultiplied on upload).
  const lv = G.dilate(data, W, H);
  const acv = document.createElement("canvas"); acv.width = W; acv.height = H * lv.length;
  lv.forEach((l, k) => acv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(l.data), W, H), 0, k * H));
  const stacked = PIXI.Texture.from(acv, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF });
  stacked.penumbraLevels = lv.length;
  const levelSamplers = lv.map(l => samplerOf(l.data, true));
  samplers.set(stacked, (u, v, level = 0) => levelSamplers[level](u, v));
  // Its blurred copies (0.7.0), one atlas as murals.js builds it, and a CPU reader doing what blurCopy does.
  const pyr = G.blurPyramid(data, W, H), lay = G.pyramidLayout(pyr);
  const bcv = document.createElement("canvas"); bcv.width = lay.W; bcv.height = lay.H;
  pyr.forEach((l, k) => bcv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(l.data), l.w, l.h), lay.rects[k][0], lay.rects[k][1]));
  stacked.penumbraBlur = { texture: PIXI.Texture.from(bcv, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF }), ...lay };
  const atlas = new Uint8ClampedArray(lay.W * lay.H * 4);
  pyr.forEach((l, k) => { const [rx, ry] = lay.rects[k]; for (let j = 0; j < l.h; j++) atlas.set(l.data.subarray(j * l.w * 4, (j + 1) * l.w * 4), ((ry + j) * lay.W + rx) * 4); });
  const atlasTexel = (i, j) => { const o = (Math.min(lay.H - 1, Math.max(0, j)) * lay.W + Math.min(lay.W - 1, Math.max(0, i))) * 4; return [0, 1, 2, 3].map(c => atlas[o + c] / 255); };
  const blurOf = (u, v, k) => {
    const r = lay.rects[k];
    const x = r[0] + Math.min(r[2] - 0.5, Math.max(0.5, u * r[2])) - 0.5, y = r[1] + Math.min(r[3] - 0.5, Math.max(0.5, v * r[3])) - 0.5;
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, acc = [0, 0, 0, 0];
    for (const [di, dj, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
      const t = atlasTexel(i + di, j + dj);
      for (let c = 0; c < 3; c++) acc[c] += w * t[c] * t[3];
      acc[3] += w * t[3];
    }
    for (let c = 0; c < 3; c++) acc[c] = acc[3] > 1e-4 ? acc[c] / acc[3] : 0;
    return acc;
  };
  const blurs = new Map([[stacked, blurOf]]);

  // 0.75.0: the shader handed to the browser ahead of the first draw (warmUp), without waiting on it.
  {
    const t0 = performance.now(), w = R.warmUp(renderer), took = performance.now() - t0;
    check("0.75 warmUp: starts without error, returns at once (no compile waited on)", w.started && !w.error && (w.how === "parallel" || w.how === "no parallel compile") && took < 500, JSON.stringify({ ...w, took: Math.round(took) }));
    if (w.how === "parallel") { for (let i = 0; i < 300 && w.ms === null && !w.error; i++) await new Promise(r => requestAnimationFrame(r)); check("0.75 warmUp: the browser finishes it in the background", w.ms !== null && !w.error, JSON.stringify(w)); }
    check("0.75 warmUp: once only", R.warmUp(renderer) === w);
  }
  const painter = new R.MuralPainter(renderer);
  const read = rt => renderer.extract.pixels(rt);

  /** Paint a mask for these murals and compare with the CPU, texel by texel. */
  const compare = (name, rig, murals, texture, bound, { maxSteps = 24, lightSamples = 1, groups = [], shadow = true } = {}) => {
    const sample = samplers.get(texture), levels = texture.penumbraLevels ?? 1;
    // 0.12.0: line groups (indices into murals) add up what they stop, then multiply in as one.
    const groupOf = m => { const k = groups.findIndex(g => g.some(i => murals[i] === m)); return k < 0 ? null : `g${k}`; };
    const items = murals.filter(m => G.relevant(m, rig)).map(m => ({ mural: m, texture, footprint: G.footprint(m, rig), group: groupOf(m) }));
    const layout = G.maskLayout(items.map(i => i.footprint), bound, { minTexel: 4, maxSide: 256 });
    const rt = PIXI.RenderTexture.create({ width: layout.tw, height: layout.th, resolution: 1 });
    painter.paint(rt, layout, rig, items, { maxSteps, lightSamples });
    const px = read(rt);
    let bad = 0, flips = 0, sum = 0, n = 0, shaded = 0;
    const cpuAt = (x, y, k = 1) => {
      let want = [1, 1, 1], alpha = 1;
      const sums = new Map();
      for (const it of items) {
        if (it.footprint && !G.insideConvex(it.footprint, x, y)) continue;
        const T = G.transmissionAt(it.mural, rig, x, y, sample, { texW: W * k, texH: H * k, maxSteps, levels, lightSamples, blur: blurs.get(texture) ?? null });
        if (it.group && items.filter(o => o.group === it.group).length > 1) {
          const g = sums.get(it.group) ?? { occ: [0, 0, 0], solid: 0 };
          for (let c = 0; c < 3; c++) g.occ[c] += 1 - T[c];
          g.solid += T.solid;
          sums.set(it.group, g);
          continue;
        }
        want = want.map((v, c) => v * T[c]);
        alpha *= G.solidAlpha(T.solid);
      }
      for (const g of sums.values()) {
        want = want.map((v, c) => v * Math.max(0, 1 - g.occ[c]));
        alpha *= G.solidAlpha(Math.min(1, g.solid));
      }
      // 0.9.0: the alpha (Fill's share, 1 − solid / 2, multiplied over murals) is checked as a fourth channel.
      return [...want, alpha];
    };
    for (let j = 0; j < layout.th; j++) for (let i = 0; i < layout.tw; i++) {
      const x = layout.rect[0] + (i + 0.5) * layout.texel, y = layout.rect[1] + (j + 0.5) * layout.texel;
      const want = cpuAt(x, y);
      if (want[0] < 0.9) shaded++;
      const o = (j * layout.tw + i) * 4;
      // The mask is premultiplied (0.10.2); read back, extract divides by alpha: the light let through, as is.
      const a = px[o + 3] / 255, got = [0, 1, 2].map(c => px[o + c] / 255);
      const errOf = w => Math.max(...[0, 1, 2].map(c => Math.abs(got[c] - w[c])), Math.abs(a - w[3]));
      const err = errOf(want);
      sum += err; n++;
      if (err > 0.06) {
        // Right at an edge between two image pixels (nearest sampling), GPU and CPU can land on either side:
        // a flip if a CPU sample within a third of a mask texel matches. Anything else is a real miss.
        const d = layout.texel / 3;
        // Or where a thick mural's step count (rounded up) lands one way on the GPU and the other on the CPU.
        if ([[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d], [d, -d], [-d, d]].some(([dx, dy]) => errOf(cpuAt(x + dx, y + dy)) <= 0.06)
          || [0.97, 0.985, 1.015, 1.03].some(k => errOf(cpuAt(x, y, k)) <= 0.06)) flips++;
        else { bad++; if (!out.firstBad?.[name]) (out.firstBad ??= {})[name] = { got: got.map(v => +v.toFixed(3)), a: +a.toFixed(3), want: want.map(v => +v.toFixed(3)) }; }
      }
    }
    rt.destroy(true);
    check(`${name}: matches the CPU`, bad / n < 0.002 && flips / n < 0.05 && sum / n < 0.01, `bad ${bad}/${n} edge flips ${flips} mean ${(sum / n).toFixed(4)}`);
    if (shadow) check(`${name}: has a shadow`, shaded > 20, `shaded ${shaded}`);
  };

  const lampHigh0 = G.pointRig({ x: 250, y: 0, z: 260, floor: 0, radius: 800 });
  // 0.77.0 (sight as a painted sheet): the paint pass against the CPU's texelModel paint, on the red pane's texels
  // (found where the light pass lets by what the CPU says the pane does).
  {
    const m = G.muralFrom({ vivid: 0, ax: 100, ay: 200, bx: 400, by: 260, bottom: 20, top: 150 });
    const items = [{ mural: m, texture: npm, footprint: G.footprint(m, lampHigh0) }];
    const layout = G.maskLayout(items.map(i => i.footprint), [-600, -600, 1600, 1600], { minTexel: 4, maxSide: 256 });
    const rL = PIXI.RenderTexture.create({ width: layout.tw, height: layout.th }), rP = PIXI.RenderTexture.create({ width: layout.tw, height: layout.th });
    painter.paint(rL, layout, lampHigh0, items, { maxSteps: 24 });
    painter.paint(rP, layout, lampHigh0, items, { maxSteps: 24, sharp: true, paint: true });
    const L = read(rL), Pp = read(rP), look = m.look;
    const cpu = G.texelModel(G.gradeTexel([220 / 255, 40 / 255, 40 / 255, 200 / 255], look), look);
    let n = 0, err = 0;
    for (let i = 0; i < layout.tw * layout.th; i++) {
      const o = i * 4;
      if (![0, 1, 2].every(c => Math.abs(L[o + c] / 255 - cpu.T[c]) < 0.03)) continue;
      n++; err += Math.max(...[0, 1, 2].map(c => Math.abs(1 - Pp[o + c] / 255 - cpu.paint[c])));
    }
    check("0.77 paint pass: the red pane painted as the CPU says (colour × density)", n > 20 && err / n < 0.03 && cpu.paint[0] > 0.3, JSON.stringify({ n, err: n ? +(err / n).toFixed(4) : null, paint: cpu.paint.map(v => +v.toFixed(3)) }));
    rL.destroy(true); rP.destroy(true);
  }
  // 0.18.0: these are about where shadows fall: Vivid off (its own cases below).
  const mf = o => G.muralFrom({ vivid: 0, ...o });
  const bound = [-600, -600, 1600, 1600];
  const thin = mf({ ax: 100, ay: 200, bx: 400, by: 260, bottom: 0, top: 150 });
  const glass = mf({ ax: 100, ay: 200, bx: 400, by: 260, bottom: 20, top: 150 });
  const thick = mf({ ax: 100, ay: 200, bx: 400, by: 200, bottom: 0, top: 120, thickness: 30 });
  const second = mf({ ax: 150, ay: 420, bx: 380, by: 380, bottom: 0, top: 90 });
  const lampHigh = G.pointRig({ x: 250, y: 0, z: 260, floor: 0, radius: 800 });
  const lampLow = G.pointRig({ x: 250, y: 20, z: 90, floor: 0, radius: 700 });
  const slant = G.directionalRig({ toLight: 230, altitude: 35, floor: 0 });
  const along = G.directionalRig({ toLight: 180, altitude: 40, floor: 0 });
  compare("lamp above, thin", lampHigh, [thin], npm, bound);
  compare("lamp below the top, thin", lampLow, [thin], npm, bound);
  compare("lamp, glass", lampHigh, [glass], npm, bound);
  compare("lamp, premultiplied image", lampHigh, [glass], pma, bound);
  compare("directional, thick at a slant", slant, [thick], npm, bound);
  compare("directional, thick end on", along, [thick], npm, bound);
  compare("lamp, two murals multiply", lampHigh, [thin, second], npm, bound);
  // Every control set: the alpha grade, grading, repeat, scale (mirrored), offset.
  const styled = mf({ ax: 100, ay: 200, bx: 400, by: 260, bottom: 20, top: 150, alphaGain: 0.8, alphaLift: 0.1, brightness: 1.4, saturation: 0.6, contrast: 0.3, repeat: true, scaleX: -0.4, scaleY: 0.7, offsetX: 0.13, offsetY: -0.2 });
  compare("lamp, glass with every control set", lampHigh, [styled], npm, bound);
  compare("lamp, every control set, premultiplied", lampHigh, [styled], pma, bound);
  const once = mf({ ax: 100, ay: 200, bx: 400, by: 200, bottom: 0, top: 120, thickness: 30, scaleX: 0.5, offsetX: 0.3, saturation: 0, alphaInvert: true });
  compare("directional, thick, one copy offset", slant, [once], npm, bound);
  // The user's case: a 1 ft deep mural (20 px at 20 px a foot), 15 ft tall, a spotlight-like lamp 22 ft up off to the side.
  const deep = mf({ ax: 100, ay: 200, bx: 400, by: 200, bottom: 0, top: 300, thickness: 20 });
  // Swaying (leaned 6% of the wall at the top) and a Quality step cap, GPU against CPU.
  const leaning = mf({ ax: 100, ay: 200, bx: 400, by: 260, bottom: 0, top: 150, thickness: 12 });
  leaning.sway = 0.06;
  compare("lamp, a leaning (swaying) thick mural", lampHigh, [leaning], npm, bound);
  // Thickened copies (0.4.0): a long thick wall seen nearly end on, at Quality 1's 6 steps.
  const longWall = mf({ ax: 100, ay: 200, bx: 700, by: 200, bottom: 0, top: 120, thickness: 30 });
  const grazing = G.pointRig({ x: -200, y: 120, z: 220, floor: 0, radius: 1400 });
  compare("grazing a long thick wall, 6 steps, thickened copies", grazing, [longWall], stacked, [-600, -600, 2400, 2400], { maxSteps: 6 });
  compare("lamp, glass with every control set, thickened copies", lampHigh, [styled], stacked, bound, { maxSteps: 8 });
  // 0.18.0: Vivid (the colour at full strength), GPU against CPU, thin and thick, with grading.
  compare("lamp, glass, Vivid", lampHigh, [G.muralFrom({ ax: 100, ay: 200, bx: 400, by: 260, bottom: 0, top: 150 })], npm, bound, { shadow: false });   // red light, not a shadow
  compare("lamp, graded glass, Vivid half, thick", lampHigh, [G.muralFrom({ ax: 100, ay: 200, bx: 400, by: 200, bottom: 0, top: 120, thickness: 30, vivid: 0.5, saturation: 0.6, contrast: 0.8 })], npm, bound);
  // 0.74.0: Invert first, Gamma per channel, Gain past full towards white, Lift: GPU against CPU.
  compare("lamp, glass, Invert + Gamma 2.5 + Gain 4 + Lift 0.1", lampHigh, [G.muralFrom({ ax: 100, ay: 200, bx: 400, by: 260, bottom: 0, top: 150, colourInvert: true, colourGamma: 2.5, colourGain: 4, colourLift: 0.1 })], npm, bound, { shadow: false });
  compare("lamp, glass, Gamma 0.4 + Lift −0.2", lampHigh, [G.muralFrom({ ax: 100, ay: 200, bx: 400, by: 260, bottom: 0, top: 150, colourGamma: 0.4, colourLift: -0.2 })], npm, bound, { shadow: false });
  // 0.15.15: the eye shadow's four samples a texel. A coarse (4 px) grey mask of a thin opaque wall from a low eye:
  // one sample gives a staircase (seen or not); four give its edge in-between greys, the inside unchanged.
  {
    const solidTex = PIXI.Texture.fromBuffer(new Uint8Array(8 * 8 * 4).map((_, i) => (i % 4 === 3 ? 255 : 0)), 8, 8, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF, alphaMode: PIXI.ALPHA_MODES.NPM });
    const wall = mf({ ax: 100, ay: 200, bx: 400, by: 260, bottom: 0, top: 150 });
    const eye = lampHigh;
    const lay = G.maskLayout([null], [-400, -400, 1600, 1600], { minTexel: 4, maxSide: 4096 });
    const grab = ss => {
      const rt = PIXI.RenderTexture.create({ width: lay.tw, height: lay.th, resolution: 1 });
      painter.paint(rt, lay, eye, [{ mural: wall, texture: solidTex, footprint: null }], { maxSteps: 8, lightSamples: 1, grey: true, supersample: ss });
      const px = read(rt); rt.destroy(true);
      const g = []; for (let i = 0; i < px.length; i += 4) g.push(px[i]);
      return g;
    };
    const one = grab(false), four = grab(true);
    const mid = a => a.filter(v => v > 20 && v < 235).length;
    let same = 0, both = 0;
    for (let i = 0; i < one.length; i++) if ((one[i] < 5 || one[i] > 250) && (four[i] < 5 || four[i] > 250)) { both++; if (Math.abs(one[i] - four[i]) < 3) same++; }
    check("eye shadow, four samples a texel: its edges have in-between greys", mid(four) > 2 * mid(one) + 50, `one ${mid(one)} four ${mid(four)}`);
    check("eye shadow, four samples a texel: the inside unchanged", same / both > 0.995 && four.filter(v => v < 5).length > 1000, `${same}/${both}`);
  }
  // 0.25.0: the eye has a size (0.27.0: EYE_RADIUS, what its clearest part sees). A texture with its blurred
  // and opened copies, as murals.js builds them.
  const eyeTex = (data, w, h) => {
    const t = PIXI.Texture.fromBuffer(data, w, h, { scaleMode: PIXI.SCALE_MODES.NEAREST, mipmap: PIXI.MIPMAP_MODES.OFF, alphaMode: PIXI.ALPHA_MODES.NPM });
    const pyr = G.blurPyramid(data, w, h), pl = G.pyramidLayout(pyr);
    const c = document.createElement("canvas"); c.width = pl.W; c.height = pl.H;
    pyr.forEach((l, k) => c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(l.data), l.w, l.h), pl.rects[k][0], pl.rects[k][1]));
    t.penumbraBlur = { texture: PIXI.Texture.from(c, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF }), ...pl };
    const opy = G.openPyramid(data, w, h), ol = G.pyramidLayout(opy);
    const oc = document.createElement("canvas"); oc.width = ol.W; oc.height = ol.H;
    opy.forEach((l, k) => oc.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(l.data), l.w, l.h), ol.rects[k][0], ol.rects[k][1]));
    t.penumbraOpen = { texture: PIXI.Texture.from(oc, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF }), ...ol };
    return t;
  };
  // A thin opaque rail at eye height (rows 37–39 of 64 on a 150 px wall, the eye at 60 px): far floor behind it is
  // hidden from a point eye, seen from an eye 20 px across (wider than the rail); near the wall, seen either way.
  {
    const H = 64, data = new Uint8Array(8 * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < 8; x++) if (y >= 37 && y <= 39) data[(y * 8 + x) * 4 + 3] = 255;
    const railTex = eyeTex(data, 8, H);
    const wall = mf({ ax: 0, ay: 200, bx: 500, by: 200, bottom: 0, top: 150 });
    const eye = G.pointRig({ x: 250, y: 40, z: 60, floor: 0, radius: 20000 });
    const lay = G.maskLayout([null], [0, 0, 500, 6000], { minTexel: 10, maxSide: 4096 });
    const at = (px, x, y) => px[(Math.floor((y - lay.rect[1]) / lay.texel) * lay.tw + Math.floor((x - lay.rect[0]) / lay.texel)) * 4];
    const pass = size => { const rt = PIXI.RenderTexture.create({ width: lay.tw, height: lay.th, resolution: 1 }); painter.paint(rt, lay, eye, [{ mural: wall, texture: railTex, footprint: null }], { maxSteps: 8, lightSamples: 1, grey: true, eyeSize: size }); const px = read(rt); rt.destroy(true); return px; };
    const one = pass(0), wide = pass(20);
    check("eye size: from a point eye, the rail hides the far floor", at(one, 250, 5000) < 30, at(one, 250, 5000));
    check("eye size: from an eye wider than the rail, the far floor is seen past it", at(wide, 250, 5000) > 225, at(wide, 250, 5000));
    check("eye size: near the wall, the same either way (seen)", at(one, 250, 300) > 225 && at(wide, 250, 300) > 225, `${at(one, 250, 300)} ${at(wide, 250, 300)}`);
  }
  // 0.24.0 (the user: a "ropy edge" on bars' eye shadow): a big picture shrunk in well-filtered steps (drawScaled)
  // keeps a slanted bar's edge straight; one step of the browser's own downscale left it stepped.
  {
    const big = document.createElement("canvas"); big.width = 2048; big.height = 1024;
    const bg = big.getContext("2d"); bg.fillStyle = "#000"; bg.translate(1024, 512); bg.rotate(0.05); bg.fillRect(-1200, -40, 2400, 80);
    const edgeErr = c => {
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, ys = [];
      for (let x = 8; x < c.width - 8; x++) {
        let y = 0; while (y < c.height - 1 && d[(y * c.width + x) * 4 + 3] < 128) y++;
        const a0 = d[((y - 1) * c.width + x) * 4 + 3] / 255, a1 = d[(y * c.width + x) * 4 + 3] / 255;
        ys.push([x, y - 1 + (0.5 - a0) / Math.max(1e-3, a1 - a0)]);
      }
      const n = ys.length, mx = ys.reduce((s, p) => s + p[0], 0) / n, my = ys.reduce((s, p) => s + p[1], 0) / n;
      const k = ys.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / ys.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
      return Math.max(...ys.map(([x, y]) => Math.abs(y - (my + k * (x - mx)))));
    };
    const stepped = G.drawScaled(big, 256, 128);
    const one = document.createElement("canvas"); one.width = 256; one.height = 128; one.getContext("2d").drawImage(big, 0, 0, 256, 128);
    const es = edgeErr(stepped), eo = edgeErr(one);
    check("drawScaled: the size asked for", stepped.width === 256 && stepped.height === 128);
    check("drawScaled: a slanted edge stays within a fifth of a texel of a straight line", es < 0.2, `stepped ${es.toFixed(3)} one step ${eo.toFixed(3)}`);
  }
  // 0.25.0 (the user: a token at a fence couldn't see the token beyond it): the eye's size averages the fence. Pickets
  // 10 px wide every 20 px (64 px image on a 640 px wall); the eye 4 px in front, at a picket's middle: from a point
  // eye, the floor straight beyond is hidden; from an eye 20 px across (a whole picket and gap) it's seen. Far back
  // (eye 400 px off) the stripes stay crisp: a point behind a picket hidden, one behind a gap seen.
  {
    const W = 64, data = new Uint8Array(W * 8 * 4);
    for (let y = 0; y < 8; y++) for (let x = 0; x < W; x++) if (x % 2 === 0) data[(y * W + x) * 4 + 3] = 255;
    const fenceTex = eyeTex(data, W, 8);
    const wall = mf({ ax: 0, ay: 200, bx: 640, by: 200, bottom: 0, top: 150 });
    const lay = G.maskLayout([null], [0, 200, 640, 600], { minTexel: 4, maxSide: 4096 });
    const at = (px, x, y) => px[(Math.floor((y - lay.rect[1]) / lay.texel) * lay.tw + Math.floor((x - lay.rect[0]) / lay.texel)) * 4];
    const pass = (eye, size) => { const rt = PIXI.RenderTexture.create({ width: lay.tw, height: lay.th, resolution: 1 }); painter.paint(rt, lay, eye, [{ mural: wall, texture: fenceTex, footprint: null }], { maxSteps: 8, lightSamples: 1, grey: true, eyeSize: size }); const px = read(rt); rt.destroy(true); return px; };
    const close = G.pointRig({ x: 325, y: 196, z: 60, floor: 0, radius: 20000 });
    const one = pass(close, 0), wide = pass(close, 20);
    check("eye size: pressed to a fence, a point eye at a picket sees nothing straight beyond", at(one, 325, 600) < 30, at(one, 325, 600));
    check("eye size: an eye a picket and gap wide sees through the fence", at(wide, 325, 600) > 225, at(wide, 325, 600));
    const back = pass(G.pointRig({ x: 325, y: -200, z: 60, floor: 0, radius: 20000 }), 20);
    check("eye size: from 400 px back the fence's stripes stay crisp (behind a picket hidden, behind a gap seen)", at(back, 325, 204) < 30 && at(back, 335, 204) > 225, `${at(back, 325, 204)} ${at(back, 335, 204)}`);
  }
  // 0.32.0 (the user: dark lines along the edges of shadows, and at Gain 0): black bars (alpha 1) and clear holes
  // under a big bulb. At Gain 0 nothing stops light, so the floor is lit all over: no dark rims where the blurred
  // reading is part-alpha in the bars' black. And the eye shadow's overlay through them leaves what's seen undimmed.
  {
    const W = 64, H = 32, data = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x % 8 < 4) data[(y * W + x) * 4 + 3] = 255;
    // As murals.js builds it: the image and its pane map (one more row), its blurred and opened copies.
    const bars = (() => {
      const e = eyeTex(data, W, H), pcv = document.createElement("canvas"); pcv.width = W; pcv.height = 2 * H;
      pcv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(data), W, H), 0, 0);
      pcv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(G.paneRow(data, W, H)), W, H), 0, H);
      const t = PIXI.Texture.from(pcv, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF });
      t.penumbraLevels = 1; t.penumbraRows = 2; t.penumbraBlur = e.penumbraBlur; t.penumbraOpen = e.penumbraOpen;
      return t;
    })();
    const lay = G.maskLayout([null], [0, 200, 640, 400], { minTexel: 4, maxSide: 4096 });
    const run = (look, rig, opts) => { const rt = PIXI.RenderTexture.create({ width: lay.tw, height: lay.th, resolution: 1 }); painter.paint(rt, lay, rig, [{ mural: mf({ ax: 0, ay: 200, bx: 640, by: 200, bottom: 0, top: 100, ...look }), texture: bars, footprint: null }], { maxSteps: 8, lightSamples: 8, ...opts }); const px = read(rt); rt.destroy(true); return px; };
    const lamp = { ...G.pointRig({ x: 320, y: 0, z: 150, floor: 0, radius: 20000 }), bulb: 40 };
    const row = (px, y) => { const out = []; for (let x = 100; x < 540; x += 4) out.push(px[(Math.floor((y - lay.rect[1]) / lay.texel) * lay.tw + Math.floor((x - lay.rect[0]) / lay.texel)) * 4]); return out; };
    const g0 = row(run({ alphaGain: 0 }, lamp, {}), 400);
    check("0.32 light: at Gain 0, bars and holes under a bulb, no dark rims (lit all along)", Math.min(...g0) > 240, Math.min(...g0));
    // 0.64.0 (the user: Alpha Lift 1 should make the whole mural solid, letting no light by).
    const l1 = row(run({ alphaLift: 1 }, lamp, {}), 400), l1p = row(run({ alphaLift: 1 }, { ...lamp, bulb: 0 }, { lightSamples: 1 }), 400);
    check("0.64 light: at Alpha Lift 1, nothing passes (bulb and point)", Math.max(...l1) < 12 && Math.max(...l1p) < 12, `${Math.max(...l1)} ${Math.max(...l1p)}`);
    const g1 = row(run({}, lamp, {}), 400), lo = Math.min(...g1), hi = Math.max(...g1);
    check("0.32 light: at Gain 1, still stripes (the bars' shadows)", hi - lo > 60, `${lo} ${hi}`);
    const eye = G.pointRig({ x: 320, y: 190, z: 60, floor: 0, radius: 20000 });
    const ov = row(run({}, eye, { grey: "overlay", eyeSize: 40, lightSamples: 1 }), 500);
    check("0.32 eye: the overlay through black bars doesn't darken what's seen (no dark rims)", Math.min(...ov) > 240, Math.min(...ov));
  }
  // 0.36.0 (the user: patterns must respect Invert and the rest as an image does): a pattern's picture (bars) drawn
  // as murals.js draws it, then cast: bars block, gaps pass; with Invert the other way round; at Gain 0, nothing.
  {
    const PT = await import("http://t/scripts/pattern.js");
    // 0.37.0: one tile (a 1 ft bar in a 2 ft period), repeated over an 8 ft wall as murals.js places it.
    const spec = { pattern: "bars", size: 1, gap: 1, seed: 1 }, z = PT.patternSize(spec), data = PT.makePattern(spec, z.W, z.H, z.ppu);
    const tex = eyeTex(data, z.W, z.H);
    const lay = G.maskLayout([null], [0, 200, 640, 400], { minTexel: 4, maxSide: 4096 });
    const lamp = G.pointRig({ x: 320, y: 0, z: 300, floor: 0, radius: 20000 });
    const cast = look => { const rt = PIXI.RenderTexture.create({ width: lay.tw, height: lay.th, resolution: 1 }); const m = mf({ ax: 0, ay: 200, bx: 640, by: 200, bottom: 0, top: 100, source: "pattern", pattern: "bars", patternSize: 1, patternGap: 1, ...look }); m.look = G.placeLook(m.look, 6.4, 1, { w: 8, h: 1.25 }); painter.paint(rt, lay, lamp, [{ mural: m, texture: tex, footprint: null }], { maxSteps: 8, lightSamples: 1 }); const px = read(rt); rt.destroy(true); return px; };
    const at = (px, x, y) => px[(Math.floor((y - lay.rect[1]) / lay.texel) * lay.tw + Math.floor((x - lay.rect[0]) / lay.texel)) * 4];
    // 8 ft over 640 px: 80 px a ft; tiles centred on the wall, so a 1 ft bar at its middle (x 280–360) and every 2 ft,
    // gaps between (x 200–280). Floor 50 px past the wall: the shadow there is about 1.2 × as wide, still centred.
    const plain = cast({}), inv = cast({ alphaInvert: true }), none = cast({ alphaGain: 0 });
    check("0.36 pattern: a bar blocks, the gap beside it passes", at(plain, 320, 250) < 30 && at(plain, 232, 250) > 225, `${at(plain, 320, 250)} ${at(plain, 232, 250)}`);
    check("0.36 pattern: Invert swaps them", at(inv, 320, 250) > 225 && at(inv, 232, 250) < 30, `${at(inv, 320, 250)} ${at(inv, 232, 250)}`);
    // 0.37.0 (the user: Angle out, Rotation instead): turned 90° the bars lie along the wall: the floor row even, no
    // stripes; upright, the stripes run right to both ends (an endless pattern, not a picture cropped).
    const rowOf = px => { const o = []; for (let x = 8; x < 632; x += 4) o.push(at(px, x, 250)); return o; };
    const turned = rowOf(cast({ rotation: 90 })), up = rowOf(plain);
    check("0.37 pattern: Rotation 90 lays the bars along the wall (the floor row even)", Math.max(...turned) - Math.min(...turned) < 40, `${Math.min(...turned)} ${Math.max(...turned)}`);
    const dark = up.map(v => v < 60), firstD = dark.indexOf(true), lastD = dark.lastIndexOf(true);
    check("0.37 pattern: upright, stripes to both ends", firstD >= 0 && firstD < 20 && lastD > up.length - 20, `${firstD} ${lastD} of ${up.length}`);
    // 0.38.0 (the user: Swirl bent the light's shadow but not sight's): the eye shadow bends with Swirl too.
    {
      const eyeRig = G.pointRig({ x: 320, y: 120, z: 50, floor: 0, radius: 20000 });
      const sight = extra => { const m = mf({ ax: 0, ay: 200, bx: 640, by: 200, bottom: 0, top: 100, source: "pattern", pattern: "bars", patternSize: 1, patternGap: 1, ...extra }); m.look = G.animatedLook(G.placeLook(m.look, 6.4, 1, { w: 8, h: 1.25 }), 0, { lenPx: 640, heightPx: 100, grid: 80 }, { still: true }); const rt = PIXI.RenderTexture.create({ width: lay.tw, height: lay.th, resolution: 1 }); painter.paint(rt, lay, eyeRig, [{ mural: m, texture: tex, footprint: null }], { maxSteps: 8, lightSamples: 1, grey: true }); const px = read(rt); rt.destroy(true); return px; };
      const a0 = sight({}), a1 = sight({ swirl: 180, swirlRadius: 2 });
      let diff = 0; for (let i = 0; i < a0.length; i += 4) diff = Math.max(diff, Math.abs(a0[i] - a1[i]));
      check("0.38 sight: Swirl bends the eye shadow", diff > 100, diff);
    }
    check("0.36 pattern: Gain 0, nothing stopped", at(none, 320, 250) > 240 && at(none, 232, 250) > 240, `${at(none, 320, 250)} ${at(none, 232, 250)}`);
  }
  // 0.34.0 (the user: black lines where a door meets the walls beside it): a clear image stretched over the whole
  // wall with solid Fill (a door's default) under a bulb: nothing stops the light, so no dark line at its ends.
  {
    const W = 32, H = 16, data = new Uint8Array(W * H * 4);
    const clear = eyeTex(data, W, H);
    const lay = G.maskLayout([null], [-700, 200, 2040, 400], { minTexel: 4, maxSide: 4096 });
    const lamp = { ...G.pointRig({ x: 320, y: 0, z: 150, floor: 0, radius: 20000 }), bulb: 40 };
    const rt = PIXI.RenderTexture.create({ width: lay.tw, height: lay.th, resolution: 1 });
    painter.paint(rt, lay, lamp, [{ mural: mf({ ax: 0, ay: 200, bx: 640, by: 200, bottom: 0, top: 100, fillColor: "#000000", fillOpacity: 1 }), texture: clear, footprint: null }], { maxSteps: 8, lightSamples: 8 });
    const px = read(rt); rt.destroy(true);
    let lo = 255, at = 0, alo = 255, aat = 0;
    for (let x = -650; x < 1290; x += 4) {
      const i = (Math.floor((400 - lay.rect[1]) / lay.texel) * lay.tw + Math.floor((x - lay.rect[0]) / lay.texel)) * 4;
      if (px[i] < lo) { lo = px[i]; at = x; }
      if (px[i + 3] < alo) { alo = px[i + 3]; aat = x; }
    }
    // Light (rgb) and the share stopped by Fill (alpha: 1 − ½ × solid, read as a wall's darkness).
    check("0.34 light: a clear image over the wall with solid Fill: no dark line at its ends", lo > 240 && alo > 245, `rgb ${lo} at x ${at}, alpha ${alo} at x ${aat}`);
  }
  // 0.33.0 (the user: still black outlines, over darkness too: the eye shadow's overlay): a grille as art has it (bars
  // with a soft, part-alpha edge texel, three rows, rails), as murals.js builds it (pane row, blurred and opened
  // copies). Over the whole floor behind it, from eyes near and far: where the eye shadow says seen, the overlay
  // leaves the picture as it is (no dark lines). The wall's own line (its first texels) aside.
  {
    const W = 96, H = 48, data = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const xm = x % 8, rail = y % 16;
      let a = xm < 3 ? 255 : xm === 3 || xm === 7 ? 128 : 0;
      if (rail === 7 || rail === 8) a = 255; else if (rail === 6 || rail === 9) a = Math.max(a, 128);
      data[(y * W + x) * 4 + 3] = a;
    }
    const e = eyeTex(data, W, H), pcv = document.createElement("canvas"); pcv.width = W; pcv.height = 2 * H;
    pcv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(data), W, H), 0, 0);
    pcv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(G.paneRow(data, W, H)), W, H), 0, H);
    const tex = PIXI.Texture.from(pcv, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF });
    tex.penumbraLevels = 1; tex.penumbraRows = 2; tex.penumbraBlur = e.penumbraBlur; tex.penumbraOpen = e.penumbraOpen;
    const lay = G.maskLayout([null], [0, 200, 640, 1200], { minTexel: 2, maxSide: 4096 });
    for (const [name, ey, gain] of [["near", 160, 1], ["far", -100, 1], ["near, Gain 0", 160, 0]]) {
      const eye = G.pointRig({ x: 300, y: ey, z: 100, floor: 0, radius: 20000 });
      const wall = mf({ ax: 0, ay: 200, bx: 640, by: 200, bottom: 0, top: 150, alphaGain: gain });
      const pass = grey => { const rt = PIXI.RenderTexture.create({ width: lay.tw, height: lay.th, resolution: 1 }); painter.paint(rt, lay, eye, [{ mural: wall, texture: tex, footprint: null }], { maxSteps: 8, lightSamples: 1, grey, eyeSize: ey > 0 ? 40 * (1 - 40 / 300) : 0 }); const px = read(rt); rt.destroy(true); return px; };
      const sight = pass(true), over = pass("overlay");
      let bad = 0, seen = 0, worst = 255;
      const where = [];
      for (let i = 0; i < sight.length; i += 4) if (sight[i] > 0.15 * 255 && Math.floor(i / 4 / lay.tw) * lay.texel + lay.rect[1] > 204) { seen++; if (over[i] < 235) { bad++; worst = Math.min(worst, over[i]); if (where.length < 6) { const t = i / 4; where.push(`${lay.rect[0] + (t % lay.tw) * lay.texel},${lay.rect[1] + Math.floor(t / lay.tw) * lay.texel}:${sight[i]}/${over[i]}`); } } }

      // 0.52.0: the pane map narrowed to hole-solid rims; one stray texel in 100 000 on the Current build is allowed.
      check(`0.33 eye overlay (${name}): no dark lines where seen`, bad <= Math.ceil(seen * 2e-5) && seen > 1000, `${bad} of ${seen} seen texels dimmed (worst ${worst}) ${where.join(" ")}`);
    }
  }
  // 0.27.0 (the user: a horizontal rail at eye height still hid the far floor; bright rims): the user's grille, vertical
  // bars half the width in three rows, a rail between them right at the eye's height (150 px wall, the eye at 75 px,
  // the rail rows 30–33 of 64: 9 px). From an eye 40 px across, the far floor is seen and the overlay leaves it as it
  // is (the clearest part of the eye sees a gap, no averaged grey); from a point eye the rail hides it.
  {
    const W = 64, H = 64, data = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((y >= 30 && y <= 33) || x % 4 < 2) data[(y * W + x) * 4 + 3] = 255;
    const grille = eyeTex(data, W, H);
    const wall = mf({ ax: 0, ay: 200, bx: 640, by: 200, bottom: 0, top: 150 });
    const eye = G.pointRig({ x: 320, y: 100, z: 75.5, floor: 0, radius: 20000 });
    const lay = G.maskLayout([null], [0, 200, 640, 5000], { minTexel: 4, maxSide: 4096 });
    const at = (px, x, y) => px[(Math.floor((y - lay.rect[1]) / lay.texel) * lay.tw + Math.floor((x - lay.rect[0]) / lay.texel)) * 4];
    const pass = (size, grey) => { const rt = PIXI.RenderTexture.create({ width: lay.tw, height: lay.th, resolution: 1 }); painter.paint(rt, lay, eye, [{ mural: wall, texture: grille, footprint: null }], { maxSteps: 8, lightSamples: 1, grey, supersample: false, eyeSize: size }); const px = read(rt); rt.destroy(true); return px; };
    const one = pass(0, true), wide = pass(40, true), over = pass(40, "overlay");
    check("0.27 eye: from a point eye the rail at eye height hides the far floor", at(one, 320, 4500) < 30, at(one, 320, 4500));
    check("0.27 eye: from an eye 40 px across, the far floor is seen past the rail", at(wide, 320, 4500) > 200, at(wide, 320, 4500));
    check("0.27 eye: and the overlay doesn't grey it (no averaging, no bright rims)", at(over, 320, 4500) > 200, at(over, 320, 4500));
    check("0.27 eye: near the wall, the bars' stripes stay (one hidden, the next seen)", at(wide, 325, 206) < 60 && at(wide, 345, 206) > 200, `${at(wide, 325, 206)} ${at(wide, 345, 206)}`);
  }
  // 0.20.0: the eye shadow's two passes over one pane (a single colour at alpha 0.6, Gamma 0.5 → density 0.36):
  // Foundry's mask says seen; the overlay holds 1 − density × the pane's colour × Tint (no Vivid), as the CPU's.
  {
    const rgba = [200, 60, 30, 153];
    const paneTex = PIXI.Texture.fromBuffer(new Uint8Array(8 * 8 * 4).map((_, i) => rgba[i % 4]), 8, 8, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF, alphaMode: PIXI.ALPHA_MODES.NPM });
    const look = { alphaGamma: 0.5, tint: "#e0ffff", vivid: 1 };
    const wall = mf({ ax: 100, ay: 200, bx: 400, by: 200, bottom: 0, top: 150, ...look });
    const eye = G.pointRig({ x: 250, y: 40, z: 60, floor: 0, radius: 2000 });
    const lay = G.maskLayout([null], [0, 0, 600, 600], { minTexel: 4, maxSide: 4096 });
    const at = (px, x, y, c = 0) => px[(Math.floor((y - lay.rect[1]) / lay.texel) * lay.tw + Math.floor((x - lay.rect[0]) / lay.texel)) * 4 + c];
    const pass = grey => { const rt = PIXI.RenderTexture.create({ width: lay.tw, height: lay.th, resolution: 1 }); painter.paint(rt, lay, eye, [{ mural: wall, texture: paneTex, footprint: null }], { maxSteps: 8, lightSamples: 1, grey }); const px = read(rt); rt.destroy(true); return px; };
    const m = pass(true), o = pass("overlay");
    const L = G.lookFrom(look), T = G.texelTransmission(G.gradeTexel(rgba.map(v => v / 255), { ...L, vivid: 0 }), L);
    const d = G.alphaGrade(0.6, L).d;
    check("eye shadow (0.20.0): Gamma 0.5 takes alpha 0.6 to a density of 0.36", Math.abs(d - 0.36) < 0.005, d.toFixed(3));
    check("eye shadow (0.20.0): a pane above Limited is seen in Foundry's mask", at(m, 250, 300) > 250, at(m, 250, 300));
    const got = [0, 1, 2].map(c => at(o, 250, 300, c) / 255);
    check("eye shadow overlay (0.20.0): the pane's colour × (1 − density), Vivid off, as the CPU's", got.every((v, c) => Math.abs(v - T[c]) < 0.03), `${got.map(v => v.toFixed(3))} vs ${T.map(v => v.toFixed(3))}`);
    check("eye shadow overlay (0.20.0): 1 where nothing's in the way", [0, 1, 2].every(c => at(o, 250, 100, c) > 250 && at(o, 590, 230, c) > 250), `${[0, 1, 2].map(c => at(o, 250, 100, c))} ${[0, 1, 2].map(c => at(o, 590, 230, c))}`);
  }
  // A door piece: a thick leaf carrying the middle half of the image.
  const leaf = mf({ ax: 150, ay: 220, bx: 330, by: 300, bottom: 0, top: 140, thickness: 10, u0: 0.25, u1: 0.75 });
  compare("lamp, a door piece (its slice of the image)", lampHigh, [leaf], npm, bound);
  // A leaf risen into the lintel: casts only up to the wall's top, its image fixed to the leaf.
  const risen = mf({ ax: 120, ay: 220, bx: 380, by: 260, bottom: 50, top: 190, clipBottom: 0, clipTop: 140, thickness: 8 });
  // 0.6.0: a window in the middle (Scale about the middle), Fill around it, Opacity and Glass on their own.
  const window_ = mf({ ax: 120, ay: 220, bx: 380, by: 260, bottom: 0, top: 140, thickness: 8, scaleX: 0.55, scaleY: 0.5, offsetX: 0.08, opacity: 0.45, fillColor: "#3080ff", fillOpacity: 0.35 });
  compare("lamp, a window with Fill, Opacity and Glass apart", lampHigh, [window_], npm, bound);
  // 0.7.0: a bulb, as Penumbra's Soft Shadows has it: averaged over its points, the image blurred between them.
  const soft = { ...lampHigh, bulb: 45 };
  compare("lamp with a 45 px bulb, thin, 16 points", soft, [thin], stacked, bound, { lightSamples: 16 });
  compare("lamp with a bulb, stained glass, 8 points", { ...lampLow, bulb: 30 }, [glass], stacked, bound, { lightSamples: 8 });
  compare("lamp with a bulb, thick, 12 points (steps per point fewer)", soft, [thick], stacked, bound, { lightSamples: 12, maxSteps: 16 });
  compare("directional with an angular bulb (4°), 16 points", { ...slant, bulb: Math.tan(4 * Math.PI / 180) }, [thin, second], stacked, bound, { lightSamples: 16 });
  compare("lamp with a bulb, a window with Fill", soft, [window_], stacked, bound, { lightSamples: 16 });
  // 0.13.3: soft edges (free ends, top and bottom fading out past themselves; fading in behind the wall).
  const softOn = { soft: 12, softA: true, softB: true, softZ: true };
  compare("lamp, soft edges, thin", lampHigh, [mf({ ax: 100, ay: 200, bx: 400, by: 260, bottom: 0, top: 150, ...softOn })], npm, bound);
  compare("lamp below the top, soft edges, one end shared", lampLow, [mf({ ax: 100, ay: 200, bx: 400, by: 260, bottom: 20, top: 150, ...softOn, softB: false })], npm, bound);
  compare("directional, soft edges, thick", slant, [mf({ ax: 100, ay: 200, bx: 400, by: 200, bottom: 0, top: 120, thickness: 30, ...softOn })], npm, bound);
  compare("lamp with a bulb, soft edges (the wider wins)", soft, [mf({ ax: 100, ay: 200, bx: 400, by: 260, bottom: 0, top: 150, ...softOn })], stacked, bound, { lightSamples: 16 });
  // 0.8.0: shadow tint (an opaque image's shade takes some of its colour) and a card turned to face the lamp.
  // 0.10.0: rotation on a wall that isn't square, with graded colour and part-opaque glass.
  const turned = mf({ ...G.placeLook(G.lookFrom({ blend: 3, scaleX: 0.5, scaleY: 0.8, rotation: 30, opacity: 0.8, saturation: 1.6, contrast: 0.5, fillColor: "#40a0ff", fillOpacity: 0.4 }), 300 / 150, 2), ax: 100, ay: 200, bx: 400, by: 200, bottom: 0, top: 150 });
  compare("lamp, rotated 30° with grading and a tinted Fill", lampHigh, [turned], stacked, bound);
  compare("lamp with a bulb, a card turned to face it", { ...lampLow, bulb: 25 }, [G.faceLight(mf({ ax: 250, ay: 150, bx: 250, by: 350, bottom: 0, top: 80 }), lampLow)], stacked, bound, { lightSamples: 8 });
  compare("lamp, a risen leaf clipped at the lintel", lampHigh, [risen], npm, bound);
  // 0.12.0: a doorway and the solid wall above it (Wall Top 20, Door Top 10), one line group: no strip at the seam.
  const doorway = mf({ ax: 100, ay: 200, bx: 400, by: 200, bottom: 0, top: 100, fillOpacity: 1 });
  const above = mf({ ax: 100, ay: 200, bx: 400, by: 200, bottom: 100, top: 200, fillOpacity: 1, solid: true });
  compare("lamp with a bulb, a doorway and the wall above, added up", soft, [doorway, above, second], stacked, bound, { lightSamples: 16, groups: [[0, 1]] });
  const leafA = mf({ ax: 100, ay: 200, bx: 250, by: 200, bottom: 0, top: 120, u0: 0, u1: 0.5, thickness: 6 });
  const leafB = mf({ ax: 250, ay: 200, bx: 400, by: 200, bottom: 0, top: 120, u0: 0.5, u1: 1, thickness: 6 });
  compare("directional with a bulb, a closed double door, added up", { ...slant, bulb: Math.tan(3 * Math.PI / 180) }, [leafA, leafB], stacked, bound, { lightSamples: 12, groups: [[0, 1]] });
  // 0.12.0: Frost: a frosted stained-glass window in a tinted Fill, hard light and with a bulb; thick at a slant.
  const frosted = mf({ ax: 120, ay: 220, bx: 380, by: 260, bottom: 0, top: 140, scaleX: 0.6, scaleY: 0.6, fillColor: "#4060c0", fillOpacity: 0.6, frost: 0.6 });
  compare("lamp, a frosted window (hard light)", lampHigh, [frosted], stacked, bound);
  compare("lamp with a bulb, a frosted window", soft, [frosted], stacked, bound, { lightSamples: 12 });
  compare("directional, thick and frosted", slant, [mf({ ax: 100, ay: 200, bx: 400, by: 200, bottom: 0, top: 120, thickness: 20, frost: 0.4 })], stacked, bound, { maxSteps: 12 });
  // 0.13.0: Glass: tint over a window in Fill, Ripple (a fixed phase), thick tinted glass at a slant.
  const tinted = mf({ ax: 120, ay: 220, bx: 380, by: 260, bottom: 0, top: 140, scaleX: 0.6, scaleY: 0.6, fillColor: "#ffffff", fillOpacity: 0.3, tint: "#60a0ff", tintStrength: 0.7 });
  compare("lamp, a tinted glass window in Fill", lampHigh, [tinted], stacked, bound);
  // 0.22.0: the motions on the panel kit's fx.js: the look at a moment (animatedLook), its warp at the one image read.
  const moved = (o, t) => { const m = mf(o); m.look = G.animatedLook(m.look, t, { lenPx: m.len, heightPx: m.top - m.bottom, grid: 100 }); return m; };
  const rippled = moved({ ax: 100, ay: 220, bx: 400, by: 220, bottom: 0, top: 140, ripple: 1, tint: "#ffe0a0" }, 3.1);
  // 0.24.0: the pane map (0.46.0: Glass dropped, its three comparisons with it), the image texture with its pane row as murals.js
  // builds it (the CPU reads the same map, bilinear as the GPU).
  {
    const paneData = G.paneRow(data, W, H);
    const pcv = document.createElement("canvas"); pcv.width = W; pcv.height = H * (lv.length + 1);
    lv.forEach((l, k) => pcv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(l.data), W, H), 0, k * H));
    pcv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(paneData), W, H), 0, lv.length * H);
    const stackedP = PIXI.Texture.from(pcv, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF });
    stackedP.penumbraLevels = lv.length; stackedP.penumbraRows = lv.length + 1; stackedP.penumbraBlur = stacked.penumbraBlur;
    const paneAt = samplerOf(paneData, false);
    samplers.set(stackedP, (u, v, level = 0) => [...levelSamplers[level](u, v), paneAt(u, v)[0]]);
    blurs.set(stackedP, blurOf);
    const P = G.paneMap(data, W, H);
    check("pane map: the test image has both panes and rims", P.some(v => v > 0.99) && P.some(v => v < 0.01), [Math.min(...P), Math.max(...P)]);
    const win = { ax: 120, ay: 220, bx: 380, by: 220, bottom: 0, top: 140 };
    compare("lamp, Glass None with the pane map", lampHigh, [mf({ ...win, tint: "#ffd080" })], stackedP, bound);
  }
  check("fx: the rippled test mural has its warp (standing, Ripple tint 1: kit 1.10.0)", !!rippled.look.fx && rippled.look.fx.B[3] === 1);
  compare("lamp with a bulb, rippled glass (an old mural's waves)", soft, [rippled], stacked, bound, { lightSamples: 8 });
  const travelling = moved({ ax: 100, ay: 220, bx: 400, by: 250, bottom: 0, top: 140, ripple: 0.8, rippleSize: 0.7, rippleSpeed: 0.3, rippleAngle: 30, blend: 5, tint: "#a0e0ff" }, 2.2);
  compare("lamp, a travelling Ripple", lampHigh, [travelling], stacked, bound);
  const swirled = moved({ ax: 100, ay: 200, bx: 400, by: 260, bottom: 0, top: 150, swirl: 200, swirlRadius: 0.9, swirlSpeed: 40, spin: 20, pulse: 0.1, blend: 5 }, 1.3);
  compare("lamp, Swirl with Spin and Pulse", lampHigh, [swirled], npm, bound);
  const mirrored = moved({ ax: 100, ay: 200, bx: 400, by: 230, bottom: 0, top: 120, tile: "mirror", scaleX: 0.35, scaleY: -0.6, offsetX: 0.1, drift: 0.7, driftAngle: 20, swirl: 60, blend: 5 }, 4.4);
  compare("directional, Mirror tile drifting, with Swirl", slant, [mirrored], npm, bound);
  compare("directional, thick, Mirror and a Ripple", slant, [moved({ ax: 100, ay: 200, bx: 400, by: 200, bottom: 0, top: 120, thickness: 20, tile: "mirror", scaleX: 0.4, ripple: 0.6, rippleSize: 0.5, blend: 5 }, 0.8)], stacked, bound, { maxSteps: 12 });
  compare("directional, thick tinted glass at a slant", slant, [mf({ ax: 100, ay: 200, bx: 400, by: 230, bottom: 0, top: 120, thickness: 24, tint: "#40ff40" })], stacked, bound, { maxSteps: 12 });
  compare("lamp 22 ft up, 1 ft deep (stepped by texels)", G.pointRig({ x: -150, y: -350, z: 440, floor: 0, radius: 1400 }), [deep], npm, [-600, -600, 2400, 2400]);

  // ---- The light-shader patch ----
  const vert3 = `#version 300 es
precision highp float;
in vec2 aVertexPosition; in vec2 aUv;
uniform mat3 projectionMatrix;
out vec2 vUvs;
void main() { vUvs = aUv; gl_Position = vec4((projectionMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0); }`;
  const frag3 = `#version 300 es
precision mediump float;
in vec2 vUvs;
uniform float brightness;
out vec4 fragColor;
void main() {
  fragColor = vec4(vec3(brightness), 1.0);
}`;
  const vert1 = vert3.replace("#version 300 es\n", "").replace("in vec2 aVertexPosition; in vec2 aUv;", "attribute vec2 aVertexPosition; attribute vec2 aUv;").replace("out vec2 vUvs;", "varying vec2 vUvs;");
  const frag1 = `precision mediump float;
varying vec2 vUvs;
uniform float brightness;
void main() {
  gl_FragColor = vec4(vec3(brightness), 1.0);
}`;
  const S = 64;
  const quad = () => new PIXI.Geometry()
    .addAttribute("aVertexPosition", new Float32Array([0, 0, S, 0, S, S, 0, S]), 2)
    .addAttribute("aUv", new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)
    .addIndex(new Uint16Array([0, 1, 2, 0, 2, 3]));
  // A 32 × 32 mask, black in its top-left quarter, red in its top-right (which way up it's read).
  const mdata = new Uint8Array(32 * 32 * 4);
  for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) mdata.set(j < 16 ? (i < 16 ? [0, 0, 0, 255] : [255, 0, 0, 255]) : [255, 255, 255, 255], (j * 32 + i) * 4);
  const mask = PIXI.Texture.fromBuffer(mdata, 32, 32, { scaleMode: PIXI.SCALE_MODES.NEAREST });
  const renderLight = (vert, frag, extra = {}) => {
    const shader = PIXI.Shader.from(vert, frag, { brightness: 1, ...R.MURAL_UNIFORMS(), penumbraMuralMask: mask, penumbraMuralRect: new Float32Array([0.25, 0.25, 0.5, 0.5]), penumbraMuralOn: 1, ...extra });
    const mesh = new PIXI.Mesh(quad(), shader);
    const rt = PIXI.RenderTexture.create({ width: S, height: S });
    renderer.render(mesh, { renderTexture: rt, clear: true });
    const px = read(rt);
    rt.destroy(true); mesh.destroy();
    // As premultiplied values (extract un-premultiplies; the patch scales alpha with the colour).
    const at = (x, y) => { const o = (y * S + x) * 4; return [0, 1, 2].map(c => Math.round(px[o + c] * px[o + 3] / 255)); };
    return at;
  };
  const expectMask = (name, at) => {
    const ok = at(20, 20).every(v => v < 5) && at(40, 20)[0] > 250 && at(40, 20)[1] < 5 && at(20, 40).every(v => v > 250) && at(4, 4).every(v => v > 250) && at(60, 60).every(v => v > 250);
    check(`${name}: mask read at the right place, right way up`, ok, JSON.stringify([at(20, 20), at(40, 20), at(20, 40), at(4, 4)]));
  };
  for (const [nm, v, f] of [["GLSL 3", vert3, frag3], ["GLSL 1", vert1, frag1]]) {
    const inj = R.injectMural(f);
    check(`${nm}: injected`, !!inj);
    expectMask(nm, renderLight(v, inj));
    const off = renderLight(v, inj, { penumbraMuralOn: 0 });
    check(`${nm}: off = untouched`, off(20, 20).every(c => c > 250));
    const half = renderLight(v, inj, { penumbraMuralDarkness: 0.25 });
    check(`${nm}: darkness 0.25 lets 75% through`, Math.abs(half(20, 20)[0] - 191) <= 3, half(20, 20));
    check(`${nm}: injected once only`, R.injectMural(inj) === null);
    // 0.9.0: a shadow from Fill (mask alpha 1 − solid / 2) is fully dark whatever the shadow darkness, as a wall.
    const sdata = new Uint8Array(32 * 32 * 4);
    for (let k = 0; k < 32 * 32; k++) sdata.set(k % 32 < 16 ? [0, 0, 0, 128] : [0, 0, 0, 255], k * 4);
    const solidMask = PIXI.Texture.fromBuffer(sdata, 32, 32, { scaleMode: PIXI.SCALE_MODES.NEAREST });
    const sol = renderLight(v, inj, { penumbraMuralDarkness: 0.25, penumbraMuralMask: solidMask });
    check(`${nm}: Fill's shadow fully dark at darkness 0.25; the image's at 75%`, sol(20, 40).every(c => c < 6) && Math.abs(sol(40, 40)[0] - 191) <= 3, JSON.stringify([sol(20, 40), sol(40, 40)]));
    // The illumination layer: scaled towards the darkness floor, not towards black.
    const fl = renderLight(v, inj, { penumbraMuralFloorOn: 1, penumbraMuralFloor: new Float32Array([0.3, 0.3, 0.3]) });
    const near = (a, b) => a.every((x, i) => Math.abs(x - b[i]) <= 3);
    check(`${nm}: illumination: shadow at the darkness floor`, near(fl(20, 20), [77, 77, 77]), fl(20, 20));
    check(`${nm}: illumination: red glass towards the floor`, near(fl(40, 20), [255, 77, 77]), fl(40, 20));
    check(`${nm}: illumination: lit untouched`, near(fl(20, 40), [255, 255, 255]) && near(fl(4, 4), [255, 255, 255]));
    // 0.18.0: glass glow. A mask of grey (0.2) and dim red (0.3, 0.1, 0.1): gain 3 raises only the coloured part,
    // × (1 + 2 × (1 − 0.1 / 0.3)); the grey shadow stays. Background's level 0: the mask not used there.
    const gdata = new Uint8Array(32 * 32 * 4);
    for (let k = 0; k < 32 * 32; k++) gdata.set(k % 32 < 16 ? [51, 51, 51, 255] : [77, 26, 26, 255], k * 4);
    const gmask = PIXI.Texture.fromBuffer(gdata, 32, 32, { scaleMode: PIXI.SCALE_MODES.NEAREST });
    const gl3 = renderLight(v, inj, { penumbraMuralMask: gmask, penumbraMuralGain: 3 });
    const kr = 1 + 2 * (1 - 26 / 77);
    check(`${nm}: glow: grey shadow kept, red glass raised`, near(gl3(20, 40), [51, 51, 51]) && near(gl3(40, 40), [Math.round(77 * kr), Math.round(26 * kr), Math.round(26 * kr)]), JSON.stringify([gl3(20, 40), gl3(40, 40)]));
    const gl1 = renderLight(v, inj, { penumbraMuralMask: gmask });
    check(`${nm}: glow: gain 1 (the default) as before`, near(gl1(40, 40), [77, 26, 26]), gl1(40, 40));
    const gl9 = renderLight(v, inj, { penumbraMuralMask: gmask, penumbraMuralGain: 4, penumbraMuralFloorOn: 1, penumbraMuralFloor: new Float32Array([0.1, 0.1, 0.1]) });
    const ki = 1 + 3 * (1 - 26 / 77), fi = c => Math.round(255 * Math.min(1, 0.1 + 0.9 * Math.min(1, c / 255 * ki)));
    check(`${nm}: glow on illumination: the floor + the part above it × the raised glass`, near(gl9(40, 40), [fi(77), fi(26), fi(26)]), JSON.stringify([gl9(40, 40), [fi(77), fi(26), fi(26)]]));
    const lv0 = renderLight(v, inj, { penumbraMuralMask: gmask, penumbraMuralLevel: 0 });
    check(`${nm}: background level 0 (Brightness 0): the mask not used`, near(lv0(20, 40), [255, 255, 255]) && near(lv0(40, 40), [255, 255, 255]), JSON.stringify([lv0(20, 40), lv0(40, 40)]));
  }

  if (havePenumbra) {
    const sg = await import("http://t/penumbra/scripts/soft-geometry.js");
    const pj = await import("http://t/penumbra/scripts/projection.js");
    const variants = {
      "mural then Penumbra mask": sg.injectMask(R.injectMural(frag3)),
      "Penumbra mask then mural": R.injectMural(sg.injectMask(frag3)),
      "mural then projection + gobo + mask": sg.injectMask(pj.projectSource(R.injectMural(frag3))),
      "projection + gobo, then mural, then mask": sg.injectMask(R.injectMural(pj.projectSource(frag3)))
    };
    for (const [nm, src] of Object.entries(variants)) {
      check(`${nm}: built`, typeof src === "string" && src.includes("penumbraMural(vUvs)") && !src.includes("penumbraMural(pnUvs"));
      const extra = { penumbraMask: PIXI.Texture.WHITE, penumbraEnabled: 0, penumbraRect: new Float32Array([0, 0, 1, 1]), ...(pj.PROJ_UNIFORMS?.() ?? {}), ...(pj.GOBO_UNIFORMS?.() ?? {}) };
      // An animation projected somewhere else entirely: the mural must stay where it is.
      if ("pnProjOn" in extra) { extra.pnProjOn = 1; extra.pnProjA = new Float32Array([0, 1, 1, 0]); extra.pnProjB = new Float32Array([0.3, -0.2]); }
      let at = null;
      try { at = renderLight(vert3, src, extra); } catch (err) { check(`${nm}: compiles`, false, String(err)); continue; }
      expectMask(nm, at);
    }
  } else out.notes.push("Penumbra not found next to this module: its patches weren't checked");
  return out;
}, havePenumbra);

await browser.close();
for (const n of result.notes) console.log(`note: ${n}`);
if (result.firstBad) console.log(JSON.stringify(result.firstBad));
if (result.fails.length) { console.log(result.fails.join("\n")); console.log(`render: ${result.passed} passed, ${result.fails.length} FAILED`); process.exit(1); }
console.log(`render: ${result.passed} passed`);
