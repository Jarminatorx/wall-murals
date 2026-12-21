// The module's Foundry plumbing in headless Chromium against real PIXI 7.4 with
// a stubbed Foundry (settings, hooks, a v14-like PointLightSource, walls):
// shader patching (at configure and at draw), which lights get a mask and how
// they see the mural (lamps, lights on the floor, tokens, Penumbra spotlights
// and directional lights), Penumbra's shadow darkness, masks kept when nothing
// changed, a wall moving away, Bounce's and wall-less lights skipped, image
// errors, and the wall sheet's Mural section.
// Run: node test/mock.test.mjs   (PLAYWRIGHT_PATH, PIXI_PATH to override)
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? "playwright");
const pixiDir = (() => { let d = path.dirname(require.resolve("pixi.js")); while (!fs.existsSync(path.join(d, "dist/pixi.min.js")) && d !== path.dirname(d)) d = path.dirname(d); return d; })();
const pixiFile = process.env.PIXI_PATH ?? path.join(pixiDir, "dist/pixi.min.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const page_html = `<!doctype html><html><body>
<script src="http://t/pixi.js"></script>
<script>
const hooks = {};
window.Hooks = {
  once: (n, f) => (hooks[n] ??= []).push(f), on: (n, f) => { (hooks[n] ??= []).push(f); return f; },
  off: (n, f) => { hooks[n] = (hooks[n] ?? []).filter(g => g !== f); },
  callAll: (n, ...a) => (hooks[n] ?? []).forEach(f => f(...a))
};
const settings = {};
const mods = { "penumbra-wall-murals": {}, penumbra: { active: true, api: null } };
window.game = {
  settings: { register: (m, k, o) => { settings[k] = k === "eyeBuild" ? "current" : o.default; }, get: (m, k) => settings[k], set: (m, k, v) => { settings[k] = v; } },
  i18n: { localize: k => k, format: k => k },
  user: { isGM: true },
  modules: { get: id => mods[id] }
};
window.CONST = { EDGE_SENSE_TYPES: { NONE: 0, LIMITED: 10, NORMAL: 20, PROXIMITY: 30, DISTANCE: 40 } };
window.foundry = { utils: { hasProperty: (o, p) => p.split(".").reduce((x, k) => (x == null ? undefined : x[k]), o) !== undefined } };
class FakeShader {
  static _createFragmentShader() { return "#version 300 es\\nprecision mediump float;\\nin vec2 vUvs;\\nout vec4 fragColor;\\nvoid main() {\\n  fragColor = vec4(1.0);\\n}"; }
  static get defaultUniforms() { return { brightness: 1 }; }
  static create() { const s = new this(); s.uniforms = { ...this.defaultUniforms }; s.src = this._createFragmentShader(); return s; }
}
class FakeIllumination extends FakeShader { static get defaultUniforms() { return { brightness: 1, colorBackground: new Float32Array([1, 1, 1]), colorDim: new Float32Array([1, 1, 1]), colorBright: new Float32Array([1, 1, 1]) }; } }
window.__mode = "configure";
class PointLightSource {
  constructor({ sourceId } = {}) { this.sourceId = sourceId; this.layers = { background: {}, coloration: {}, illumination: {} }; }
  get radius() { return Math.max(this.data.bright, this.data.dim); }
  initialize(data) { this.data = { walls: true, ...data }; this._shaderClasses = this._configureShaders(); return this; }
  _configureShaders() { return { background: FakeShader, coloration: FakeShader, illumination: FakeIllumination }; }
  draw() { for (const k in this.layers) this._drawMesh(k); }
  _drawMesh(k) {
    const Cls = window.__mode === "configure" ? this._shaderClasses[k] : (k === "illumination" ? FakeIllumination : FakeShader);
    const shader = Cls.create();
    const mesh = { shader };
    Object.assign(this.layers[k], { mesh, shader });
    this._updateCommonUniforms(shader);
    return mesh;
  }
  _updateCommonUniforms(shader) { shader.uniforms.brightness = 1; }
  destroy() { this.destroyed = true; }
}
foundry.canvas = { sources: { PointLightSource }, groups: { CanvasVisibility: class { testVisibility(point, options = {}) { return true; } } },
  perception: { FogManager: class { commit() { return window.__fogCommit?.(); } } } };
window.__PointLightSource = PointLightSource;
// A small ApplicationV2 (0.17.0: the preview window): a frame with a title and a content section, the subclass's
// _renderHTML / _replaceHTML / _onRender / _onPosition / _onClose called as v13+ does.
foundry.applications = { api: { ApplicationV2: class {
  constructor(options = {}) {
    const D = this.constructor.DEFAULT_OPTIONS ?? {};
    this.options = { ...D, ...options };
    this.position = { ...(D.position ?? {}), ...(options.position ?? {}) };
    this.rendered = false; this.minimized = false;
  }
  get title() { return this.options.window?.title ?? ""; }
  async render(opts = {}) {
    if (!this.element) {
      const el = document.createElement("div");
      el.className = ["application", ...(this.options.classes ?? [])].join(" ");
      el.innerHTML = '<header class="window-header"><h1 class="window-title"></h1></header><section class="window-content" style="flex: 1; min-height: 0"></section>';
      el.style.cssText = "position: fixed; left: 0; top: 0; width: 820px; height: 520px; display: flex; flex-direction: column";
      document.body.append(el);
      this.element = el;
    }
    this.element.querySelector(".window-title").textContent = this.title;
    const r = await this._renderHTML({}, opts);
    this._replaceHTML(r, this.element.querySelector(".window-content"), opts);
    this.rendered = true;
    await this._onRender({}, opts);
    return this;
  }
  setPosition(p) { Object.assign(this.position, p); this._onPosition?.(this.position); return this.position; }
  bringToFront() {}
  async close() { this.element?.remove(); this.element = null; this.rendered = false; this._onClose?.({}); }
} } };
</script></body></html>`;

const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage();
page.on("console", m => { if (m.type() === "error") console.log("[page]", m.text()); });
await page.route("http://t/**", route => {
  const url = new URL(route.request().url());
  if (url.pathname === "/") return route.fulfill({ body: page_html, contentType: "text/html" });
  if (url.pathname === "/pixi.js") return route.fulfill({ path: pixiFile, contentType: "text/javascript" });
  if (url.pathname === "/missing.png") return route.fulfill({ status: 404, body: "" });
  if (url.pathname === "/slow.png") return;   // never answered: an image still loading (0.17.2)
  const file = path.join(root, url.pathname);
  if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: "" });
  return route.fulfill({ path: file, contentType: "text/javascript" });
});
// 0.23.0: pictures of the sheet's Mural section and the preview window as the browser lays them out (test/out/).
fs.mkdirSync(path.join(root, "test/out"), { recursive: true });
await page.exposeFunction("shootElement", async (sel, name) => {
  try { await page.locator(sel).first().screenshot({ path: path.join(root, `test/out/${name}.png`) }); return true; } catch (err) { return String(err); }
});
await page.goto("http://t/");

const result = await page.evaluate(async () => {
  const out = { passed: 0, fails: [] };
  const check = (name, ok, extra = "") => { if (ok) out.passed++; else out.fails.push(`${name} ${extra}`); };
  const renderer = new PIXI.Renderer({ width: 64, height: 64 });
  // An image: opaque except a transparent left quarter.
  const c = document.createElement("canvas"); c.width = 64; c.height = 32;
  const g2 = c.getContext("2d"); g2.fillStyle = "#402010"; g2.fillRect(16, 0, 48, 32);
  const image = c.toDataURL("image/png");

  const walls = [];
  window.canvas = {
    dimensions: { size: 100, distance: 5, distancePixels: 20, sceneRect: { x: 0, y: 0, width: 2000, height: 1500 }, rect: { x: -200, y: -200, width: 2400, height: 1900 } },
    app: { renderer, ticker: new PIXI.Ticker() },
    effects: { lightSources: new Map() },
    walls: { placeables: walls },
    level: null,
    colors: { background: { rgb: [0.447, 0.447, 0.447] }, ambientDarkness: { rgb: [0.188, 0.188, 0.188] }, ambientDaylight: { rgb: [0.933, 0.933, 0.933] } },
    scene: { grid: { distance: 5, units: "ft" } }
  };
  const M = await import("http://t/scripts/murals.js");
  const G = await import("http://t/scripts/mural-geometry.js");
  Hooks.callAll("init");
  check("api", !!game.modules.get("penumbra-wall-murals").api?.diagnose);
  // Each change drawn at once (the cost guard's pacing is tested on its own below).
  M._test.pacing.on = false;

  const wallDoc = (id, c, flags) => ({ id, c, light: 20, flags });
  const mural = wallDoc("w1", [300, 500, 700, 500], { "penumbra-wall-murals": { mural: { image, thickness: 0 } }, "wall-height": { bottom: 0, top: 10 } });
  walls.push({ document: mural });
  Hooks.callAll("canvasReady");

  const P = window.__PointLightSource;
  const lights = canvas.effects.lightSources;
  const make = (id, data, object = null, Cls = P) => {
    const s = new Cls({ sourceId: id });
    s.object = object;
    s.initialize({ x: 0, y: 0, bright: 0, dim: 0, elevation: 0, ...data });
    s.draw();
    lights.set(id, s);
    return s;
  };
  const lamp = make("lamp", { x: 500, y: 300, dim: 800, elevation: 15 }, { document: { documentName: "AmbientLight", elevation: 15 } });
  // Wait for the image, then draw what's queued.
  await Promise.all([...M._test.images.values()].map(e => e.promise));
  M.flush();
  const u = lamp.layers.illumination.shader.uniforms;
  const st = M._test.stateOf(lamp);
  check("lamp: patched at configure", "penumbraMuralOn" in u && lamp.layers.background.shader.constructor.name.startsWith("PenumbraMural"));
  check("lamp: mask on", u.penumbraMuralOn === 1 && u.penumbraMuralMask === st.rt && !!st.rt, JSON.stringify({ on: u.penumbraMuralOn, st: !!st?.rt }));
  const fu = [...u.penumbraMuralFloor].map(v => +v.toFixed(3));
  // Values seen in the user's v14 world (darkness 0.65): the shader's colorBackground is white, the floor is canvas.colors.background.
  check("illumination: towards the scene's background, not the shader's white colorBackground", u.penumbraMuralFloorOn === 1 && fu.join() === "0.447,0.447,0.447", fu);
  check("other layers: towards nothing", lamp.layers.coloration.shader.uniforms.penumbraMuralFloorOn === 0 && lamp.layers.background.shader.uniforms.penumbraMuralFloorOn === 0);
  // The scene's darkness changes: followed on the next lighting refresh.
  canvas.colors.background = { rgb: [0.3, 0.3, 0.3] };
  Hooks.callAll("lightingRefresh");
  check("illumination: follows the darkness", [...u.penumbraMuralFloor].map(v => +v.toFixed(3)).join() === "0.3,0.3,0.3", [...u.penumbraMuralFloor]);
  delete canvas.colors.background;
  Hooks.callAll("lightingRefresh");
  check("illumination: else the darkness colour", [...u.penumbraMuralFloor].map(v => +v.toFixed(3)).join() === "0.188,0.188,0.188", [...u.penumbraMuralFloor]);
  canvas.colors.background = { rgb: [0.447, 0.447, 0.447] };
  // 0.65.0 (found live): with Penumbra's soft shadows in the same shader, no floor shading (the light taken away).
  {
    const sh = lamp.layers.illumination.shader, had = Object.getOwnPropertyDescriptor(sh, "program");
    Object.defineProperty(sh, "program", { value: { fragmentSrc: "void main() { gl_FragColor *= penumbraVisibility(vUvs); }" }, configurable: true });
    Hooks.callAll("lightingRefresh");
    check("0.65 illumination: under Penumbra's soft shadows, no floor shading", u.penumbraMuralFloorOn === 0, u.penumbraMuralFloorOn);
    if (had) Object.defineProperty(sh, "program", had); else delete sh.program;
    Hooks.callAll("lightingRefresh");
    check("0.65 illumination: without them, the floor shading back", u.penumbraMuralFloorOn === 1, u.penumbraMuralFloorOn);
  }
  check("lamp: rig", st && M.rigFor(lamp).z === 15 * 20 && M.rigFor(lamp).floor === 0);
  // 0.15.0: masks are drawn before Penumbra's soft shadows compose them (LOW + 1): ours at LOW + 2 (a moving light flickered).
  { let l = canvas.app.ticker._head?.next, pr = null; while (l) { if (l.fn === M.flush) pr = l.priority; l = l.next; }
    check("ticker: masks drawn at LOW + 2, before Penumbra's soft shadows (LOW + 1)", pr === PIXI.UPDATE_PRIORITY.LOW + 2, pr); }
  // Read the mask where the shadow is and isn't.
  const at = (s, x, y) => {
    const t = M._test.stateOf(s), L = t.layout, px = renderer.extract.pixels(t.rt);
    const i = Math.floor((x - L.rect[0]) / L.texel), j = Math.floor((y - L.rect[1]) / L.texel);
    if (i < 0 || j < 0 || i >= L.tw || j >= L.th) return [255, 255, 255];
    return [...px.slice((j * L.tw + i) * 4, (j * L.tw + i) * 4 + 3)];
  };
  check("lamp: shadow behind the opaque part", at(lamp, 560, 540)[0] < 10, at(lamp, 560, 540));
  check("lamp: light through the clear quarter", at(lamp, 330, 540)[0] > 245, at(lamp, 330, 540));
  check("lamp: lit in front", at(lamp, 500, 450)[0] > 245);
  check("lamp: uv rect in its square", Math.abs(st.uvRect[0] - (st.layout.rect[0] - (500 - 800)) / 1600) < 1e-6);

  // Unchanged: kept, not redrawn.
  const draws = M._test.stats.draws;
  lamp.initialize({ ...lamp.data }); M.flush();
  check("unchanged: kept", M._test.stats.draws === draws && M._test.stats.kept > 0);

  // Lights that don't get a mask.
  const far = make("far", { x: 1800, y: 100, dim: 200, elevation: 10 }, { document: { documentName: "AmbientLight", elevation: 10 } });
  const bounce = make("penumbra.bounce.area.x", { x: 500, y: 300, dim: 800, walls: false });
  const wallless = make("wallless", { x: 500, y: 300, dim: 800, elevation: 10, walls: false });
  M.flush();
  for (const [n, s] of [["out of reach", far], ["Bounce's light", bounce], ["walls off", wallless]]) {
    check(`${n}: no mask`, s.layers.illumination.shader.uniforms.penumbraMuralOn === 0 && !M._test.stateOf(s)?.rt);
  }

  // Heights: on the floor, tokens, Penumbra spotlights.
  const floorLamp = make("floor", { x: 500, y: 300, dim: 800 }, { document: { documentName: "AmbientLight", elevation: 0 } });
  check("on the floor: Height of lights on the floor (default 10)", M.rigFor(floorLamp).z === 10 * 20);
  const tok = make("tok", { x: 500, y: 300, dim: 800 }, { document: { documentName: "Token", elevation: 10, width: 2, height: 2, flags: {} } });
  check("token: floor at its elevation, light at its top", M.rigFor(tok).floor === 200 && M.rigFor(tok).z === (10 + 10) * 20);
  // 0.16.2 (Penumbra 0.50.1): with Wall Height active, a token's light at its eye (Token#losHeight); without it, as before.
  {
    const eyed = make("eyed", { x: 500, y: 300, dim: 800 }, { document: { documentName: "Token", elevation: 10, width: 2, height: 2, flags: {} }, losHeight: 17 });
    check("token: without Wall Height, losHeight ignored", M.rigFor(eyed).z === 20 * 20, M.rigFor(eyed).z);
    mods["wall-height"] = { active: true };
    check("token: with Wall Height, its light at losHeight", M.rigFor(eyed).z === 17 * 20 && M.rigFor(eyed).floor === 200, M.rigFor(eyed).z);
    delete mods["wall-height"];
    // The light's floor: EWH's floorAt({ level }) when it runs, else the level's elevation.base, else .bottom.
    const lvl = { id: "L2", elevation: { base: 12, bottom: 9 } };
    const up = make("up", { x: 500, y: 300, dim: 800 }, { document: { documentName: "AmbientLight", elevation: 30 } });
    up.level = lvl;
    check("floor: the level's elevation.base (EWH's rule)", M.rigFor(up).floor === 12 * 20, M.rigFor(up).floor);
    let asked = null;
    mods["enhanced-wall-height"] = { active: true, api: { floorAt: o => { asked = o?.level; return 14; } } };
    check("floor: with EWH, its floorAt for the light's level", M.rigFor(up).floor === 14 * 20 && asked === lvl, M.rigFor(up).floor);
    mods["enhanced-wall-height"].api.floorAt = () => null;
    check("floor: EWH with no answer, its rule", M.rigFor(up).floor === 12 * 20);
    delete mods["enhanced-wall-height"];
    up.level = { id: "L3", elevation: { bottom: 9 } };
    check("floor: no base, the level's bottom", M.rigFor(up).floor === 9 * 20);
  }
  const spot = make("spot", { x: 500, y: 300, dim: 800 }, { document: { documentName: "AmbientLight", elevation: 30 }, _penumbraSpot: { target: { elevation: 5 } } });
  check("spotlight: floor at its target", M.rigFor(spot).floor === 100 && M.rigFor(spot).z === 600);

  // Penumbra directional light: parallel, mask over the scene's murals; Penumbra's shadow darkness.
  class DirectionalLightSource extends P { static penumbraSizeUnit = "deg"; }
  game.modules.get("penumbra").api = { softShadows: { config: s => ({ on: true, darkness: s.sourceId === "dir" ? 0.6 : 1 }) } };
  const dir = make("dir", { x: 1000, y: -3000, dim: 6000 }, { document: { documentName: "AmbientLight", elevation: 0 }, _penumbraDir: { toLight: 270, altitude: 45 } }, DirectionalLightSource);
  M.flush();
  const du = dir.layers.illumination.shader.uniforms;
  check("directional: parallel rig", M.rigFor(dir).kind === "directional");
  check("directional: mask on, Penumbra darkness", du.penumbraMuralOn === 1 && Math.abs(du.penumbraMuralDarkness - 0.6) < 1e-6, du.penumbraMuralDarkness);
  // 10 ft at 45°: a 10 ft (200 px) shadow to the south.
  check("directional: shadow 10 ft long", at(dir, 560, 650)[0] < 10 && at(dir, 560, 720)[0] > 245, `${at(dir, 560, 650)} ${at(dir, 560, 720)}`);
  // 0.7.0: Penumbra's bulb softens the mural's shadow as it does the walls' (its size: grid units, or degrees).
  const hardAt = at(dir, 560, 700)[0];
  let sizes = { dir: 4, lamp: 1 }, on = true;
  game.modules.get("penumbra").api = { softShadows: { config: s => ({ on, size: sizes[s.sourceId] ?? 0, darkness: s.sourceId === "dir" ? 0.6 : 1 }) } };
  check("bulb: a directional light's angle (tan of 4°)", Math.abs(M.rigFor(dir).bulb - Math.tan(4 * Math.PI / 180)) < 1e-9);
  check("bulb: a lamp's grid units × grid size, capped at 0.95 × its radius", M.rigFor(lamp).bulb === 100 && (sizes.lamp = 50, Math.abs(M.rigFor(lamp).bulb - 0.95 * 800) < 1e-6), M.rigFor(lamp).bulb);
  sizes.lamp = 1;
  game.modules.get("penumbra-wall-murals").api.refresh();
  for (let i = 0; i < 12; i++) M.flush();   // past the 4 ms budget a light waits for the next flush
  const softAt = at(dir, 560, 700)[0];
  check("bulb: the shadow's edge goes soft (its middle half lit), its heart and the light beyond as before", softAt > 60 && softAt < 200 && at(dir, 560, 640)[0] < 10 && at(dir, 560, 740)[0] > 245, `hard ${hardAt} soft ${softAt} ${at(dir, 560, 640)} ${at(dir, 560, 740)}`);
  check("bulb: the image has its blurred copies", !!M._test.currentMurals().find(e => e.id === "w1")?.texture.penumbraBlur?.texture);
  on = false;
  check("bulb: none with Penumbra's soft shadows off for the light", !(M.rigFor(dir).bulb > 0) && !(M.rigFor(lamp).bulb > 0));
  game.modules.get("penumbra").api = { softShadows: { config: s => ({ on: true, darkness: s.sourceId === "dir" ? 0.6 : 1 }) } };
  game.modules.get("penumbra-wall-murals").api.refresh();
  check("bulb gone: hard again", at(dir, 560, 700)[0] === hardAt, `${at(dir, 560, 700)[0]} ${hardAt}`);

  // Shaders swapped at draw (classes not from _configureShaders).
  window.__mode = "layers";
  const late = make("late", { x: 500, y: 300, dim: 800, elevation: 15 }, { document: { documentName: "AmbientLight", elevation: 15 } });
  M.flush();
  check("swapped at draw", late.layers.coloration.shader.uniforms.penumbraMuralOn === 1 && late.layers.coloration.shader.uniforms.brightness === 1);
  window.__mode = "configure";

  // The wall moves away: masks go.
  mural.c = [1500, 1400, 1600, 1400];
  Hooks.callAll("updateWall", mural, { c: mural.c });
  M.flush();
  check("wall moved away: lamp's mask off", lamp.layers.illumination.shader.uniforms.penumbraMuralOn === 0);
  mural.c = [300, 500, 700, 500];
  Hooks.callAll("updateWall", mural, { c: mural.c });
  M.flush();
  check("wall back: lamp's mask on", lamp.layers.illumination.shader.uniforms.penumbraMuralOn === 1);

  // A missing image: an error, no mural.
  const bad = wallDoc("w2", [300, 600, 700, 600], { "penumbra-wall-murals": { mural: { image: "http://t/missing.png" } } });
  walls.push({ document: bad });
  Hooks.callAll("createWall", bad);
  M.flush();
  await Promise.all([...M._test.images.values()].map(e => e.promise));
  check("missing image: an error, skipped", [...M._test.images.values()].find(e => e.src === "http://t/missing.png")?.error && !M._test.currentMurals().some(e => e.id === "w2"));
  // No top of its own: the world's Mural height.
  check("no top: world height (0.9.0: the mural's own Height is gone; default 20)", M.wallHeights(bad).top === 20 && M.wallHeights({ flags: { "penumbra-wall-murals": { mural: { image: "x", height: 4 } } } }).top === 20);

  // ---- The wall sheet ----
  const form = document.createElement("form");
  form.innerHTML = `<div class="form-group"><select name="light"><option value="0">None</option><option value="20" selected>Normal</option></select></div><footer class="form-footer"><button type="submit">Save</button></footer>`;
  document.body.append(form);
  let refit = 0;
  const sheetApp = { document: mural, setPosition: () => refit++ };
  Hooks.callAll("renderWallConfig", sheetApp, form);
  const fs = form.querySelector("fieldset.pwm-mural");
  // 0.11.0: one kit section, its four sub-heads in order, after the restrictions (here their row), before the footer.
  const subs = [...fs.querySelectorAll(".pwm-sub")].map(d => d.dataset.pwmKey);
  check("sheet: one kit section with Image, Wall (0.37.0), Colour, Alpha, Placement, Motion", form.querySelectorAll("fieldset").length === 1 && fs.classList.contains("pwm-section") && subs.join() === "pwm:image,pwm:wall,pwm:colour,pwm:alpha,pwm:placement,pwm:motion", subs.join());
  check("sheet: after the restrictions (the last wall section here), before the footer", !!fs.previousElementSibling?.querySelector('[name="light"]') && fs.nextElementSibling?.classList.contains("form-footer"));
  check("sheet: the sub-heads collapse (kit chevrons)", fs.querySelectorAll(".pwm-sub-head > .pwm-chev").length === 6 && !!fs.querySelector(":scope > legend > .pwm-chev"));
  check("sheet: sway's fields in the motion flag", ["amount", "speed", "gust"].every(k => form.querySelector(`[name="flags.penumbra-wall-murals.motion.sway.${k}"]`)));
  const names = [...form.querySelectorAll("fieldset [name]")].map(e => e.getAttribute("name"));
  const keys = ["enabled", "image", "blend", "thickness", "colourGain", "colourGamma", "colourLift", "saturation", "tint", "colourInvert", "alphaInvert", "alphaLift", "alphaGain", "frost", "ripple", "rippleSize", "rippleSpeed", "rippleAngle", "rippleTint", "fit", "tile", "scaleX", "scaleY", "offsetX", "offsetY", "rotation", "fillColor", "fillOpacity", "spin", "drift", "driftAngle", "pulse", "pulseSpeed", "pulseShape", "swirl", "swirlRadius", "swirlSpeed"];
  check("sheet: fields named after the flags", keys.every(k => names.includes(`flags.penumbra-wall-murals.mural.${k}`)), names.join(","));
  check("sheet: one field per name (kit sliders: the number box saves)", new Set(names).size === names.length);
  // 0.25.0 (the user: Glass's three settings looked the same): every mural field reaches the live preview (Glass didn't).
  { const SK = (await import("http://t/scripts/wall-sheet.js"))._test.KEYS, pre = "flags.penumbra-wall-murals.mural.";
    const missed = names.filter(n => n.startsWith(pre)).map(n => n.slice(pre.length)).filter(k => !SK.includes(k));
    check("0.25: every mural field is in the live preview's values", missed.length === 0, missed.join(","));
    const v = (await import("http://t/scripts/wall-sheet.js"))._test.readValues(form);
    check("0.46: no Glass row (dropped for now)", !form.querySelector('[name$=".glassParts"]')); }
  // ---- 0.36.0: patterns; 0.37.0: Image's Source picks the image or a pattern; the Wall group holds what both use. ----
  {
    const srcSel = form.querySelector('[name="flags.penumbra-wall-murals.mural.source"]');
    const sel = form.querySelector('[name="flags.penumbra-wall-murals.mural.pattern"]');
    const imgRow = form.querySelector(".pwm-image-row"), patRows = [...form.querySelectorAll(".pwm-src-pattern")], seedRow = form.querySelector(".pwm-pattern-seed");
    const fitRow = form.querySelector('[name="flags.penumbra-wall-murals.mural.fit"]').closest(".pwm-locked-by-pattern, .pwm-row, .pwm-place-row, .form-group");
    const tileRow = form.querySelector('[name="flags.penumbra-wall-murals.mural.tile"]').closest(".pwm-locked-by-pattern, .pwm-row, .pwm-place-row, .form-group");
    const wallSub = form.querySelector('.pwm-sub[data-pwm-key="pwm:wall"]');
    check("0.37 sheet: a Source in the Image group; Thickness, Face, Sight, Glass, Frost in Wall", !!srcSel?.closest('.pwm-sub[data-pwm-key="pwm:image"]') && ["thickness", "face", "sight", "frost"].every(k => wallSub?.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`)));
    check("0.37 sheet: no Angle, no box", !form.querySelector('[name$=".patternAngle"]') && !form.querySelector('[name$=".patternOn"]'));
    const off = r => r.classList.contains("pwm-locked-by-pattern") && !r.hidden;
    const driftOff = () => form.querySelector('[name="flags.penumbra-wall-murals.mural.drift"]').closest(".pwm-row").classList.contains("pwm-na");
    check("0.38 sheet: Image source: the Image row live, the pattern rows greyed in place (not hidden), Fit and Tile live", srcSel.value === "image" && !off(imgRow) && patRows.every(off) && !fitRow.classList.contains("pwm-locked-by-pattern") && !tileRow.classList.contains("pwm-locked-by-pattern"));
    srcSel.value = "pattern"; srcSel.dispatchEvent(new Event("change", { bubbles: true }));
    check("0.39 sheet: Pattern source: its rows live (Seed and Gap Y greyed for bars), the Image row greyed in place", off(imgRow) && patRows.filter(r => r !== seedRow && !r.classList.contains("pwm-pattern-gapy")).every(r => !off(r) && !r.hidden) && off(seedRow) && off(form.querySelector(".pwm-pattern-gapy")));
    check("0.38 sheet: a pattern tiles: Drift live though Tile says off", form.querySelector('[name="flags.penumbra-wall-murals.mural.tile"]').value === "off" && !driftOff());
    check("0.37 sheet: Pattern greys out Fit and Tile", fitRow.classList.contains("pwm-locked-by-pattern") && tileRow.classList.contains("pwm-locked-by-pattern"));
    sel.value = "splatter"; sel.dispatchEvent(new Event("change", { bubbles: true }));
    check("0.37 sheet: splatter: Seed live", !off(seedRow));
    sel.value = "grid"; sel.dispatchEvent(new Event("change", { bubbles: true }));
    const v = (await import("http://t/scripts/wall-sheet.js"))._test.readValues(form);
    check("0.36 sheet: the live preview reads the pattern", v.source === "pattern" && v.pattern === "grid" && "patternSize" in v && "patternSeed" in v, JSON.stringify(v).slice(0, 200));
    const src = M.imageSrc(mural, { ...v, enabled: true });
    check("0.37: the mural's picture is the pattern's tile (no wall size)", /^pattern:grid;size=1;gap=1$/.test(String(src)), src);
    await new Promise(r => setTimeout(r, 150)); await new Promise(r => requestAnimationFrame(r));
    const status = form.querySelector(".pwm-status")?.textContent ?? "";
    check("0.36 sheet: no 'no image' warning with a pattern", !status.includes("StatusNoImage"), status);
    M.flush();
    await Promise.all([...M._test.images.values()].map(e => e.promise));
    const pe = [...M._test.images.values()].find(e => String(e.src).startsWith("pattern:grid"));
    check("0.36: the pattern's picture loads as an image does (texture, blurred and opened copies)", !!pe?.texture && !!pe.texture.penumbraBlur && !!pe.texture.penumbraOpen && !pe.error, pe?.error);
    sel.value = "bars"; sel.dispatchEvent(new Event("change", { bubbles: true }));
    srcSel.value = "image"; srcSel.dispatchEvent(new Event("change", { bubbles: true }));
    check("0.37 sheet: back to Image: its row back, Fit and Tile live; Drift greyed again (Tile off)", !off(imgRow) && !fitRow.classList.contains("pwm-locked-by-pattern") && driftOff());
  }
  check("sheet: image value", fs.querySelector('[name="flags.penumbra-wall-murals.mural.image"]').value === image);
  const enable = fs.querySelector(":scope > legend .pwm-legend-toggle");
  check("sheet: the legend's box is on for a mural saved before 0.11.0", enable?.checked === true);
  const status = fs.querySelector(".pwm-status");
  check("status: says the wall still blocks light", !status.hidden && status.textContent.includes("LightNote") && status.classList.contains("pwm-warn"), status.textContent);
  const lightSel = form.querySelector('[name="light"]');
  lightSel.value = "0"; lightSel.dispatchEvent(new Event("change", { bubbles: true }));
  await new Promise(r => setTimeout(r, 350));
  check("status: no light note at Light None", !status.textContent.includes("LightNote"), status.textContent);
  // Off: a plain wall again, Light back to Normal; on: Light None again.
  enable.checked = false; enable.dispatchEvent(new Event("change", { bubbles: true }));
  await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(r));
  check("off: Light back to Normal, the section dimmed", lightSel.value === "20" && fs.classList.contains("pwm-off"), lightSel.value);
  check("off: no mural on the wall (live)", !M._test.currentMurals().some(e => e.id === "w1"));
  await new Promise(r => setTimeout(r, 350));
  check("status: off said so", status.textContent.includes("StatusOff"), status.textContent);
  enable.checked = true; enable.dispatchEvent(new Event("change", { bubbles: true }));
  await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(r));
  check("on: Light to None, the mural back", lightSel.value === "0" && !fs.classList.contains("pwm-off") && M._test.currentMurals().some(e => e.id === "w1"), lightSel.value);
  M.flush();
  await new Promise(r => setTimeout(r, 350));
  check("status: casting for its lights", status.textContent.includes("StatusCasting") && !status.classList.contains("pwm-warn"), status.textContent);
  // 0.13.1: the status catches up when a light's mask is drawn later (a new image loading): no light yet, then a
  // light's mask redrawn, and the line says so without another edit.
  const srcs = [...canvas.effects.lightSources.values()].filter(x => M._test.stateOf(x)?.on);
  srcs.forEach(x => { M._test.stateOf(x).on = false; });
  lightSel.dispatchEvent(new Event("change", { bubbles: true }));
  await new Promise(r => setTimeout(r, 350));
  check("status: no light casts it (yet)", status.textContent.includes("StatusNoLight"), status.textContent);
  srcs.forEach(x => { M._test.stateOf(x).on = true; });
  Hooks.callAll("penumbraWallMurals.maskChanged", srcs[0]);
  await new Promise(r => setTimeout(r, 350));
  check("status: a mask drawn later, the line catches up", srcs.length > 0 && status.textContent.includes("StatusCasting"), status.textContent);
  Hooks.callAll("renderWallConfig", sheetApp, form);
  check("sheet: saves as 0.22.0's look (blend 5: Ripple's size in squares)", form.querySelector('[name="flags.penumbra-wall-murals.mural.blend"]')?.value === "5");
  check("sheet: Tint in Colour, Lift / Gain / Invert in Alpha, no Opacity or Glass", !!form.querySelector('[data-pwm-key="pwm:colour"] [name="flags.penumbra-wall-murals.mural.tint"]') && ["alphaLift", "alphaGain", "alphaInvert"].every(k => form.querySelector(`[data-pwm-key="pwm:alpha"] [name="flags.penumbra-wall-murals.mural.${k}"]`)) && !form.querySelector('[name="flags.penumbra-wall-murals.mural.opacity"]') && !form.querySelector('[name="flags.penumbra-wall-murals.mural.glassOn"]'));
  check("sheet: Fit, Fill in Placement", ["fit", "fillColor", "fillOpacity"].every(k => form.querySelector(`[data-pwm-key="pwm:placement"] [name="flags.penumbra-wall-murals.mural.${k}"]`)));
  check("sheet: added once (and fitted)", form.querySelectorAll("fieldset.pwm-mural").length === 1 && refit >= 1);

  // The card: the wall's shape (20 ft × 10 ft), the image on it once loaded (its left quarter is clear).
  const card = form.querySelector(".pwm-pv-card-canvas");
  // 0.22.0: the kit's card draws on the next frame.
  await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(r));
  // 0.10.2: a fixed box (a 20 ft wall of this length: square here), the 20 × 10 ft wall drawn in it to scale, on its foot.
  check("card: a fixed box, a 20 ft wall's size", card.width === 260 && card.height === 260, `${card.width}x${card.height}`);
  check("card: its size", form.querySelector(".pwm-pv-card-size").textContent === "20 × 10 ft", form.querySelector(".pwm-pv-card-size").textContent);
  await new Promise(r => setTimeout(r, 50)); await new Promise(r => requestAnimationFrame(r));
  const round3 = v => Math.round(v * 1000) / 1000;
  const cpx = (cv, x, y) => [...cv.getContext("2d").getImageData(x, y, 1, 1).data.slice(0, 3)];
  // 0.6.0: the card is the wall lit from behind, a light checkerboard (0.9 / 0.72) seen through it.
  const isChecker = p => p[0] === p[1] && p[1] === p[2] && [229, 230, 183, 184].includes(p[0]);
  check("card: clear quarter shows the checkerboard", isChecker(cpx(card, 20, 190)), cpx(card, 20, 190));
  check("card: the opaque image (Colour 0) stops the light on the rest", cpx(card, 150, 190).every(v => v < 4) && cpx(card, 150, 60).every(v => v < 4), cpx(card, 150, 190));
  // ---- 0.17.0: the preview window ----
  const PW = await import("http://t/scripts/preview-window.js");
  const CC = { _test: { controls: PW.pv._test.controls } };
  const frames = async (n = 2) => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); };
  form.querySelector('[data-pwm-pv="popout"]').click();
  await new Promise(r => setTimeout(r, 30)); await frames(3);
  const pv = PW.previewWindow();
  const winEl = document.querySelector(".pwm-preview-app");
  check("window: the pop-out opens a Foundry window (ApplicationV2) on this wall", !!pv?.rendered && !!winEl && pv.ctl === CC._test.controls.get(sheetApp) && !document.querySelector(".pwm-card-window"));
  check("window: its title names the wall", winEl?.querySelector(".window-title")?.textContent.includes("PreviewTitle"), winEl?.querySelector(".window-title")?.textContent);
  check("window: Image, Placement, Colour and Alpha, named as the sheet's fields", ["image", "fit", "tile", "scaleX", "scaleY", "offsetX", "offsetY", "rotation", "fillColor", "fillOpacity", "colourGain", "colourGamma", "colourLift", "saturation", "tint", "colourInvert", "alphaInvert", "alphaLift", "alphaGain"].every(k => winEl.querySelector(`.pwm-pv-panel [name="flags.penumbra-wall-murals.mural.${k}"]`)));
  check("window: Colour starts folded", winEl.querySelector('[data-pwm-key="pwm:pv:colour"]')?.classList.contains("pwm-collapsed"));
  // ---- 0.23.0: kit 1.9.0's items ----
  {
    const PL = ["fit", "tile", "scale", "offset", "rotation", "fill", "opacity"];
    check("1.9 sheet: Placement is the kit's rows beside the card, in a kit grid; none of Murals' own", PL.every(k => form.querySelector(`[data-pwm-key="pwm:placement"] .pwm-pv-side.pwm-grid > .pwm-place-${k}`)) && !form.querySelector(".pwm-pgrid, .pwm-prow"));
    check("1.9 sheet: Fit keeps Wall height from image; Tile has Mirror", !!form.querySelector('[data-pwm-key="pwm:placement"] [name="flags.penumbra-wall-murals.mural.fit"] option[value="height"]') && !!form.querySelector('[data-pwm-key="pwm:placement"] [name="flags.penumbra-wall-murals.mural.tile"] option[value="mirror"]'));
    check("1.9 sheet: Sway's Speed and Gust sit in under Sway", ["speed", "gust"].every(k => form.querySelector(`[name="flags.penumbra-wall-murals.motion.sway.${k}"]`)?.closest(".pwm-row")?.classList.contains("pwm-row-sub")));
    check("1.9 window: Placement is the kit's rows", PL.every(k => winEl.querySelector(`[data-pwm-key="pwm:pv:placement"] .pwm-place-${k}`)));
    const mot = winEl.querySelector('[data-pwm-key="pwm:pv:motion"]');
    check("1.9 window: a Motion sub-group with Sway and the kit's motion rows", !!mot && ["spin", "drift", "driftAngle", "pulse", "swirl", "swirlSpeed", "ripple"].every(k => mot.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`)) && !!mot.querySelector('[name="flags.penumbra-wall-murals.motion.sway.amount"]'));
    const wSpin = mot?.querySelector('[name="flags.penumbra-wall-murals.mural.spin"]');
    wSpin.value = "30"; wSpin.dispatchEvent(new Event("change", { bubbles: true }));
    await frames(2);
    check("1.9 window: Spin set in the window lands in the sheet", form.querySelector('[name="flags.penumbra-wall-murals.mural.spin"]').value === "30");
    const sSpin = form.querySelector('[name="flags.penumbra-wall-murals.mural.spin"]');
    sSpin.value = ""; sSpin.dispatchEvent(new Event("change", { bubbles: true }));
    check("1.9: no container-type override, no kit pv- class styled by Murals", !PW.PREVIEW_CSS.includes("container-type") && !/\.pwm-pv-(?!panel\b)/.test(PW.PREVIEW_CSS), PW.PREVIEW_CSS);
    await frames(3); pv.stage.draw();
    const cl = CC._test.controls.get(sheetApp)?.card?.last;
    check("1.9 card: the turning point is the image's middle, inside the card", !!cl?.axis && Math.abs(cl.axis.x - (cl.inner.x + cl.inner.w / 2)) < 1 && Math.abs(cl.axis.y - (cl.inner.y + cl.inner.h / 2)) < 1, JSON.stringify(cl?.axis));
    check("1.9 window: the turning point marked", !!winEl.querySelector(".pwm-pv-dims .pwm-pv-axis") && Number.isFinite(pv.stage.last.axis?.x));
    const wc = winEl.querySelector(".pwm-pv-canvas");
    // Pictures to look at: the sheet's Placement (card beside the kit's rows) and the window with its new Motion group.
    // (A mock: no Foundry theme, no language file, so labels show as their keys.)
    winEl.style.visibility = "hidden";
    form.querySelector('[data-pwm-key="pwm:placement"]')?.scrollIntoView();
    await window.shootElement('[data-pwm-key="pwm:placement"]', "sheet-placement");
    winEl.style.visibility = "";
    const formVis = form.style.visibility; form.style.visibility = "hidden";
    mot.classList.remove("pwm-collapsed");
    await frames(2);
    await window.shootElement(".pwm-preview-app", "preview-window");
    form.style.visibility = formVis;
    check("1.9 window: laid out from the kit's frame (40 display px or more round the wall)", pv.stage.last.inner.x * wc.clientWidth / wc.width >= 39 && pv.stage.last.inner.y * wc.clientHeight / wc.height >= 39, `${pv.stage.last.inner.x} ${wc.width} ${wc.clientWidth}`);
  }
  const wcv = winEl.querySelector(".pwm-pv-canvas");
  const at2 = (fu, fv) => { const d = pv.stage.last; return cpx(wcv, Math.floor(d.inner.x + fu * d.inner.w), Math.floor(d.inner.y + fv * d.inner.h)); };
  check("window: a bigger card, the wall fitted with a frame round it (40 px at least, 0.21.0: room for the marks)", pv.stage.last && pv.stage.last.inner.w > 200 && pv.stage.last.inner.x >= 24, JSON.stringify(pv.stage.last?.inner));
  check("window: the clear quarter shows the checkerboard, the rest stops the light", isChecker(at2(0.1, 0.5)) && at2(0.6, 0.5).every(v => v < 4), `${at2(0.1, 0.5)} ${at2(0.6, 0.5)}`);
  const sx = form.querySelector('[name="flags.penumbra-wall-murals.mural.scaleX"]');
  sx.value = "-1"; sx.dispatchEvent(new Event("input", { bubbles: true }));
  await frames(3);
  check("card: follows the sheet (mirrored: the clear quarter moves right)", isChecker(cpx(card, 230, 190)) && !isChecker(cpx(card, 20, 190)), `${cpx(card, 230, 190)} ${cpx(card, 20, 190)}`);
  check("window: follows the sheet's card too", isChecker(at2(0.9, 0.5)) && !isChecker(at2(0.1, 0.5)), `${at2(0.9, 0.5)} ${at2(0.1, 0.5)}`);
  check("window: its Scale X box follows the sheet", winEl.querySelector('.pwm-pv-panel [name="flags.penumbra-wall-murals.mural.scaleX"]').value === "-1");
  sx.value = ""; sx.dispatchEvent(new Event("input", { bubbles: true }));
  await frames(3);
  // The window's controls write the sheet's fields (the sheet stays the one source of truth).
  const wOx = winEl.querySelector('.pwm-pv-panel [name="flags.penumbra-wall-murals.mural.offsetX"]');
  wOx.value = "0.2"; wOx.dispatchEvent(new Event("input", { bubbles: true }));
  await frames(3);
  const sOx = form.querySelector('[name="flags.penumbra-wall-murals.mural.offsetX"]');
  check("window → sheet: Offset X set in the sheet's own field", sOx.value === "0.2");
  M.flush();
  check("window → sheet: the live preview has it", M._test.currentMurals().find(e => e.id === "w1")?.mural.look.offsetX === 0.2);
  check("window: nothing saved", mural.flags["penumbra-wall-murals"].mural.offsetX === undefined);
  // Scale's link from the window.
  const link = form.querySelector(".pwm-link");
  link.setAttribute("aria-pressed", "true");
  // 0.23.0 (kit 1.9.0): the link is the kit's ui.pair button, in the sheet and the window's panel alike; the window's
  // works the sheet's. (It follows the user's own typing only, so a scripted event here sets X alone.)
  await frames(2);
  const wLink = winEl.querySelector('.pwm-pv-panel [data-pwm-link]');
  check("window: Scale's link is the kit's, pressed as the sheet's", !!wLink && link.matches("[data-pwm-link]") && wLink.getAttribute("aria-pressed") === "true", wLink?.outerHTML);
  wLink.click(); await frames(1);
  check("window: its link button works the sheet's", link.getAttribute("aria-pressed") === "false");
  wLink.click(); await frames(1);
  const wSx = winEl.querySelector('.pwm-pv-panel [name="flags.penumbra-wall-murals.mural.scaleX"]');
  wSx.value = "0.5"; wSx.dispatchEvent(new Event("input", { bubbles: true }));
  const wSy = winEl.querySelector('.pwm-pv-panel [name="flags.penumbra-wall-murals.mural.scaleY"]');
  wSy.value = "0.5"; wSy.dispatchEvent(new Event("input", { bubbles: true }));
  await frames(2);
  check("window: Scale typed in the window lands in the sheet", sx.value === "0.5" && form.querySelector('[name="flags.penumbra-wall-murals.mural.scaleY"]').value === "0.5" && link.getAttribute("aria-pressed") === "true");
  // Image colours: the picture's own colour (#402010) where the lit view is black.
  winEl.querySelector('[data-pwm-pv="view:mode:image"]').click();
  sOx.value = ""; sOx.dispatchEvent(new Event("input", { bubbles: true }));
  for (const k of ["scaleX", "scaleY"]) { const e = form.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`); e.value = ""; e.dispatchEvent(new Event("input", { bubbles: true })); }
  await frames(3); pv.stage.draw();
  const ic = at2(0.6, 0.5);
  // 0.39.0: graded (Vivid gone): the picture's own colour, #402010.
  check("window: Image colours shows the picture's colour (graded)", Math.abs(ic[0] - 64) <= 3 && Math.abs(ic[1] - 32) <= 3 && Math.abs(ic[2] - 16) <= 3, ic);
  check("window: the view is remembered per client", JSON.parse(localStorage.getItem("penumbra-wall-murals.preview.view")).mode === "image");
  // Outside: Scale 2 runs the image past the wall; the frame shows it faintly, or not at all with Outside off.
  for (const k of ["scaleX", "scaleY"]) { const e = form.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`); e.value = "2"; e.dispatchEvent(new Event("input", { bubbles: true })); }
  await frames(3); pv.stage.draw();
  const pastTop = () => { const d = pv.stage.last; return cpx(wcv, Math.floor(d.inner.x + 0.6 * d.inner.w), d.inner.y - 4); };
  const faint = pastTop();
  check("window: Outside shows the image faintly past the wall (about a third)", faint[0] > 14 && faint[0] < 30, faint);
  out.shots = { "preview-outside": wcv.toDataURL() };
  winEl.querySelector('[data-pwm-pv="view:outside"]').click(); pv.stage.draw();
  check("window: Outside off, the frame is black", pastTop().every(v => v === 0), pastTop());
  winEl.querySelector('[data-pwm-pv="view:outside"]').click();
  winEl.querySelector('[data-pwm-pv="view:mode:lit"]').click();
  for (const k of ["scaleX", "scaleY"]) { const e = form.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`); e.value = ""; e.dispatchEvent(new Event("input", { bubbles: true })); }
  await frames(3); pv.stage.draw();
  // The handle: a short drag snaps Offset onto the middle (and says so), Alt drags freely; the drag draws drafts.
  {
    const r = wcv.getBoundingClientRect();
    const k = wcv.width / r.width, w = pv.stage.last.inner.w;
    const drafts = pv.stage.draws.draft;
    const down = { bubbles: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 1 };
    wcv.dispatchEvent(new PointerEvent("pointerdown", down));
    wcv.dispatchEvent(new PointerEvent("pointermove", { ...down, clientX: down.clientX + 3 }));
    check("snap: a small drag lands Offset on the middle", Number(sOx.value) === 0 && pv.stage.guides?.[0]?.axis === "x" && pv.stage.snapText.includes("SnapMiddle"), `${sOx.value} ${pv.stage.snapText}`);
    pv.stage.draw(null, true); out.shots["preview-snap"] = wcv.toDataURL();
    // 0.21.0: the snap chip and the length / height marks are the window's own (crisp), not in the canvas.
    {
      const chip = winEl.querySelector(".pwm-pv-chip"), svg = winEl.querySelector(".pwm-pv-dims");
      check("window 0.21: the snap chip is HTML over the card", !!chip && !chip.hidden && chip.textContent.includes("SnapMiddle"), chip?.outerHTML);
      const texts = [...(svg?.querySelectorAll("text") ?? [])].map(t => t.textContent);
      check("window 0.21: the wall's length as a wall (two handles) and its height dotted, both labelled", svg?.querySelectorAll(":scope > circle").length === 2 && !!svg.querySelector("line[stroke-dasharray]") && texts.some(t => t.startsWith("20")) && texts.length >= 2, JSON.stringify(texts));
    }
    // 0.25.0 (the user: no eye line in the preview with its box on): Sight from the image draws it and its label.
    {
      const ss = form.querySelector('[name="flags.penumbra-wall-murals.mural.sight"]'), was = ss.value;
      ss.value = "wall"; ss.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise(r => setTimeout(r, 120)); await frames(2); pv.stage.draw();
      const t0 = [...(winEl.querySelector(".pwm-pv-dims")?.querySelectorAll("text") ?? [])].map(t => t.textContent);
      check("0.25 window: Sight as the wall, the eye's height still drawn and labelled", Number.isFinite(pv.stage.last?.eyeY) && t0.some(t => t.includes("EyeLine")), JSON.stringify([pv.stage.last?.eyeY, t0]));
      // 0.30.0 (the user: the eye line vanished with Door on): the same with the wall a door.
      {
        const dsel = form.querySelector('select[name="door"]'), dwas = dsel?.value, docWas = sheetApp.document.door;
        if (dsel) { dsel.value = "1"; } sheetApp.document.door = 1;
        (dsel ?? ss).dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise(r => setTimeout(r, 120)); await frames(2); pv.stage.draw();
        const td = [...(winEl.querySelector(".pwm-pv-dims")?.querySelectorAll("text") ?? [])].map(t => t.textContent);
        check("0.30 window: on a door, the eye's height still drawn and labelled", Number.isFinite(pv.stage.last?.eyeY) && td.some(t => t.includes("EyeLine")), JSON.stringify([pv.stage.last?.eyeY, td, !!dsel]));
        CC._test.controls.get(sheetApp)?.card?.draw?.();
        const cd = CC._test.controls.get(sheetApp)?.card?.last;
        check("0.31 card: on a door, the sheet's card draws the eye line too", Number.isFinite(cd?.eyeY), JSON.stringify(cd ? Object.keys(cd) : null));
        // 0.36.0: with Sight from the image, the window's line on a door is sight's own (green / amber / red runs).
        ss.value = "image"; ss.dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise(r => setTimeout(r, 120)); await frames(2);
        const ctlD = CC._test.controls.get(sheetApp);
        let ds = null;
        for (let i = 0; i < 20 && !(ds?.runs?.length); i++) { ds = ctlD?.pwm?.opts?.()?.opts?.sight; if (!(ds?.runs?.length)) await new Promise(r => setTimeout(r, 50)); }
        check("0.36 window: on a door with Sight from the image, the eye line is sight's runs", !!ds && !ds.eyeOnly && ds.runs?.length > 0, JSON.stringify([ds, form.querySelector(`[name="flags.penumbra-wall-murals.mural.sight"]`)?.value, form.querySelector(`[name="flags.penumbra-wall-murals.mural.source"]`)?.value]).slice(0, 300));
        ss.value = "wall"; ss.dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise(r => setTimeout(r, 120)); await frames(2);
        if (dsel) dsel.value = dwas; sheetApp.document.door = docWas;
        (dsel ?? ss).dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise(r => setTimeout(r, 120)); await frames(2);
      }
      const cl0 = CC._test.controls.get(sheetApp)?.card?.last;
      check("0.31 card: the sheet's card draws the eye's height too (Sight as the wall)", Number.isFinite(cl0?.eyeY), cl0?.eyeY);
      ss.value = "image"; ss.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise(r => setTimeout(r, 120)); await frames(2); pv.stage.draw();
      const texts = [...(winEl.querySelector(".pwm-pv-dims")?.querySelectorAll("text") ?? [])].map(t => t.textContent);
      check("0.25 window: Sight from the image, the eye line drawn and labelled", Number.isFinite(pv.stage.last?.eyeY) && texts.some(t => t.includes("EyeLine")), JSON.stringify([pv.stage.last?.eyeY, texts, pv.view?.eye ?? null]));
      ss.value = was; ss.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise(r => setTimeout(r, 120)); await frames(2);
    }
    wcv.dispatchEvent(new PointerEvent("pointermove", { ...down, clientX: down.clientX + 3, altKey: true }));
    check("snap: Alt drags freely", Math.abs(Number(sOx.value) - round3(3 * k / w)) < 1e-3 && !pv.stage.guides, `${sOx.value} want ${round3(3 * k / w)} k ${k} w ${w}`);
    await frames(2);
    check("snap: dragging draws drafts", pv.stage.draws.draft > drafts && wcv.width <= PW.DRAFT_MAX + 1, `${pv.stage.draws.draft} ${wcv.width}`);
    wcv.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 1 }));
    await new Promise(r => setTimeout(r, 220)); await frames(2);
    check("snap: the full card once the drag ends", !pv.stage.dragging && wcv.width > PW.DRAFT_MAX && !pv.stage.guides, wcv.width);
    // 0.21.0: a picture of the window's card with its marks (test/out/preview-marks.png), to look at.
    {
      const svg = winEl.querySelector(".pwm-pv-dims"), W = Math.round(wcv.clientWidth), H = Math.round(wcv.clientHeight);
      const comp = document.createElement("canvas"); comp.width = W; comp.height = H;
      const g2 = comp.getContext("2d"); g2.drawImage(wcv, 0, 0, W, H);
      const xml = new XMLSerializer().serializeToString(svg).replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg" style="font-family:sans-serif"');
      const im = new Image(); im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
      try { await im.decode(); g2.drawImage(im, 0, 0); } catch { /* the card alone */ }
      out.shots["preview-marks"] = comp.toDataURL();
    }
    // Keys: Right nudges 0.5 ft along the 20 ft wall; Shift a square (5 ft); ] turns 1°, Shift 15°.
    sOx.value = ""; sOx.dispatchEvent(new Event("input", { bubbles: true }));
    wcv.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    check("keys: Right nudges Offset 0.5 ft", Number(sOx.value) === 0.025, sOx.value);
    wcv.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, bubbles: true, cancelable: true }));
    check("keys: Shift + Right a grid square", Number(sOx.value) === 0.275, sOx.value);
    const rot = form.querySelector('[name="flags.penumbra-wall-murals.mural.rotation"]');
    wcv.dispatchEvent(new KeyboardEvent("keydown", { key: "]", bubbles: true, cancelable: true }));
    wcv.dispatchEvent(new KeyboardEvent("keydown", { key: "}", shiftKey: true, bubbles: true, cancelable: true }));
    check("keys: ] turns 1°, Shift 15° (onto the next 15)", Number(rot.value) === 15, rot.value);
    // Scroll with Snap lands on 1 as Scale passes it.
    const sy = form.querySelector('[name="flags.penumbra-wall-murals.mural.scaleY"]');
    sx.value = "0.97"; sy.value = "0.97"; sx.dispatchEvent(new Event("input", { bubbles: true }));
    wcv.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100 }));
    check("snap: scrolling past Scale 1 lands on it", sx.value === "1" && sy.value === "1", `${sx.value} ${sy.value}`);
    wcv.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100, shiftKey: true }));
    check("snap: Shift + scroll turns onto the next 15°", Number(rot.value) === 30, rot.value);
    check("snap: the pure helpers", PW._test.snapAxis(0.31, 0.2, false, 0.02, ["m", "s", "e"])?.label === "e" && PW._test.snapAxis(0.1, 0.2, false, 0.02, ["m", "s", "e"]) === null && PW._test.snapAxis(-0.29, 0.2, true, 0.02, ["m", "s", "e"]) === null && PW._test.turn(178, 5, false) === -177);
    for (const k of ["offsetX", "rotation", "scaleX", "scaleY"]) { const e = form.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`); e.value = ""; e.dispatchEvent(new Event("input", { bubbles: true })); }
    await frames(2);
  }
  // Following: another wall's sheet takes the window; pinned, it stays; the pinned sheet closing moves it on.
  {
    const other = { id: "w9", c: [0, 0, 200, 0], light: 0, flags: { "penumbra-wall-murals": { mural: { image, enabled: true } } } };
    const f9 = document.createElement("form"); f9.innerHTML = `<footer class="form-footer"></footer>`; document.body.append(f9);
    const app9 = { document: other, setPosition() {} };
    Hooks.callAll("renderWallConfig", app9, f9);
    await frames(2);
    check("follow: another wall's sheet opened, the window shows it", pv.ctl === CC._test.controls.get(app9) && winEl.querySelector(".pwm-pv-follow").textContent.includes("PreviewFollowing"));
    form.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    await frames(1);
    check("follow: clicking into the first sheet takes it back", pv.ctl === CC._test.controls.get(sheetApp));
    winEl.querySelector('[data-pwm-pv="pin"]').click();
    await frames(1);
    f9.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    await frames(1);
    check("follow: pinned, it stays on its wall", pv.pinned && pv.ctl === CC._test.controls.get(sheetApp) && winEl.querySelector(".pwm-pv-follow").textContent.includes("PreviewPinned"));
    check("follow: the sheet's card doesn't play while the window shows its wall", PW.previewTarget() === CC._test.controls.get(sheetApp));
    // A re-render (v14 replaces the form's content; the form stays): the same controller, each edit handled once.
    const ctl1 = CC._test.controls.get(sheetApp);
    form.querySelector("fieldset.pwm-mural").remove();
    Hooks.callAll("renderWallConfig", sheetApp, form);
    await frames(2);
    const e0 = ctl1.edits;
    const op1 = form.querySelector('[name="flags.penumbra-wall-murals.mural.alphaGain"]');
    op1.value = "0.8"; op1.dispatchEvent(new Event("input", { bubbles: true }));
    check("re-render: the same controller, the window still on it, an edit handled once", CC._test.controls.get(sheetApp) === ctl1 && pv.ctl === ctl1 && ctl1.edits === e0 + 1, `${ctl1.edits - e0}`);
    await frames(2);
    check("re-render: the window's fields bound to the new section", winEl.querySelector('.pwm-pv-panel [name="flags.penumbra-wall-murals.mural.alphaGain"]').value === "0.8");
    op1.value = ""; op1.dispatchEvent(new Event("input", { bubbles: true }));
    await frames(2);
    Hooks.callAll("closeWallConfig", app9); f9.remove();
    await frames(1);
    check("follow: another sheet closing leaves the pinned window be", pv.pinned && pv.ctl === ctl1);
  }

  // Live preview: a change shows on the canvas before saving; closing puts the wall's own values back.
  const frame = () => new Promise(r => requestAnimationFrame(() => r()));
  const before = M._test.stats.draws;
  const op = form.querySelector('[name="flags.penumbra-wall-murals.mural.alphaGain"]');
  op.value = "0.5"; op.dispatchEvent(new Event("input", { bubbles: true }));
  const sc = form.querySelector('[name="flags.penumbra-wall-murals.mural.scaleX"]');
  sc.value = "-0.5"; sc.dispatchEvent(new Event("input", { bubbles: true }));
  // (0.6.0: Scale is about the middle; this Offset puts the tiles where they were before.)
  const ox = form.querySelector('[name="flags.penumbra-wall-murals.mural.offsetX"]');
  ox.value = "-0.25"; ox.dispatchEvent(new Event("input", { bubbles: true }));
  form.querySelector('[name="flags.penumbra-wall-murals.mural.tile"]').value = "repeat";
  form.querySelector('[name="flags.penumbra-wall-murals.mural.tile"]').dispatchEvent(new Event("change", { bubbles: true }));
  await frame(); await frame();
  M.flush();
  const live = M._test.currentMurals().find(e => e.id === "w1")?.mural.look;
  check("live: the sheet's values used", live?.alphaGain === 0.5 && live?.scaleX === -0.5 && live?.tile === "repeat", JSON.stringify(live));
  check("live: masks redrawn", M._test.stats.draws > before);
  check("live: Gain 0.5 lets half through", Math.abs(at(lamp, 560, 540)[0] - 128) <= 6, at(lamp, 560, 540));
  check("live: nothing saved", mural.flags["penumbra-wall-murals"].mural.alphaGain === undefined);
  Hooks.callAll("closeWallConfig", sheetApp);
  M.flush();
  await new Promise(r => requestAnimationFrame(r));
  // 0.75.0 (the user: a wait the first time a wall becomes a mural): a sheet opened on a wall with no mural gets the
  // default image ready at both sizes, in idle time; diagnose reports the first draw and each image's times.
  {
    const plainDoc = { id: "plain75", c: [0, 0, 100, 0], flags: {} }, f75 = document.createElement("form");
    const ids = () => [...M._test.images.keys()].filter(k => k.startsWith("modules/penumbra-wall-murals/assets/stained-glass.webp|"));
    const had = ids().length;
    Hooks.callAll("renderWallConfig", { document: plainDoc, setPosition: () => {} }, f75);
    for (let i = 0; i < 40 && ids().length < 2; i++) await new Promise(r => setTimeout(r, 50));
    check("0.75 sheet on a plain wall: the default image readied at both sizes", ids().length >= Math.min(2, had + 2) && ids().some(k => k.endsWith("|1024")), JSON.stringify(ids()));
    Hooks.callAll("closeWallConfig", { document: plainDoc }); f75.remove();
    const dg = game.modules.get("penumbra-wall-murals").api.diagnose();
    check("0.75 diagnose: first draw and image times", dg.firstDraw && "warm" in dg.firstDraw && "firstPaintMs" in dg.firstDraw && dg.images.every(i => "loadMs" in i && "prepMs" in i), JSON.stringify(dg.firstDraw));
  }
  check("closed: the window stays, with no wall (and unpinned)", PW.previewWindow()?.rendered && !PW.previewWindow().ctl && !PW.previewWindow().pinned && !!document.querySelector(".pwm-preview-app .pwm-pv-empty"));
  await PW.previewWindow().close();
  check("closed: the window's place and size remembered", !!localStorage.getItem("penumbra-wall-murals.preview.position") && !PW.previewWindow());
  check("closed: the wall's own values again", M._test.currentMurals().find(e => e.id === "w1")?.mural.look.alphaGain === 1 && at(lamp, 560, 540)[0] < 10);

  // ---- Quality ----
  check("quality: Auto without a Performance Mode is Medium (3)", M.qualityLevel() === 3 && game.modules.get("penumbra-wall-murals").api.quality().from === "this module");
  game.settings.set("penumbra-wall-murals", "quality", "1");
  Hooks.callAll("clientSettingChanged", "core.performanceMode");
  M.flush();
  await new Promise(r => setTimeout(r, 60)); M.flush();
  const q1 = M._test.stateOf(lamp);
  check("quality 1: coarser masks (4 px texels at least)", q1.layout.texel >= 4, q1.layout.texel);
  check("quality 1: a 256 px image copy", [...M._test.images.values()].some(e => e.src === image && e.max === 256));
  // Penumbra running: its Quality decides.
  game.settings.settings = new Map([["penumbra.general.quality", {}]]);
  settings["general.quality"] = "5";
  check("quality: Penumbra's setting decides when it runs", M.qualityLevel() === 5 && game.modules.get("penumbra-wall-murals").api.quality().from === "penumbra");
  Hooks.callAll("penumbraQuality", 5);
  M.flush(); await new Promise(r => setTimeout(r, 60)); M.flush();
  check("quality 5: finest masks", M._test.stateOf(lamp).layout.texel <= 2, M._test.stateOf(lamp).layout.texel);
  game.settings.settings = undefined; game.settings.set("penumbra-wall-murals", "quality", "auto");
  Hooks.callAll("clientSettingChanged", "core.performanceMode"); M.flush();

  // ---- Sway (as Penumbra's motions: the API writes the flag; each client leans it from its clock) ----
  const api = game.modules.get("penumbra-wall-murals").api;
  mural.update = async changes => {
    for (const [k, v] of Object.entries(changes)) { const ks = k.split("."); let o = mural; for (const x of ks.slice(0, -1)) o = (o[x] ??= {}); o[ks.at(-1)] = v; }
    Hooks.callAll("updateWall", mural, changes);
  };
  await api.motion.start(mural, "sway", { amount: 2, period: 1, gust: 0 });
  check("sway: started (flag with epoch)", mural.flags["penumbra-wall-murals"].motion.sway.amount === 2 && mural.flags["penumbra-wall-murals"].motion.sway.epoch > 0);
  M.flush();
  check("sway: ticker on", !!M._test.run.ticker);
  const e0 = M._test.currentMurals().find(e => e.id === "w1");
  const draws0 = M._test.stats.draws;
  let leans = new Set();
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 140));
    M._test.run.last = 0; M._test.swayTick(); M.flush();
    leans.add(e0.mural.sway.toFixed(4));
  }
  check("sway: the lean moves (2 ft at most, a share of the 20 ft wall)", leans.size >= 3 && [...leans].every(v => Math.abs(Number(v)) <= 0.1 + 1e-6), [...leans].join(" "));
  check("sway: the lamp's mask redrawn as it moves", M._test.stats.draws >= draws0 + 3, `${draws0} → ${M._test.stats.draws}`);
  check("sway: lights out of reach untouched", !M._test.stateOf(far)?.swaying);
  await api.motion.stop(mural, "sway");
  M.flush();
  check("sway: stopped, ticker off", !M._test.run.ticker && !M._test.currentMurals().find(e => e.id === "w1").sway);

  // ---- Doors (0.5.0) ----
  const door = { id: "d1", c: [300, 600, 500, 600], door: 1, ds: 0, light: 0, animation: { texture: image },
    flags: { "penumbra-wall-murals": { mural: { image: "@door" } }, "wall-height": { bottom: 0, top: 8 } } };
  walls.push({ document: door });
  window.CONST.WALL_DOOR_STATES = { CLOSED: 0, OPEN: 1, LOCKED: 2 };
  Hooks.callAll("createWall", door);
  M.flush();
  const doorMurals = () => M._test.currentMurals().filter(e => e.wall === "d1");
  check("door: @door uses the door's own image", M.imageSrc(door) === image && doorMurals().length === 1);
  check("door, closed (no Slow Doors): casts along the wall", JSON.stringify([doorMurals()[0].mural.ax, doorMurals()[0].mural.bx, doorMurals()[0].mural.u0, doorMurals()[0].mural.u1]) === "[300,500,0,1]");
  // Open, no Slow Doors (0.6.0): core's leaf where it stands open (Slow Doors 1.44.1's coreDoorLeaves).
  const seg = e => [e.mural.ax, e.mural.ay, e.mural.bx, e.mural.by].map(v => Math.round(v));
  door.ds = 1; Hooks.callAll("updateWall", door, { ds: 1 }); M.flush();
  check("door, open swing (no Slow Doors): the leaf swung 90° about its hinge", doorMurals().length === 1 && seg(doorMurals()[0]).join() === "300,600,300,800", doorMurals().map(seg).join(" | "));
  door.animation = { texture: image, type: "swing", double: true };
  Hooks.callAll("updateWall", door, { animation: door.animation }); M.flush();
  check("door, open double swing: two leaves, each its half", doorMurals().length === 2 && doorMurals()[0].mural.u1 === 0.5 && seg(doorMurals()[0]).join() === "300,600,300,700" && seg(doorMurals()[1]).join() === "500,700,500,600", doorMurals().map(seg).join(" | "));
  door.animation = { texture: image, type: "slide" };
  Hooks.callAll("updateWall", door, { animation: door.animation }); M.flush();
  check("door, open slide: slid into the wall, nothing", doorMurals().length === 0);
  door.animation = { texture: image, type: "ascend" };
  Hooks.callAll("updateWall", door, { animation: door.animation }); M.flush();
  check("door, open ascend: raised by its height into the lintel, nothing", doorMurals().length === 0);
  door.ds = 0; Hooks.callAll("updateWall", door, { ds: 0 }); M.flush();
  check("door, shut ascend: along the wall", doorMurals().length === 1 && seg(doorMurals()[0]).join() === "300,600,500,600");
  door.animation = { texture: image, type: "slide" };
  door.ds = 1; Hooks.callAll("updateWall", door, { ds: 1 }); M.flush();
  door.animation = { texture: image };
  door.ds = 0; Hooks.callAll("updateWall", door, { ds: 0 }); M.flush();
  check("door, shut again: the whole door", doorMurals().length === 1 && doorMurals()[0].mural.u0 === 0 && doorMurals()[0].mural.u1 === 1);
  // Slow Doors holding it: a double door swinging.
  let answer = null;
  mods["slow-doors"] = { active: true, api: { doorPieces: d => (d.id === "d1" ? answer : null) } };
  answer = { state: "moving", open: 0.5, pieces: [
    { segment: [300, 600, 330, 670], u: [0, 0.5] },
    { segment: [500, 600, 470, 670], u: [0.5, 1], bottom: 1, top: 6 },
    { segment: [400, 600, 400, 640], u: null }
  ] };
  Hooks.callAll("slowDoors.edgesChanged", door);
  M.flush();
  const ps = doorMurals();
  check("Slow Doors: one mural per leaf, each its slice", ps.length === 2 && ps[0].mural.u0 === 0 && ps[0].mural.u1 === 0.5 && ps[1].mural.u0 === 0.5 && ps[1].mural.u1 === 1, JSON.stringify(ps.map(e => [e.mural.u0, e.mural.u1])));
  check("Slow Doors: a piece with u null casts nothing", !ps.some(e => e.mural.ax === 400));
  check("Slow Doors: a leaf's own bottom / top", ps[1].mural.bottom === 20 && ps[1].mural.top === 120 && ps[0].mural.top === 160, JSON.stringify(ps.map(e => [e.mural.bottom, e.mural.top])));
  check("Slow Doors: pieces cast within the wall's height", ps.every(e => e.mural.castBottom >= 0 && e.mural.castTop <= 160));
  check("Slow Doors: the lamp's mask has the door", M._test.stateOf(lamp).walls.has("d1"));
  // Ascend (Slow Doors 1.43.0): the leaf shifted up by open × Door Height, past the wall's 8 ft top.
  answer = { state: "moving", open: 0.4, pieces: [{ segment: [300, 600, 500, 600], u: [0, 1], bottom: 3, top: 11 }] };
  Hooks.callAll("slowDoors.edgesChanged", door); M.flush();
  const up = doorMurals()[0]?.mural;
  check("Ascend: the image stays on the leaf (3–11 ft), only 3–8 ft casts", up && up.bottom === 60 && up.top === 220 && up.castBottom === 60 && up.castTop === 160, up && JSON.stringify([up.bottom, up.top, up.castBottom, up.castTop]));
  answer = { state: "moving", open: 1, pieces: [{ segment: [300, 600, 500, 600], u: [0, 1], bottom: 8.5, top: 16.5 }] };
  Hooks.callAll("slowDoors.edgesChanged", door); M.flush();
  check("Ascend: a leaf wholly in the lintel casts nothing", doorMurals().length === 0);
  // 0.39.0 (the user: motions froze after a door moved): a spinning door mural, open with nothing casting (the
  // motion ticker stops), then shut again: its motions start again by themselves.
  {
    const keep = door.flags["penumbra-wall-murals"].mural.spin;
    door.flags["penumbra-wall-murals"].mural.spin = 30;
    Hooks.callAll("updateWall", door, { flags: { "penumbra-wall-murals": { mural: { spin: 30 } } } }); M.flush();
    M._test.run.last = 0; M._test.swayTick();
    const stopped = !M._test.run.ticker;
    answer = { state: "moving", open: 0.5, pieces: [{ segment: [300, 600, 500, 600], u: [0, 1] }] };
    Hooks.callAll("slowDoors.edgesChanged", door); M.flush();
    check("0.39 door: motions run again once the door has pieces (no knob touched)", stopped && !!M._test.run.ticker, `stopped ${stopped} ticker ${!!M._test.run.ticker}`);
    door.flags["penumbra-wall-murals"].mural.spin = keep;
    Hooks.callAll("updateWall", door, { flags: { "penumbra-wall-murals": { mural: { spin: keep } } } }); M.flush();
    answer = { state: "moving", open: 1, pieces: [{ segment: [300, 600, 500, 600], u: [0, 1], bottom: 8.5, top: 16.5 }] };
    Hooks.callAll("slowDoors.edgesChanged", door); M.flush();
  }
  check("edgesChanged: lights near the door redraw, far ones don't", M._test.nearDoor(lamp, door) && !M._test.nearDoor(far, door));
  // Fully open: the leaf still stands, swung to its open place, and casts from there.
  answer = { state: "open", open: 1, pieces: [{ segment: [300, 600, 300, 800], u: [0, 1] }] };
  Hooks.callAll("slowDoors.edgesChanged", door); M.flush();
  const swung = doorMurals();
  check("Slow Doors: a fully open leaf still casts, from where it swung to", swung.length === 1 && swung[0].mural.bx === 300 && swung[0].mural.by === 800, JSON.stringify(swung.map(e => [e.mural.ax, e.mural.ay, e.mural.bx, e.mural.by])));
  // 0.9.0: the doorway (Slow Doors' Door Bottom / Top): the image on it, the wall round it solid (Fill, solid on doors).
  answer = { state: "closed", open: 0, live: false, doorway: { bottom: 0, top: 6 }, pieces: [{ segment: [300, 600, 500, 600], u: [0, 1] }] };
  Hooks.callAll("slowDoors.edgesChanged", door); M.flush();
  let dm = M._test.currentMurals().filter(e => e.wall === "d1");
  const leaf = dm.find(e => e.id === "d1#0")?.mural, above = dm.find(e => e.id === "d1#above")?.mural;
  check("doorway: the leaf's image on the doorway (0–6 ft), not the wall (0–8 ft)", leaf && leaf.bottom === 0 && leaf.top === 120 && leaf.castTop === 120, leaf && JSON.stringify([leaf.bottom, leaf.top, leaf.castTop]));
  check("doorway: the wall above it a solid stretch (6–8 ft), Fill solid by default on doors", above?.solid === true && above.bottom === 120 && above.top === 160 && above.look.fillOpacity === 1 && !dm.some(e => e.id === "d1#below"));
  // 0.12.0: shut, the leaf and the wall above lie on one line: one group (added up, no strip of light at the seam).
  const gLeaf = dm.find(e => e.id === "d1#0"), gAbove = dm.find(e => e.id === "d1#above");
  check("seam: a shut leaf and the wall above share a line group", !!gLeaf?.group && gLeaf.group === gAbove?.group, JSON.stringify([gLeaf?.group, gAbove?.group]));
  // The same band moving (no piece heights) as at rest: no jump as the door settles.
  answer = { state: "moving", open: 0.3, live: true, doorway: { bottom: 0, top: 6 }, pieces: [{ segment: [300, 600, 340, 680], u: [0, 1] }] };
  Hooks.callAll("slowDoors.edgesChanged", door); M.flush();
  const moving = M._test.currentMurals().find(e => e.id === "d1#0")?.mural;
  check("doorway: moving, the same band (no jump)", moving && moving.bottom === leaf.bottom && moving.top === leaf.top);
  const swingG = M._test.currentMurals().filter(e => e.wall === "d1");
  check("seam: a swinging leaf is in no group (it stands off the line)", swingG.every(e => !e.group), JSON.stringify(swingG.map(e => e.group ?? null)));
  // A Fill set on the door is used for the wall round it.
  door.flags["penumbra-wall-murals"].mural.fillOpacity = 0.4;
  Hooks.callAll("updateWall", door, { flags: door.flags }); M.flush();
  check("doorway: the door's own Fill for the wall round it", M._test.currentMurals().find(e => e.id === "d1#above")?.mural.look.fillOpacity === 0.4);
  delete door.flags["penumbra-wall-murals"].mural.fillOpacity;
  answer = { state: "open", open: 1, live: false, pieces: [{ segment: [500, 600, 500, 600.01], u: [1, 1] }] };
  Hooks.callAll("slowDoors.edgesChanged", door); M.flush();
  check("Slow Doors: a leaf slid into the wall (empty u) casts nothing", doorMurals().length === 0);
  answer = { state: "open", open: 1, pieces: [] };
  Hooks.callAll("slowDoors.edgesChanged", door); M.flush();
  check("Slow Doors: destroyed (no pieces), nothing cast", doorMurals().length === 0);
  answer = null;
  Hooks.callAll("slowDoors.edgesChanged", door); M.flush();
  check("Slow Doors returning null: Foundry's door state (closed: the whole door)", doorMurals().length === 1 && doorMurals()[0].mural.u1 === 1);
  delete mods["slow-doors"];
  // Slow Doors' glass takeover. 0.19.0 (no Glass box): the mural lets light through somewhere (its picture after the
  // alpha grade, or a see-through Fill round it).
  const tints = (mural, img = image) => M.tintsLight({ id: "t", animation: { texture: img }, flags: { "penumbra-wall-murals": { mural: { image: "@door", ...mural } } } });
  const sc2 = document.createElement("canvas"); sc2.width = 8; sc2.height = 8;
  { const g = sc2.getContext("2d"); g.fillStyle = "#402010"; g.fillRect(0, 0, 8, 8); }
  const solidImg = sc2.toDataURL("image/png");
  tints({}, solidImg);
  await new Promise(r => setTimeout(r, 300));
  check("tintsLight: a picture with clear parts lets light through", tints({}) === true);
  check("tintsLight: a fully solid picture (a painting) doesn't", tints({}, solidImg) === false);
  check("tintsLight: the painting with Gain lowered does", tints({ alphaGain: 0.5 }, solidImg) === true);
  check("tintsLight: Invert makes the painting clear", tints({ alphaInvert: true }, solidImg) === true);
  check("tintsLight: Lift 1 makes the holes solid", tints({ alphaLift: 1 }) === false);
  check("tintsLight: the painting framed by a see-through Fill does", tints({ scaleX: 0.5 }, solidImg) === true && tints({ scaleX: 0.5, fillOpacity: 1 }, solidImg) === false);
  check("tintsLight: the mural off, no", M.tintsLight({ id: "t", flags: { "penumbra-wall-murals": { mural: { image: "x.png", enabled: false } } } }) === false);
  check("tintsLight: no image, no", M.tintsLight({ id: "t", flags: { "penumbra-wall-murals": { mural: { image: "" } } } }) === false);
  // The sheet on a door: the door-image button.
  const dform = document.createElement("form");
  dform.innerHTML = `<footer class="form-footer"></footer>`;
  document.body.append(dform);
  const dapp = { document: { ...door, flags: { "penumbra-wall-murals": { mural: { image: "" } } } } };
  Hooks.callAll("renderWallConfig", dapp, dform);
  dform.querySelector(".pwm-door-image")?.click();
  check("sheet: picking an image for a wall with none turns its mural on", dform.querySelector(".pwm-legend-toggle")?.checked === true);
  check("sheet on a door: the door-image button puts @door", dform.querySelector('[name="flags.penumbra-wall-murals.mural.image"]').value === "@door");
  check("sheet on a door: Turn to face each light locked", dform.querySelector(".pwm-face")?.disabled === true);
  check("sheet on a door: Fill Opacity shows 1 (solid by default; the plain field's placeholder here)", (el => Number(el?.value || el?.placeholder) === 1)(dform.querySelector('[name="flags.penumbra-wall-murals.mural.fillOpacity"]')));
  Hooks.callAll("closeWallConfig", dapp);
  // 0.13.1: an edit just before closing: its preview (due next frame) doesn't land after the close and stick.
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  check("sheet: an edit's preview doesn't outlive the sheet", !M._test.previews.has("d1"));

  // Each flush draws within a 4 ms budget: flush until every light is drawn.
  const flushAll = () => { for (let i = 0; i < 12; i++) M.flush(); };
  // ---- 0.8.0: turning to face the light, height from the image, the cost guard, copy / paste ----
  {
    const card = wallDoc("f1", [1100, 700, 1300, 700], { "penumbra-wall-murals": { mural: { image, blend: 2 } }, "wall-height": { bottom: 0, top: 10 } });
    walls.push({ document: card });
    Hooks.callAll("createWall", card);
    const side = make("side", { x: 1700, y: 700, dim: 900, elevation: 15 }, { document: { documentName: "AmbientLight", elevation: 15 } });
    flushAll();
    check("face off: a lamp edge on to the card, no shadow behind it", at(side, 1000, 700)[0] > 245, at(side, 1000, 700));
    card.flags["penumbra-wall-murals"].mural.face = true;
    Hooks.callAll("updateWall", card, { flags: card.flags }); flushAll();
    check("face on: turned to the lamp, its shadow behind it", at(side, 1000, 700)[0] < 30, at(side, 1000, 700));
    const e = () => M._test.currentMurals().find(x => x.id === "f1");
    check("face: the wall itself stays as it is (each light turns its own copy)", e().face === true && e().mural.ay === 700 && e().mural.by === 700);
    // Height from the image: the mock image is 2 : 1, the card 200 px (10 ft) long: 5 ft tall, whatever its Wall Height.
    card.flags["penumbra-wall-murals"].mural.heightFromImage = true;
    Hooks.callAll("updateWall", card, { flags: card.flags }); flushAll();
    check("height from image: 10 ft long, a 2 : 1 image, 5 ft tall", Math.abs(e().mural.top - 100) < 1e-6 && e().mural.bottom === 0, e().mural.top);
    // The cost guard (0.9.0): always full Quality; while changing, at most one draw per motionMs, the last one later.
    M._test.pacing.on = true;
    game.modules.get("penumbra-wall-murals").api.refresh(); flushAll();   // earlier steps settled first: the baseline is this test's own change only
    await new Promise(r => setTimeout(r, 120));
    const st = M._test.stateOf(side), draws0 = M._test.stats.draws, paced0 = M._test.stats.paced;
    side.data.x = 1690; game.modules.get("penumbra-wall-murals").api.refresh(); flushAll();
    const rect0 = Array.from(st.uvRect);
    side.data.x = 1680; game.modules.get("penumbra-wall-murals").api.refresh(); flushAll();
    check("cost guard: a second change within motionMs waits (paced), drawn once", M._test.stats.draws === draws0 + 1 && M._test.stats.paced > paced0, `${M._test.stats.draws - draws0} ${M._test.stats.paced - paced0}`);
    check("cost guard: meanwhile the last mask stays put in the world (its rect follows the light's square)", Math.abs(st.uvRect[0] - rect0[0]) > 1e-6);
    await new Promise(r => setTimeout(r, 160)); flushAll();
    check("cost guard: the last change drawn a moment later, at full Quality", M._test.stats.draws === draws0 + 2, `${M._test.stats.draws - draws0}`);
    M._test.pacing.on = false;
  }

  // ---- 0.11.0: placement after Slow Doors, the Penumbra hook, culling, the moving card, glassChanged ----
  {
    // 0.13.1 (the user): at the bottom of the wall's sections, under Wall Height, below Slow Doors, door or not.
    const sdForm = document.createElement("form");
    sdForm.innerHTML = `<fieldset class="core-restrictions"><select name="light"><option value="0">None</option><option value="20" selected>Normal</option></select></fieldset><fieldset class="core-door"><select name="door"><option value="0" selected>None</option><option value="1">Door</option></select></fieldset><fieldset class="wh"><input name="flags.wall-height.top"><input name="flags.wall-height.bottom"></fieldset><fieldset class="core-anim"><select name="animation.type"></select></fieldset><fieldset class="slow-doors-config-fieldset sd-section" hidden><legend>Slow Doors</legend></fieldset><fieldset class="tagger"></fieldset><footer class="form-footer"></footer>`;
    document.body.append(sdForm);
    Hooks.callAll("renderWallConfig", { document: { id: "sdw", door: 0, c: [0, 0, 100, 0], flags: {} } }, sdForm);
    const sec = sdForm.querySelector("fieldset.pwm-mural");
    check("place: Door Type None, still below Slow Doors' (hidden) section", sec?.previousElementSibling?.classList.contains("slow-doors-config-fieldset"), sec?.previousElementSibling?.className);
    const doorSel = sdForm.querySelector('select[name="door"]');
    doorSel.value = "1"; doorSel.dispatchEvent(new Event("change", { bubbles: true }));
    check("place: a door, the same place", sec.previousElementSibling?.classList.contains("slow-doors-config-fieldset"));
    // Slow Doors reorders (its section moved to the end, below ours): ours follows it back to the bottom.
    sdForm.querySelector(".tagger").before(sdForm.querySelector(".slow-doors-config-fieldset"));
    sdForm.querySelector(".tagger").after(sdForm.querySelector(".slow-doors-config-fieldset"));
    await new Promise(r => setTimeout(r, 20));
    check("place: Slow Doors moves, ours follows below it", sec.previousElementSibling?.classList.contains("slow-doors-config-fieldset"), sec.previousElementSibling?.className);
    const P = (await import("http://t/scripts/wall-sheet.js"))._test.placeSection;
    sdForm.querySelector(".slow-doors-config-fieldset").remove();
    check("place: without Slow Doors, after core's Door Animation", P(sdForm, sec) === "door-animation" && sec.previousElementSibling?.classList.contains("core-anim"));
    sdForm.querySelector(".core-anim").remove();
    check("place: no door animation, under Wall Height", P(sdForm, sec) === "wall-height" && sec.previousElementSibling?.classList.contains("wh"));
    sdForm.querySelector(".wh").remove(); sdForm.querySelector(".core-door").remove();
    check("place: a plain wall, after the restrictions", P(sdForm, sec) === "restrictions" && sec.previousElementSibling?.classList.contains("core-restrictions"));
    check("sheet: a new wall's mural starts off", sec.querySelector(".pwm-legend-toggle").checked === false && sec.classList.contains("pwm-off"));
    // 0.13.3: ticking Mural on a wall with no image fills the slot with the default stained glass.
    {
      const en = sec.querySelector(".pwm-legend-toggle"), im = sec.querySelector('[name="flags.penumbra-wall-murals.mural.image"]');
      en.checked = true; en.dispatchEvent(new Event("change", { bubbles: true }));
      check("sheet: ticking Mural with no image puts the default stained glass in", im?.value === "modules/penumbra-wall-murals/assets/stained-glass.webp", im?.value);
      im.value = "x.webp"; en.checked = false; en.dispatchEvent(new Event("change", { bubbles: true }));
      en.checked = true; en.dispatchEvent(new Event("change", { bubbles: true }));
      check("sheet: an image already there stays", im.value === "x.webp");
      im.value = ""; en.checked = false; en.dispatchEvent(new Event("change", { bubbles: true }));
    }
    sdForm.remove();

    // The Penumbra hook: the mask, its world rect and format; the hook fires when a light's mask is drawn.
    let told = 0;
    const onMask = () => told++;
    Hooks.on("penumbraWallMurals.maskChanged", onMask);
    const api = game.modules.get("penumbra-wall-murals").api;
    const m = api.shadowMaskFor(lamp);
    check("hook: shadowMaskFor gives the mask, its world rect and format", m && m.texture === M._test.stateOf(lamp).rt && m.rect.length === 4 && m.format === "penumbra-mural-v1", JSON.stringify(m && { r: Array.from(m.rect), f: m.format }));
    check("hook: no mask, null", api.shadowMaskFor({}) === null);
    mural.flags["penumbra-wall-murals"].mural.alphaGain = 0.4;
    Hooks.callAll("updateWall", mural, { flags: mural.flags }); flushAll();
    check("hook: maskChanged fires when a light's mask is drawn again", told > 0, told);
    delete mural.flags["penumbra-wall-murals"].mural.alphaGain;
    Hooks.callAll("updateWall", mural, { flags: mural.flags }); flushAll();
    Hooks.off("penumbraWallMurals.maskChanged", onMask);

    // Culling: an animated mural redraws only the lights whose shadows are on screen.
    const realApp = canvas.app;
    canvas.stage = { scale: { x: 1 }, pivot: { x: 500, y: 500 } };
    const viewApp = { ...realApp, renderer: { screen: { width: 400, height: 400 } } };
    canvas.app = viewApp;
    const v = M._test.viewRect();
    check("cull: the view in world px", v && Math.abs(v[0] - 260) < 1e-6 && Math.abs(v[2] - 480) < 1e-6, v);
    canvas.app = realApp;
    mural.flags["penumbra-wall-murals"].mural.spin = 20;
    Hooks.callAll("updateWall", mural, { flags: mural.flags }); flushAll();
    canvas.app = viewApp;
    canvas.stage.pivot = { x: 50000, y: 50000 };
    const c0 = M._test.stats.culled;
    M._test.run.last = 0; M._test.swayTick();
    check("cull: lights out of view skipped", M._test.stats.culled > c0, M._test.stats.culled - c0);
    canvas.stage.pivot = { x: 500, y: 500 };
    const c1 = M._test.stats.culled;
    M._test.run.last = 0; M._test.swayTick();
    check("cull: in view, redrawn", M._test.stats.culled === c1);
    // 0.17.1: a directional light's mask covers the view (snapped), not the scene; a pan draws it again.
    {
      const dirSrc = canvas.effects.lightSources.get("dir");
      canvas.app = { ...realApp, renderer: Object.create(realApp.renderer, { screen: { value: { width: 400, height: 400 } } }) };
      Hooks.callAll("canvasPan"); flushAll();
      const st = M._test.stateOf(dirSrc), r0 = st?.layout?.rect;
      check("directional: the mask within the view (snapped), not the whole scene", st?.on && r0[0] >= 256 && r0[0] + r0[2] <= 768 && r0[1] + r0[3] <= 768, String(r0));
      canvas.stage.pivot = { x: 505, y: 495 };   // within one snap step (64 px here)
      Hooks.callAll("canvasPan"); flushAll();
      check("directional: a small pan keeps the mask", String(M._test.stateOf(dirSrc).layout.rect) === String(r0), `${M._test.stateOf(dirSrc).layout.rect} ${M._test.viewRect(0.15)}`);
      canvas.stage.pivot = { x: 1800, y: 1300 };
      Hooks.callAll("canvasPan"); flushAll();
      check("directional: panned away from the murals, off", !M._test.stateOf(dirSrc).on);
      canvas.stage.pivot = { x: 500, y: 500 };
      Hooks.callAll("canvasPan"); flushAll();
      check("directional: back, on again", M._test.stateOf(dirSrc).on && String(M._test.stateOf(dirSrc).layout.rect) === String(r0));
      canvas.app = viewApp;
    }
    canvas.app = realApp; delete canvas.stage;
    delete mural.flags["penumbra-wall-murals"].mural.spin;
    Hooks.callAll("updateWall", mural, { flags: mural.flags }); flushAll();

    // The moving card: with Spin set, it changes from frame to frame; the film button pauses it.
    const mf = document.createElement("form");
    mf.innerHTML = `<footer class="form-footer"></footer>`;
    document.body.append(mf);
    const mdoc = { id: "mv", c: [0, 0, 200, 0], flags: { "penumbra-wall-murals": { mural: { image, spin: 90, blend: 3 } } } };
    Hooks.callAll("renderWallConfig", { document: mdoc }, mf);
    // 0.22.0: the kit's card plays only while it's in view.
    // (0.36.0: the card itself, as the Pattern group sits above it now.)
    (mf.querySelector(".pwm-pv-card-canvas") ?? mf).scrollIntoView();
    await new Promise(r => setTimeout(r, 80));
    const cv = mf.querySelector(".pwm-pv-card-canvas"), snap = () => cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data.join();
    const a = snap(); await new Promise(r => setTimeout(r, 250)); const b = snap();
    check("card: Spin plays on the card", a !== b && !mf.querySelector('[data-pwm-pv="play"]').hidden);
    mf.querySelector('[data-pwm-pv="play"]').click();
    // 0.22.0: the still card is drawn on the next frame.
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const c = snap(); await new Promise(r => setTimeout(r, 250));
    check("card: paused, still", c === snap());
    Hooks.callAll("closeWallConfig", null);
    mf.remove();

    // glassChanged: Slow Doors is told when the preview of a door's mural changes.
    let glass = 0;
    const onGlass = d => { if (d?.id === "d1") glass++; };
    Hooks.on("penumbraWallMurals.glassChanged", onGlass);
    M.setPreview("d1", { image, alphaGain: 1 }); M.setPreview("d1", { image, alphaGain: 0.5 });
    await new Promise(r => setTimeout(r, 150));
    check("glassChanged: a door's preview tells Slow Doors (once per 100 ms)", glass === 1, glass);
    M.setPreview("d1", null);
    Hooks.off("penumbraWallMurals.glassChanged", onGlass);
    check("tintsLight: takes the placeable too", game.modules.get("penumbra-wall-murals").api.tintsLight({ document: { id: "x", door: 1, flags: { "penumbra-wall-murals": { mural: { image } } } } }) === true);
    flushAll();
  }

  // ---- 0.32.0 (the user: an open Ascend / Descend / Slide door said "No light casts it yet") ----
  {
    const was = mods["slow-doors"];
    const d = { id: "od1", door: 1, ds: 1, c: [0, 0, 200, 0], flags: {} };
    mods["slow-doors"] = { active: true, api: { doorPieces: () => ({ state: "open", open: true, pieces: [] }) } };
    check("0.32 status: an open door is 'open', not 'no light' (when nothing casts)", M._test.doorOpenClear(d) === true);
    delete mods["slow-doors"];
    check("0.33 status: a core open door (Ascend, Descend, Slide) too", M._test.doorOpenClear(d) === true);
    mods["slow-doors"] = { active: true, api: { doorPieces: () => ({ state: "moving", live: true, pieces: [] }) } };
    check("0.34 status: a moving door (Slow Doors says so) is between answers", M._test.doorMoving({ ...d, ds: 0 }) === true);
    delete mods["slow-doors"];
    check("0.34 status: a shut door that hasn't moved lately: not moving", M._test.doorMoving({ ...d, id: "od2", ds: 0 }) === false);
    Hooks.callAll("updateWall", { ...d, id: "od3", ds: 0 }, { ds: 0 });
    check("0.34 status: a core door just shut: moving for a moment", M._test.doorMoving({ ...d, id: "od3", ds: 0 }) === true);
    check("0.32 status: a shut door or a plain wall: as before", M._test.doorOpenClear({ ...d, ds: 0 }) === false && M._test.doorOpenClear({ ...d, door: 0 }) === false);
    if (was) mods["slow-doors"] = was; else delete mods["slow-doors"];
  }

  // ---- 0.26.0 (the user): Fit "Wall height from image" sets Wall Top (greyed, with a note), kept as the wall changes ----
  {
    const fh = document.createElement("form");
    fh.innerHTML = `<div class="form-group"><input type="number" name="flags.wall-height.top" value="5"></div><div class="form-group"><input type="number" name="flags.wall-height.bottom" value="2"></div><footer class="form-footer"></footer>`;
    document.body.append(fh);
    // A 400 px (20 ft) wall, the 64 × 32 image: 10 ft tall, so Wall Top 2 + 10.
    const hdoc = { id: "hfi", c: [0, 0, 400, 0], flags: { "penumbra-wall-murals": { mural: { image, blend: 3, fit: "height" } }, "wall-height": { bottom: 2, top: 5 } } };
    const happ = { document: hdoc };
    Hooks.callAll("renderWallConfig", happ, fh);
    await new Promise(r => setTimeout(r, 80)); await new Promise(r => requestAnimationFrame(r));
    const top = fh.querySelector('[name="flags.wall-height.top"]'), grp = top.closest(".form-group");
    // 0.30.0 (the user: writing Wall Top live made Wall Height's sliders chunky and stuck): the row disabled, its value left.
    check("0.30 sheet: Wall height from image leaves Wall Top's value alone", top.value === "5", top.value);
    check("0.30 sheet: Wall Top disabled and greyed, with a warning under it", top.disabled && grp.classList.contains("pwm-top-locked") && fh.querySelectorAll(".pwm-top-note").length === 1 && fh.querySelector(".pwm-top-note").textContent.includes("TopLocked"), grp.outerHTML.slice(0, 200));
    const bot = fh.querySelector('[name="flags.wall-height.bottom"]');
    bot.value = "-4"; bot.dispatchEvent(new Event("input", { bubbles: true }));
    check("0.30 sheet: Wall Bottom moves freely (below zero too), Wall Top untouched", top.value === "5" && !bot.disabled && bot.value === "-4", `${top.value} ${bot.value}`);
    const fitSel = fh.querySelector('[name="flags.penumbra-wall-murals.mural.fit"]');
    fitSel.value = "stretch"; fitSel.dispatchEvent(new Event("change", { bubbles: true }));
    check("0.30 sheet: another Fit, Wall Top the user's again", !top.disabled && !grp.classList.contains("pwm-top-locked") && !fh.querySelector(".pwm-top-note"));
    fitSel.value = "height"; fitSel.dispatchEvent(new Event("change", { bubbles: true }));
    top.disabled = false;   // a disabled field Wall Height had of its own stays so
    fitSel.value = "stretch"; fitSel.dispatchEvent(new Event("change", { bubbles: true }));
    check("0.30 sheet: on and off again, as it was", !top.disabled);
    Hooks.callAll("closeWallConfig", happ);
    fh.remove();
    // The canvas: the GM's client writes Wall Height's flag, and again when the wall is dragged longer.
    const ups = [];
    hdoc.update = u => { ups.push(u); hdoc.flags["wall-height"].top = u["flags.wall-height.top"]; return Promise.resolve(hdoc); };
    mods["wall-height"] = { active: true };
    M._test.syncImageTop(hdoc);
    check("0.26 canvas: Wall Top written from the image", ups.length === 1 && ups[0]["flags.wall-height.top"] === 12, JSON.stringify(ups));
    hdoc.c = [0, 0, 600, 0];
    Hooks.callAll("updateWall", hdoc, { c: hdoc.c });
    check("0.26 canvas: the wall made longer, Wall Top follows", ups.length === 2 && ups[1]["flags.wall-height.top"] === 17, JSON.stringify(ups));
    Hooks.callAll("updateWall", hdoc, { flags: { "wall-height": { top: 17 } } });
    check("0.26 canvas: its own write comes back as no change (no loop)", ups.length === 2, ups.length);
    game.user.isGM = false; hdoc.c = [0, 0, 800, 0]; Hooks.callAll("updateWall", hdoc, { c: hdoc.c });
    check("0.26 canvas: a player's client writes nothing", ups.length === 2, ups.length);
    game.user.isGM = true;
    hdoc.flags["penumbra-wall-murals"].mural.fit = "stretch"; M._test.syncImageTop(hdoc);
    check("0.26 canvas: another Fit leaves Wall Top alone", ups.length === 2, ups.length);
    delete mods["wall-height"];
  }

  // ---- 0.10.0: the card follows the wall's heights at once; a warning for a wall with no top; glassOf ----
  {
    const fw = document.createElement("form");
    fw.innerHTML = `<input type="number" name="flags.wall-height.top" value="10"><footer class="form-footer"></footer>`;
    document.body.append(fw);
    const wapp = { document: { id: "hw", c: [0, 0, 400, 0], flags: { "penumbra-wall-murals": { mural: { image, blend: 3 } }, "wall-height": { top: 10 } } } };
    Hooks.callAll("renderWallConfig", wapp, fw);
    await new Promise(r => setTimeout(r, 50)); await new Promise(r => requestAnimationFrame(r));
    const cv = fw.querySelector(".pwm-pv-card-canvas"), h10 = cv.height;
    check("card: a 10 ft wall leaves the box's top empty", [...cv.getContext("2d").getImageData(20, 60, 1, 1).data.slice(0, 3)].every(v => v < 5));
    const topField = fw.querySelector('[name="flags.wall-height.top"]');
    topField.value = "20"; topField.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    // 0.10.2: the box stays put; the wall in it grows (a point above the 10 ft top is now on the wall).
    const px2 = (x, y) => [...cv.getContext("2d").getImageData(x, y, 1, 1).data.slice(0, 3)];
    check("card: a Wall Height change shows at once (the box fixed, the wall taller in it)", cv.height === h10 && px2(20, 60).some(v => v > 30) && fw.querySelector(".pwm-pv-card-size").textContent.startsWith("20 × 20"), `${h10} → ${cv.height} ${px2(20, 60)} ${fw.querySelector(".pwm-pv-card-size").textContent}`);
    check("card: no warning while the wall has a top", fw.querySelector(".pwm-pv-card-note").hidden === true);
    topField.value = ""; topField.dispatchEvent(new Event("input", { bubbles: true }));
    wapp.document.flags["wall-height"] = {};
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    check("card: a wall with no top is warned about", fw.querySelector(".pwm-pv-card-note").hidden === false && /no top|WallEndless/.test(fw.querySelector(".pwm-pv-card-note").textContent), fw.querySelector(".pwm-pv-card-note").textContent);
    Hooks.callAll("closeWallConfig", wapp);
    // 0.10.1: a field that hasn't changed since the sheet opened is a stand-in; the saved heights win (the user saw
    // the card stay at 9 ft with the wall saved at 30 ft). A save shows at once (updateWall).
    {
      const fs = document.createElement("form");
      fs.innerHTML = `<input type="hidden" name="flags.wall-height.top" value="9"><footer class="form-footer"></footer>`;
      document.body.append(fs);
      const sdoc = { id: "st", c: [0, 0, 200, 0], flags: { "penumbra-wall-murals": { mural: { image, blend: 3 } }, "wall-height": { top: 9 } } };
      Hooks.callAll("renderWallConfig", { document: sdoc }, fs);
      await new Promise(r => setTimeout(r, 30));
      sdoc.flags["wall-height"].top = 30;
      Hooks.callAll("updateWall", sdoc, { flags: sdoc.flags });
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      check("card: the saved height wins over an unchanged field (10 × 30 ft)", fs.querySelector(".pwm-pv-card-size").textContent.startsWith("10 × 30"), fs.querySelector(".pwm-pv-card-size").textContent);
      // The card as a handle: drag moves Offset, scroll scales both, Shift + scroll turns; Reset puts them back.
      const cv = fs.querySelector(".pwm-pv-card-canvas"), r = cv.getBoundingClientRect();
      const fv = k => fs.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`).value;
      cv.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: r.left + 50, clientY: r.top + 50, pointerId: 1 }));
      cv.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: r.left + 80, clientY: r.top + 50, pointerId: 1 }));
      cv.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 1 }));
      check("card: dragging moves the image (Offset X)", Number(fv("offsetX")) > 0.05 && Math.abs(Number(fv("offsetY"))) < 1e-9, `${fv("offsetX")} ${fv("offsetY")}`);
      cv.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100 }));
      check("card: scrolling scales both ways", Math.abs(Number(fv("scaleX")) - 1.05) < 1e-6 && Math.abs(Number(fv("scaleY")) - 1.05) < 1e-6, `${fv("scaleX")} ${fv("scaleY")}`);
      cv.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100, shiftKey: true }));
      check("card: Shift + scroll turns it 5°", Number(fv("rotation")) === 5, fv("rotation"));
      window.confirm = () => true;   // Reset asks first (0.10.2)
      fs.querySelector('[data-pwm-pv="reset"]').click();
      await new Promise(r => setTimeout(r, 20));
      check("Reset: Offset, Scale and Rotation back", fv("offsetX") === "" && fv("scaleX") === "" && Number(fv("rotation")) === 0);
      Hooks.callAll("closeWallConfig", { document: sdoc });
    }
    const near = (a, b, t = 1e-3) => Math.abs(a - b) <= t;
    // glassOf: the light through the mural as one glass. The mock image: its left quarter clear, the rest #402010.
    const gdoc = (c, img = image) => ({ id: "g", flags: { "penumbra-wall-murals": { mural: { image: img, ...c } } } });
    const shade = M.glassOf(gdoc({}));
    check("glassOf: a solid picture with a clear quarter: grey, a quarter through", shade && near(shade.transmission, 0.25, 0.03) && shade.strength < 0.02 && shade.color === "#ffffff" && shade.glass === true, JSON.stringify(shade));
    // 0.19.0: stained glass is a part-alpha picture: an amber pane at alpha 0.5.
    const pc = document.createElement("canvas"); pc.width = 8; pc.height = 8;
    { const g = pc.getContext("2d"); g.fillStyle = "rgba(255,128,32,0.5)"; g.fillRect(0, 0, 8, 8); }
    const paneImg = pc.toDataURL("image/png");
    M.glassOf(gdoc({}, paneImg));
    await new Promise(r => setTimeout(r, 300));
    const amber = M.glassOf(gdoc({}, paneImg));
    check("glassOf 0.76: stained glass: its colour, warm, half through", amber && amber.mean[0] > amber.mean[2] && amber.strength > 0.3 && amber.color.startsWith("#ff") && near(amber.transmission, 0.5, 0.03), JSON.stringify(amber));
    check("glassOf: Gain 0: clear, uncoloured where solid", (g => g && g.strength < 1e-6 && near(g.transmission, 1))(M.glassOf(gdoc({ alphaGain: 0 }))));
    check("glassOf: Tint: tintStrength 1, the colour given", (g => g && g.tint === "#80c0ff" && g.tintStrength === 1)(M.glassOf(gdoc({ tint: "#80c0ff" }, paneImg))) && M.glassOf(gdoc({}, paneImg)).tintStrength === 0);
    check("glassOf: no mural, null", M.glassOf({ id: "n", flags: {} }) === null);
  }

  // ---- 0.10.2: Spin / Drift animate; the sheet's Motion; a door's card stands to Door Top ----
  {
    mural.flags["penumbra-wall-murals"].mural.spin = 30;
    Hooks.callAll("updateWall", mural, { flags: mural.flags }); flushAll();
    const e = M._test.currentMurals().find(x => x.id === "w1");
    check("spin: the mural animates (on the motion ticker)", !!e?.anim && M._test.stateOf(lamp).swaying === true);
    const r0 = e.mural.look.rotation;
    await new Promise(r => setTimeout(r, 120)); M._test.swayTick();
    check("spin: it turns as time passes", Math.abs(M._test.currentMurals().find(x => x.id === "w1").mural.look.rotation - r0) > 0.5);
    delete mural.flags["penumbra-wall-murals"].mural.spin;
    Hooks.callAll("updateWall", mural, { flags: mural.flags }); flushAll();
    // The door's card: Slow Doors' doorway 0–7 ft on a 10 ft wall: the card 7 ft tall, the doorway all of it.
    mods["slow-doors"] = { active: true, api: { doorPieces: () => ({ state: "closed", open: 0, doorway: { bottom: 0, top: 7 }, pieces: [] }) } };
    const cs = M._test.cardSizeOf({ id: "dd", door: 1, c: [0, 0, 200, 0], flags: { "wall-height": { top: 10 } } });
    check("door card: stands to Door Top (7 ft), not Wall Top", cs.height === 7 && cs.band && cs.band.from === 0 && cs.band.to === 1, JSON.stringify(cs));
    delete mods["slow-doors"];
    // The sheet's Motion: Speed (not Period), Spin, Drift, Direction; Drift dimmed while Tile is off.
    const fm = document.createElement("form"); fm.innerHTML = `<footer class="form-footer"></footer>`; document.body.append(fm);
    Hooks.callAll("renderWallConfig", { document: { id: "mo", c: [0, 0, 100, 0], flags: { "penumbra-wall-murals": { mural: { image, blend: 3 }, motion: { sway: { amount: 1, period: 2 } } } } } }, fm);
    const q = n => fm.querySelector(`[name="${n}"]`);
    check("motion: Speed, Spin, Drift, Direction fields", !!q("flags.penumbra-wall-murals.motion.sway.speed") && !q("flags.penumbra-wall-murals.motion.sway.period") && ["spin", "drift", "driftAngle"].every(k => q(`flags.penumbra-wall-murals.mural.${k}`)));
    check("motion: an older Period shows as its Speed (2 s: 0.5)", Number(q("flags.penumbra-wall-murals.motion.sway.speed").value) === 0.5, q("flags.penumbra-wall-murals.motion.sway.speed").value);
    check("motion: Drift and Direction dimmed while Tile is off (the kit's followSelect)", [...fm.querySelectorAll(".pwm-fx-drift, .pwm-fx-driftAngle")].length === 2 && [...fm.querySelectorAll(".pwm-fx-drift, .pwm-fx-driftAngle")].every(r => r.classList.contains("pwm-na")));
    const tileSel = q("flags.penumbra-wall-murals.mural.tile");
    check("placement: Tile is off / repeat / mirror", tileSel?.tagName === "SELECT" && [...tileSel.options].map(o => o.value).join() === "off,repeat,mirror");
    tileSel.value = "mirror"; tileSel.dispatchEvent(new Event("change", { bubbles: true }));
    check("motion: Drift follows Tile (mirror)", [...fm.querySelectorAll(".pwm-fx-drift")].every(r => !r.classList.contains("pwm-na")));
    tileSel.value = "off"; tileSel.dispatchEvent(new Event("change", { bubbles: true }));
    {
      // 0.22.0: a Ripple saved before (no size, an older blend): shown with its old waves' size, a third of the wall high.
      const fo = document.createElement("form"); fo.innerHTML = `<footer class="form-footer"></footer>`; document.body.append(fo);
      const odoc = { id: "or", c: [0, 0, 300, 0], flags: { "penumbra-wall-murals": { mural: { image, blend: 4, ripple: 0.5 } } } };
      Hooks.callAll("renderWallConfig", { document: odoc }, fo);
      const h = M._test.cardSizeOf(odoc).height, g = Number(canvas.scene?.grid?.distance) || 5;
      const rs = fo.querySelector('[name="flags.penumbra-wall-murals.mural.rippleSize"]')?.value;
      check("ripple: an old mural's size filled in (its old waves: a third of the wall high)", Number(rs) > 0 && Math.abs(Number(rs) - h / g / 3) < 0.01, `${rs} vs ${h / g / 3}`);
      const nf = document.createElement("form"); nf.innerHTML = `<footer class="form-footer"></footer>`; document.body.append(nf);
      Hooks.callAll("renderWallConfig", { document: { ...odoc, id: "nr", flags: { "penumbra-wall-murals": { mural: { image, blend: 5, ripple: 0.5 } } } } }, nf);
      check("ripple: a new one keeps its blank size (the kit's 1 square)", nf.querySelector('[name="flags.penumbra-wall-murals.mural.rippleSize"]')?.value === "");
      fo.remove(); nf.remove();
    }
    check("motion: the kit's Pulse and Swirl rows, Ripple's size, speed and direction", ["pulse", "pulseSpeed", "pulseShape", "swirl", "swirlRadius", "swirlSpeed", "rippleSize", "rippleSpeed", "rippleAngle"].every(k => q(`flags.penumbra-wall-murals.mural.${k}`)));
    check("placement: Scale and Offset take any value (step any)", ["scaleX", "scaleY", "offsetX", "offsetY"].every(k => q(`flags.penumbra-wall-murals.mural.${k}`).step === "any"));
  }

  // ---- 0.8.1: levels, by core's own rule ----
  {
    const onLevel = M._test.onLevel, L1 = { id: "L1" }, L2 = { id: "L2" };
    check("levels: no levels listed, every level", onLevel({ levels: [] }, L1) && onLevel({}, L2));
    check("levels: listed levels only (array or Set)", onLevel({ levels: ["L1"] }, L1) && !onLevel({ levels: new Set(["L1"]) }, L2));
    check("levels: core's own test first", onLevel({ levels: ["L1"], includedInLevel: l => l.id === "L2" }, L2) && !onLevel({ includedInLevel: () => false }, L1));
    check("levels: no level known, every mural", onLevel({ levels: ["L1"] }, null));
    // The lamp on level 1, the main mural on level 2 only: no shadow; back on every level: the shadow.
    // No shadow: the mask off (no murals for this light) or clear there.
    const shade = () => (M._test.stateOf(lamp).on ? at(lamp, 500, 560)[0] : 255);
    const before = shade();
    lamp.level = L1; mural.levels = ["L2"];
    Hooks.callAll("updateWall", mural, { levels: mural.levels }); flushAll();
    check("levels: a mural on another level casts nothing for this light", shade() > 245 && before < 60, `${before} → ${shade()}`);
    mural.levels = ["L1"];
    Hooks.callAll("updateWall", mural, { levels: mural.levels }); flushAll();
    check("levels: on the light's level, it casts", shade() < 60, shade());
    // A light on every level follows the level viewed.
    delete lamp.level; mural.levels = ["L2"]; canvas.level = L1;
    Hooks.callAll("updateWall", mural, { levels: mural.levels }); Hooks.callAll("lightingRefresh"); flushAll();
    const onL1 = shade();
    canvas.level = L2; Hooks.callAll("lightingRefresh"); flushAll();
    check("levels: a light on every level sees the viewed level's murals", onL1 > 245 && shade() < 60, `${onL1} ${shade()}`);
    // 0.15.12 (the user): a wall with no bottom on three levels (floors 0, 20, 35 ft), top 15.5 ft. Viewing Level 2
    // (its floor above the wall's top) left the mural no height: it vanished. It stands on its lowest level's floor.
    {
      const L = [{ id: "A", elevation: { bottom: 0, top: 20 } }, { id: "B", elevation: { bottom: 20, top: 35 } }, { id: "C", elevation: { bottom: 35, top: 50 } }];
      const wasLv = canvas.scene.levels; canvas.scene.levels = L;
      const doc = { id: "lv", c: [0, 0, 280, 0], levels: new Set(["A", "B", "C"]), flags: { "wall-height": { top: 15.5 } } };
      canvas.level = L[1];
      const h = M.wallHeights(doc, {});
      check("levels: a wall with no bottom stands on its lowest level's floor, whichever level is viewed", h.bottom === 0 && h.top === 15.5, JSON.stringify(h));
      doc.levels = new Set(["B", "C"]);
      check("levels: on Levels 2 and 3 only, it stands on Level 2's floor", M.wallHeights(doc, {}).bottom === 20);
      doc.levels = new Set();
      check("levels: on every level (none listed), the scene's lowest floor", M.wallHeights(doc, {}).bottom === 0);
      canvas.scene.levels = wasLv;
    }
    delete canvas.level; mural.levels = [];
    Hooks.callAll("updateWall", mural, { levels: [] }); Hooks.callAll("lightingRefresh"); flushAll();
  }

  // ---- Sight from the image (0.12.0): v14-like edges, this client only ----
  {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const until = async (f, ms = 2000) => { const t0 = performance.now(); while (!f() && performance.now() - t0 < ms) await sleep(20); return f(); };
    foundry.canvas.geometry = { edges: { Edge: class { constructor(a, b, o = {}) { Object.assign(this, { a, b, ...o }); } } } };
    const edges = new Map(); let refreshed = 0;
    edges.refresh = () => { refreshed++; };
    const perceived = [];
    canvas.edges = edges;
    canvas.perception = { update: o => perceived.push(o) };
    canvas.tokens = { controlled: [], placeables: [] };
    canvas.scene.walls = { get: id => walls.find(w => w.document.id === id)?.document, *[Symbol.iterator]() { yield* walls.map(w => w.document); } };
    // A 20 × 10 ft stone wall (400 px at 20 px a foot) with a diamond window in its middle (as the geometry test).
    const wc = document.createElement("canvas"); wc.width = 128; wc.height = 64;
    const wg = wc.getContext("2d");
    wg.fillStyle = "#666"; wg.fillRect(0, 0, 128, 64);
    wg.globalCompositeOperation = "destination-out"; wg.beginPath(); wg.moveTo(64, 0.2 * 64); wg.lineTo(64 + 0.15 * 128, 32); wg.lineTo(64, 0.8 * 64); wg.lineTo(64 - 0.15 * 128, 32); wg.closePath(); wg.fill();
    const win = wc.toDataURL("image/png");
    const sw = wallDoc("s1", [0, 1000, 400, 1000], { "penumbra-wall-murals": { mural: { image: win, sight: "image", blend: 3 } }, "wall-height": { bottom: 0, top: 10 } });
    const own = { id: "s1", a: { x: 0, y: 1000 }, b: { x: 400, y: 1000 }, sight: 20, light: 0, move: 20, sound: 20, direction: 0, object: { document: sw } };
    edges.set("s1", own);
    walls.push({ document: sw });
    Hooks.callAll("canvasReady");
    const piecesNow = () => [...edges.values()].filter(e => e._pwmPiece);
    await until(() => piecesNow().length >= 2);
    const ps = piecesNow().sort((p, q) => p.a.x - q.a.x);
    check("sight: the wall's own edge lets sight by (this client)", own.sight === 0 && own._pwmSight === 20, JSON.stringify([own.sight, own._pwmSight]));
    // No token: eyes at the floor + 0.9 squares (4.5 ft of 10: row 0.55): the diamond is open 0.375–0.625 of the wall.
    check("sight: two blocking pieces either side of the window", ps.length === 2 && ps.every(p => p.sight === 20 && p.light === 0 && p.move === 0 && p.sound === 0) && Math.abs(ps[0].b.x - 150) < 10 && Math.abs(ps[1].a.x - 250) < 10, JSON.stringify(ps.map(p => [p.a.x, p.b.x, p.sight])));
    await until(() => refreshed > 0 && perceived.some(o => o.initializeVision));   // the refresh comes on the next frame
    check("sight: vision refreshed (edges, then perception)", refreshed > 0 && perceived.some(o => o.initializeVision));
    check("sight: no flags v14 calls obsolete (refreshEdges)", perceived.every(o => !("refreshEdges" in o)));
    // 0.75.1: with v14's getEdges (it works the intersections out itself) the deprecated refresh isn't called.
    edges.getEdges = () => [];
    const r0 = refreshed, p0 = perceived.length;
    Hooks.callAll("canvasReady");
    await until(() => perceived.length > p0);
    check("0.75.1 sight: no CanvasEdges#refresh where getEdges is (v14), vision still refreshed", refreshed === r0 && perceived.length > p0, JSON.stringify([refreshed, r0, perceived.length, p0]));
    delete edges.getEdges;
    check("sight: the API gives the runs", game.modules.get("penumbra-wall-murals").api.sightOf(sw)?.runs?.map(r => r.kind).join() === "block,open,block");
    // A tall token (eyes over the wall's 10 ft top): no pieces, all seen past.
    const tok = { document: { elevation: 8, width: 1, height: 1, flags: {}, sight: { enabled: true } }, isOwner: true };
    canvas.tokens.controlled = [tok];
    Hooks.callAll("controlToken", tok, true);
    await until(() => piecesNow().length === 0);
    check("sight: eyes over the top see past it", piecesNow().length === 0 && own.sight === 0);
    // Eyes low (a token on the floor, 2 ft tall by Wall Height: eyes at 1.8 ft, row 0.82): under the diamond, all blocked.
    tok.document.elevation = 0; tok.document.flags = { "wall-height": { tokenHeight: 2 } };
    Hooks.callAll("updateToken", tok.document, { elevation: 0 });
    await until(() => piecesNow().length === 1);
    check("sight: eyes below the window: one blocking piece, the whole wall", piecesNow().length === 1 && piecesNow()[0].a.x === 0 && piecesNow()[0].b.x === 400, JSON.stringify(piecesNow().map(p => [p.a.x, p.b.x])));
    // Back to As the wall: the wall's own sight back, no pieces.
    sw.flags["penumbra-wall-murals"].mural.sight = "wall";
    Hooks.callAll("updateWall", sw, { flags: { "penumbra-wall-murals": { mural: { sight: "wall" } } } });
    await until(() => own._pwmSight === undefined);
    check("sight: As the wall again: its own sight back, no pieces", own.sight === 20 && own._pwmSight === undefined && piecesNow().length === 0);
    // 0.66.0 (found live): Alpha Lift 1, nothing lets light by: the wall's own edge stops light (this client); back at 0.
    perceived.length = 0;
    sw.flags["penumbra-wall-murals"].mural.alphaLift = 1; sw.flags["penumbra-wall-murals"].mural.sight = "image";
    Hooks.callAll("updateWall", sw, { flags: { "penumbra-wall-murals": { mural: { alphaLift: 1, sight: "image" } } } });
    await until(() => own.light === 20);
    await sleep(80);
    check("0.67 sight: a mural letting nothing by keeps its wall's own sight (no pieces, no eye shadow)", own.sight === 20 && own._pwmSight === undefined && piecesNow().length === 0 && M.solidSight(sw), JSON.stringify([own.sight, own._pwmSight, piecesNow().length]));
    await until(() => perceived.some(o => o.initializeLighting));
    check("0.66 light: a mural letting no light by stops light on its wall, lighting refreshed", own.light === 20 && own._pwmLight === 0 && perceived.some(o => o.initializeLighting), JSON.stringify([own.light, own._pwmLight, perceived]));
    sw.flags["penumbra-wall-murals"].mural.alphaLift = 0;
    Hooks.callAll("updateWall", sw, { flags: { "penumbra-wall-murals": { mural: { alphaLift: 0 } } } });
    await until(() => own._pwmLight === undefined);
    check("0.66 light: the window back (Lift 0): its light put back", own.light === 0 && own._pwmLight === undefined, JSON.stringify([own.light, own._pwmLight]));
    await until(() => own.sight === 0);
    check("0.67 sight: the window back: sight from the image again", own.sight === 0 && own._pwmSight === 20, JSON.stringify([own.sight, own._pwmSight]));
    sw.flags["penumbra-wall-murals"].mural.sight = "wall";
    Hooks.callAll("updateWall", sw, { flags: { "penumbra-wall-murals": { mural: { sight: "wall" } } } });
    await until(() => own._pwmSight === undefined);
    // The mural off: the same (a plain wall).
    sw.flags["penumbra-wall-murals"].mural.sight = "image"; sw.flags["penumbra-wall-murals"].mural.enabled = false;
    Hooks.callAll("updateWall", sw, { flags: { "penumbra-wall-murals": { mural: { enabled: false } } } });
    await sleep(120);
    check("sight: mural off, the wall's own sight", own.sight === 20 && piecesNow().length === 0);
    // 0.13.3: v14 doesn't key a wall's edge by the wall's id (Foundry showed sight doing nothing). Its key is the edge's
    // own; a Level's collection holds the same edge. Both get the pieces; every copy of the own edge lets sight by.
    {
      const sw2 = wallDoc("s2", [0, 1200, 400, 1200], { "penumbra-wall-murals": { mural: { image: win, sight: "image", blend: 3 } }, "wall-height": { bottom: 0, top: 10 } });
      const own2 = { id: "Wall.s2", a: { x: 0, y: 1200 }, b: { x: 400, y: 1200 }, sight: 20, light: 0, move: 20, sound: 20, direction: 0 };
      const ref2 = { ...own2 };   // the wall's own reference, a separate copy
      sw2.object = { document: sw2, edge: ref2 }; own2.object = sw2.object;
      const lvlEdges = new Map(); lvlEdges.set("Wall.s2", own2);
      canvas.scene.levels = [{ edges: lvlEdges }];
      edges.set("Wall.s2", own2);
      walls.push({ document: sw2 });
      tok.document.elevation = 0; tok.document.flags = {};   // eyes at 4.5 ft: the window's row
      canvas.tokens.controlled = [];
      Hooks.callAll("updateWall", sw2, { flags: { "penumbra-wall-murals": { mural: { sight: "image" } } } });
      const p2 = E => [...E.values()].filter(e => e._pwmPiece && e.id.includes(".s2."));
      await until(() => p2(edges).length >= 2);
      check("sight (v14 keys): the edge found by its own id, its sight let by", own2.sight === 0 && own2._pwmSight === 20 && ref2.sight === 0, JSON.stringify([own2.sight, ref2.sight]));
      check("sight (v14 keys): pieces either side of the window, in the Level's collection too", p2(edges).length === 2 && p2(lvlEdges).length === 2 && p2(edges).every(e => p2(lvlEdges).includes(e)));
      sw2.flags["penumbra-wall-murals"].mural.sight = "wall";
      Hooks.callAll("updateWall", sw2, { flags: { "penumbra-wall-murals": { mural: { sight: "wall" } } } });
      await until(() => own2._pwmSight === undefined);
      check("sight (v14 keys): As the wall again, every copy back", own2.sight === 20 && ref2.sight === 20 && p2(edges).length === 0 && p2(lvlEdges).length === 0);
      walls.splice(walls.findIndex(w => w.document === sw2), 1);
      edges.delete("Wall.s2");
      canvas.scene.levels = undefined;
    }
    // A door: not yet (its edges are Slow Doors').
    delete sw.flags["penumbra-wall-murals"].mural.enabled; sw.door = 1;
    Hooks.callAll("updateWall", sw, { door: 1 });
    await sleep(120);
    check("sight: not on doors yet", own.sight === 20 && piecesNow().length === 0 && game.modules.get("penumbra-wall-murals").api.sightOf(sw) === null);
    sw.door = 0;
    // Deleted: its pieces go.
    canvas.tokens.controlled = []; Hooks.callAll("controlToken", tok, false);
    Hooks.callAll("updateWall", sw, { door: 0 });
    await until(() => piecesNow().length >= 2);
    walls.splice(walls.findIndex(w => w.document === sw), 1);
    Hooks.callAll("deleteWall", sw);
    check("sight: a deleted wall's pieces go", piecesNow().length === 0);
    // The sheet: a Sight select in Image; on a door it's locked; the card draws the eye line (green in the window).
    walls.push({ document: sw });
    const sf = document.createElement("form");
    sf.innerHTML = `<fieldset><select name="light"><option value="0" selected>None</option></select><select name="door"><option value="0" selected>None</option><option value="1">Door</option></select></fieldset><footer class="form-footer"></footer>`;
    document.body.append(sf);
    const sapp = { document: sw, element: sf, setPosition() {} };
    Hooks.callAll("renderWallConfig", sapp, sf);
    const sel = sf.querySelector(`select[name="flags.penumbra-wall-murals.mural.sight"]`);
    check("sight: the sheet's Sight select, From the image", sel?.value === "image" && !sel.disabled);
    await sleep(150);
    // The card: the eye line at row 0.55 of the wall, green in the window's middle, red at the ends.
    const cardCnv = sf.querySelector(".pwm-pv-card-canvas");
    const cg = cardCnv.getContext("2d");
    const inner = (() => { const d = cg.getImageData(0, 0, cardCnv.width, cardCnv.height).data; let best = null;
      for (let y = 0; y < cardCnv.height; y++) for (let x = 0; x < cardCnv.width; x++) { const o = (y * cardCnv.width + x) * 4; if (d[o + 1] > 200 && d[o] < 100 && d[o + 2] < 160) { best ??= { y, x0: x, x1: x }; if (y === best.y) best.x1 = x; } }
      return best; })();
    check("sight: the card draws a green eye line in the window", !!inner && inner.x1 - inner.x0 > 10, JSON.stringify(inner));
    // 0.21.0 (the user: below a 4 ft top the line vanished): eyes above the top, the line still drawn (dashed) above the wall.
    {
      const CP = await import("http://t/scripts/card-preview.js");
      const c2 = document.createElement("canvas");
      const r2 = CP.drawCard(c2, { pixels: null, look: {}, length: 20, height: 3, box: { length: 20, height: 20 }, width: 260, maxHeight: 320, frame: 6, sight: { eye: 5, v: -0.7, runs: [{ from: 0, to: 1, kind: "open" }] } });
      check("sight: eyes over a low wall, the eye line drawn above it", Number.isFinite(r2.eyeY) && r2.eyeY < r2.inner.y && r2.eyeY > 0, JSON.stringify([r2.eyeY, r2.inner]));
    }
    // 0.24.0 (the user: the eye line only moved once a knob was touched): a selected token raised moves it, no edit.
    {
      const rowOf = () => { const d = cg.getImageData(0, 0, cardCnv.width, cardCnv.height).data;
        for (let y = 0; y < cardCnv.height; y++) for (let x = 0; x < cardCnv.width; x++) { const o = (y * cardCnv.width + x) * 4; if (d[o + 1] > 200 && d[o] < 100 && d[o + 2] < 160) return y; } return null; };
      const before = rowOf();
      const tk = { document: { id: "eyeTok", elevation: 0, width: 1, height: 1, flags: {}, sight: { enabled: true } }, isOwner: true, vision: { data: { x: 300, y: 300 } }, center: { x: 300, y: 300 }, destroyed: false };
      const was = canvas.tokens.controlled;
      canvas.tokens.controlled = [tk]; canvas.tokens.placeables = [...(canvas.tokens.placeables ?? []), tk];
      Hooks.callAll("controlToken", tk, true);
      await sleep(80);
      const sel1 = rowOf();
      tk.document.elevation = 1;
      Hooks.callAll("updateToken", tk.document, { elevation: 1 });
      await sleep(80);
      const raised = rowOf();
      check("0.24: the card's eye line follows the selected token raised, with no edit", Number.isFinite(sel1) && Number.isFinite(raised) && raised < sel1, `${before} → selected ${sel1} → raised ${raised}`);
      tk.document.elevation = 0;
      Hooks.callAll("refreshToken", tk);
      await sleep(80);
      check("0.24: and back down on its refresh", rowOf() === sel1, `${rowOf()} vs ${sel1}`);
      canvas.tokens.controlled = was; canvas.tokens.placeables = canvas.tokens.placeables.filter(t => t !== tk);
      Hooks.callAll("controlToken", tk, false);
    }
    const doorSel = sf.querySelector('select[name="door"]');
    doorSel.value = "1"; doorSel.dispatchEvent(new Event("change", { bubbles: true }));
    check("sight: on a door without Slow Doors' image bars (no Slow Doors, not @door), dimmed with a note, still settable", !sel.disabled && sel.closest(".pwm-row")?.classList.contains("pwm-na") && sel.closest(".pwm-row")?.dataset.tooltip?.includes("SightDoorOff"));
    sf.remove();
  }

  // ---- 0.13.1: a deleted wall's mural goes at once, even while Foundry still lists its placeable ----
  {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const ghost = wallDoc("ghost", [0, 2000, 300, 2000], { "penumbra-wall-murals": { mural: { image, blend: 3 } }, "wall-height": { bottom: 0, top: 10 } });
    walls.push({ document: ghost });
    Hooks.callAll("createWall", ghost);
    M.flush();
    check("ghost: a new wall's mural is listed", M._test.currentMurals().some(e => e.wall === "ghost"));
    Hooks.callAll("deleteWall", ghost);   // its placeable still in the list, as Foundry may have it during the hook
    M.flush();
    check("ghost: deleted, gone at once (placeable still listed)", !M._test.currentMurals().some(e => e.wall === "ghost"));
    walls.splice(walls.findIndex(w => w.document === ghost), 1);
    await sleep(100);
    check("ghost: and after the second look", !M._test.currentMurals().some(e => e.wall === "ghost"));
  }

  // ---- Glass (0.13.0; 0.19.0 no Glass box): the view through glass, frosted sight, the sheet's Alpha and Effects ----
  {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const until = async (f, ms = 2000) => { const t0 = performance.now(); while (!f() && performance.now() - t0 < ms) await sleep(20); return f(); };
    const edges = canvas.edges;
    // The same diamond window as above, on a wall at y = 1400 (x 0–400), Sight from the image, tinted.
    const wc = document.createElement("canvas"); wc.width = 128; wc.height = 64;
    const wg = wc.getContext("2d");
    wg.fillStyle = "#666"; wg.fillRect(0, 0, 128, 64);
    wg.globalCompositeOperation = "destination-out"; wg.beginPath(); wg.moveTo(64, 0.2 * 64); wg.lineTo(64 + 0.15 * 128, 32); wg.lineTo(64, 0.8 * 64); wg.lineTo(64 - 0.15 * 128, 32); wg.closePath(); wg.fill();
    const mural = { image: wc.toDataURL("image/png"), sight: "image", tint: "#80c0ff" };
    const gw = wallDoc("g1", [0, 1400, 400, 1400], { "penumbra-wall-murals": { mural }, "wall-height": { bottom: 0, top: 10 } });
    const own = { id: "g1", a: { x: 0, y: 1400 }, b: { x: 400, y: 1400 }, sight: 20, light: 0, move: 20, sound: 20, direction: 0, object: { document: gw } };
    edges.set("g1", own);
    walls.push({ document: gw });
    const tok = { document: { elevation: 0, width: 1, height: 1, flags: {}, sight: { enabled: true } }, isOwner: true, vision: { data: { x: 200, y: 1600 } }, center: { x: 200, y: 1600 } };
    canvas.tokens.controlled = [tok];
    Hooks.callAll("controlToken", tok, true);
    M._test.markDirty?.(); Hooks.callAll("updateWall", gw, { flags: { "penumbra-wall-murals": { mural } } });
    const api = game.modules.get("penumbra-wall-murals").api;
    await until(() => !!api.glassOf(gw));
    check("glass: tintsLight: the window lets light through", api.tintsLight(gw) === true);
    const g2 = api.glassOf(gw) ?? {};
    check("glass: glassOf gives the Tint and Frost", g2.glass === true && g2.tint === "#80c0ff" && g2.tintStrength === 1 && g2.frost === 0, JSON.stringify({ ...g2, mean: undefined }));
    // The view through it: one region, over the window's see-through span only (x ≈ 150–250 at eye level), beyond it.
    const regs = () => M._test.glassRegions().filter(r => r.id === "g1");
    await until(() => regs().length === 1);
    const r = regs()[0];
    const xs = r ? [r.points[0], r.points[2]].sort((a, b) => a - b) : [];
    check("glass view: one region, over the window's span", !!r && Math.abs(xs[0] - 150) < 12 && Math.abs(xs[1] - 250) < 12 && r.points[5] < 1400, JSON.stringify(r?.points?.map(Math.round)));
    check("glass view: tinted by Tint", !!r && Math.abs(r.tint[0] - 128 / 255) < 1e-3 && Math.abs(r.tint[1] - 192 / 255) < 1e-3 && Math.abs(r.tint[2] - 1) < 1e-6, JSON.stringify(r?.tint));
    // Frosted (0.7): sight through the window is Limited (shapes, no detail).
    mural.frost = 0.7;
    Hooks.callAll("updateWall", gw, { flags: { "penumbra-wall-murals": { mural: { frost: 0.7 } } } });
    const lim = () => [...edges.values()].filter(e => e._pwmPiece && e.id.includes(".g1.") && e.sight === 10);
    await until(() => lim().length === 1);
    check("glass: frosted, sight through the window is Limited", lim().length === 1 && Math.abs(lim()[0].a.x - 150) < 12, JSON.stringify(lim().map(e => [e.a.x, e.b.x, e.sight])));
    check("glass: frosted, the API says so", api.sightOf(gw)?.frosted === true && api.sightOf(gw).runs.map(x => x.kind).join() === "block,limited,block");
    // No Tint, no Frost: no view drawn (nothing to tint or blur), sight through the window open again; still glass
    // for Slow Doors (the hole lets light through).
    mural.frost = 0; mural.tint = "#ffffff";
    Hooks.callAll("updateWall", gw, { flags: { "penumbra-wall-murals": { mural: { frost: 0, tint: "#ffffff" } } } });
    await until(() => lim().length === 0 && regs().length === 0);
    check("glass: no Tint or Frost: no view, the window open, still see-through", api.tintsLight(gw) === true && regs().length === 0 && lim().length === 0);
    // 0.46.0: Glass dropped (the user): glassParts null whatever the flag says.
    mural.glassParts = "bars";
    Hooks.callAll("updateWall", gw, { flags: { "penumbra-wall-murals": { mural: { glassParts: "bars" } } } });
    check("0.46: glassParts null even with an old Bars flag", api.glassParts(gw) === null && (api.glassOf(gw) ?? {}).glassParts === null);
    mural.glassParts = "none";
    Hooks.callAll("updateWall", gw, { flags: { "penumbra-wall-murals": { mural: { glassParts: "none" } } } });
    check("0.24: glassParts null for a wall with no mural", api.glassParts("nope") === null);
    // 0.19.0: no image, no mural (no plain pane).
    const pane = wallDoc("p1", [600, 1400, 800, 1400], { "penumbra-wall-murals": { mural: { image: "", tint: "#ff0000" } }, "wall-height": { bottom: 0, top: 10 } });
    walls.push({ document: pane });
    Hooks.callAll("updateWall", pane, { flags: { "penumbra-wall-murals": { mural: { tint: "#ff0000" } } } });
    await sleep(60);
    check("glass: no image is no mural (0.19.0: no plain pane)", !M._test.currentMurals().some(e => e.wall === "p1") && api.tintsLight(pane) === false);
    // 0.13.1: a Slow Doors door with Mural glass: Slow Doors still draws its view until its handshake says otherwise.
    const gdoor = wallDoc("gd", [600, 1600, 800, 1600], { "penumbra-wall-murals": { mural: { image: mural.image, tint: "#ff0000" } }, "wall-height": { bottom: 0, top: 10 } });
    gdoor.door = 1; gdoor.ds = 0;
    walls.push({ document: gdoor });
    canvas.tokens.controlled = [{ ...tok, vision: { data: { x: 700, y: 1800 } }, center: { x: 700, y: 1800 } }];
    const sdWas = mods["slow-doors"];
    mods["slow-doors"] = { active: true, api: { doorPieces: () => null } };
    Hooks.callAll("updateWall", gdoor, { flags: {} });
    await until(() => M._test.currentMurals().some(e => e.wall === "gd"));
    const gdRegions = () => M._test.glassRegions().filter(r => String(r.id).startsWith("gd"));
    check("glass view: a Slow Doors door, no handshake: left to Slow Doors (no double tint)", gdRegions().length === 0);
    mods["slow-doors"].api.leavesGlassViewToMurals = true;
    check("glass view: Slow Doors' handshake: murals draw it", gdRegions().length >= 1, JSON.stringify(M._test.glassRegions().map(r => r.id)));
    mods["slow-doors"] = sdWas;
    check("glass view: without Slow Doors, a door's glass view is murals'", gdRegions().length >= 1);
    walls.splice(walls.findIndex(w => w.document === gdoor), 1);
    // No viewer (a GM with nothing selected): no view.
    canvas.tokens.controlled = [];
    check("glass view: no viewer, none", M._test.glassRegions().length === 0);
    walls.splice(walls.findIndex(w => w.document === pane), 1);
    walls.splice(walls.findIndex(w => w.document === gw), 1);
    edges.delete("g1");
    Hooks.callAll("deleteWall", gw);
    // The sheet (0.19.0): Alpha (Invert, Lift, Gain) and Effects (Frost %, Ripple %); Ripple makes the card play.
    const gform = document.createElement("form");
    gform.innerHTML = `<fieldset><select name="light"><option value="20" selected>Normal</option><option value="0">None</option></select></fieldset><footer class="form-footer"></footer>`;
    document.body.append(gform);
    const gdoc = wallDoc("g2", [0, 0, 200, 0], { "penumbra-wall-murals": { mural: { image: "", enabled: false } } });
    walls.push({ document: gdoc });
    Hooks.callAll("renderWallConfig", { document: gdoc, element: gform, setPosition() {} }, gform);
    const rows = key => [...gform.querySelectorAll(`[data-pwm-key="${key}"] .pwm-grid > .pwm-row`)].map(r => r.textContent.trim().replace(/\s+/g, " ").split(" ")[0].split(".").pop());
    check("sheet: Alpha's rows: Gain, Gamma, Lift, Invert (0.39.0)", rows("pwm:alpha").join() === "AlphaGain,AlphaGamma,AlphaLift,AlphaInvert", rows("pwm:alpha").join());
    // 0.24.0 (the user): Frost under Image (after Sight and Glass); Ripple in Motion, laid out as the gobo's.
    check("sheet: Image's rows: Source, Image, Pattern, Size, Gap, Gap Y, Randomness, Seed (0.39.0)", rows("pwm:image").join() === "Source,Image,Pattern,PatternSize,PatternGap,PatternGapY,PatternRandom,PatternSeed", rows("pwm:image").join());
    check("sheet: Wall's rows: Thickness, Face, Sight, Sight density, Sight tint, Frost (0.48.0)", rows("pwm:wall").join() === "Thickness,Face,Sight,SightDensity,SightTint,Frost", rows("pwm:wall").join());
    const mrows = [...gform.querySelectorAll('[data-pwm-key="pwm:motion"] .pwm-grid > .pwm-row')].map(r => [...r.classList].find(c => c.startsWith("pwm-fx-"))?.slice(7) ?? r.querySelector("[name]")?.name.split(".").pop());
    check("sheet: Motion's rows as the gobo's (Spin … Ripple tint), then Sway", mrows.join() === "spin,drift,driftAngle,pulse,pulseSpeed,pulseShape,swirl,swirlRadius,swirlSpeed,ripple,rippleSize,rippleSpeed,rippleAngle,rippleTint,amount,speed,gust", mrows.join());
    {
      const WS = await import("http://t/scripts/wall-sheet.js");
      const fld = k => gform.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`);
      const resettable = ["drift", "pulseSpeed", "swirlRadius", "spin", "rippleSize", "thickness", "frost"];
      check("0.24: right-click Reset on curved sliders too (Drift, Pulse speed, Swirl size…)", resettable.every(k => WS.menuDefaultOf(fld(k)) === ""), resettable.map(k => `${k}:${WS.menuDefaultOf(fld(k))}`).join(" "));
      check("0.24: Tint resets to white; selects and boxes have no Reset", WS.menuDefaultOf(fld("tint")) === "#ffffff" && WS.menuDefaultOf(fld("alphaInvert")) === undefined);
    }
    check("sheet: Colour's rows: Gain, Gamma, Lift, Saturation, Tint, Invert (0.39.0)", rows("pwm:colour").join() === "ColourGain,ColourGamma,ColourLift,Saturation,Tint,ColourInvert", rows("pwm:colour").join());
    check("sheet: no Glass box", !gform.querySelector(".pwm-glass-on") && !gform.querySelector('[name="flags.penumbra-wall-murals.mural.glassOn"]'));
    const { kit } = await import("http://t/scripts/wall-sheet.js");
    // 0.23.0 (kit 1.9.0, the user: plain numbers over %): Frost, Ripple and Vivid are 0–1 rows; no % anywhere in the section.
    const box = k => gform.querySelector(`.pwm-mural [name="flags.penumbra-wall-murals.mural.${k}"]`);
    // The row's slider (kit 1.10: the named field can be a hidden box behind a curved slider; Ripple's ends are the kit's).
    const span = k => { const r = box(k)?.closest(".pwm-row")?.querySelector('input[type="range"]'); const w = kit.weightedOf?.(box(k)); return w ? [w.valueAt(0), w.valueAt(1)] : r ? [Number(r.min), Number(r.max)] : null; };
    check("sheet: Frost, Ripple as plain 0–1 numbers; Tint's default white",
      ["frost", "ripple"].every(k => span(k)?.join() === "0,1")
      && gform.querySelector('[data-pwm-key="pwm:colour"] [name="flags.penumbra-wall-murals.mural.tint"]')?.value === "#ffffff",
      JSON.stringify(["frost", "ripple"].map(span)));
    check("sheet: no % unit left in the Mural section", ![...gform.querySelectorAll(".pwm-mural .pwm-unit")].some(u => u.textContent.trim() === "%"),
      [...gform.querySelectorAll(".pwm-mural .pwm-unit")].map(u => u.textContent.trim()).join("|"));
    check("sheet: one named field per row (the box and slider aren't saved twice)", ["frost", "ripple"].every(k => box(k).closest(".pwm-row").querySelectorAll("[name]").length === 1));
    const en = gform.querySelector(".pwm-legend-toggle");
    en.checked = true; en.dispatchEvent(new Event("change", { bubbles: true }));
    await sleep(350);
    const inv = gform.querySelector('[name="flags.penumbra-wall-murals.mural.alphaInvert"]');
    inv.checked = true; inv.dispatchEvent(new Event("change", { bubbles: true }));
    await sleep(60);
    check("sheet: Invert saves as a box", inv.type === "checkbox" && M._test.currentMurals?.() !== undefined);
    const rip = box("ripple");
    rip.value = "0.5"; rip.dispatchEvent(new Event("change", { bubbles: true }));
    check("sheet: Ripple 0.5 typed saves 0.5", gform.querySelector('[name="flags.penumbra-wall-murals.mural.ripple"]').value === "0.5");
    await sleep(60);
    // 0.22.0: the kit's card draws on its next frames. (0.23.0: kit 1.9.0 has no size container on the card, so
    // Murals' 0.22.0 override is gone.)
    for (let i = 0; i < 3; i++) await new Promise(r => requestAnimationFrame(r));
    check("sheet: Ripple makes the card play", !gform.querySelector('[data-pwm-pv="play"]').hidden);
    // Kit 1.6: the section's on/off box is the kit's legend box (after the title), and off dims the body once.
    {
      const lg = gform.querySelector("fieldset.pwm-mural > legend"), box = lg?.querySelector(".pwm-legend-toggle");
      check("kit 1.6: the legend's box after the word Mural, named enabled", !!box && lg.querySelector(".pwm-legend-title")?.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING && box.name === "flags.penumbra-wall-murals.mural.enabled");
      check("kit 1.6: sub-heads are the kit's (same keys)", [...gform.querySelectorAll("fieldset.pwm-mural .pwm-sub")].map(d => d.dataset.pwmKey).join() === "pwm:image,pwm:wall,pwm:colour,pwm:alpha,pwm:placement,pwm:motion" && !!gform.querySelector('.pwm-sub[data-pwm-key="pwm:placement"] .pwm-pv-place'));
    }
    // Kit 1.6: Game Settings: this module's rows compact, with their short description; another module's untouched.
    {
      const sform = document.createElement("form");
      sform.innerHTML = `<div class="form-group"><label>PENUMBRA_MURALS.EyeShadow.Name</label><div class="form-fields"><input type="checkbox" name="penumbra-wall-murals.eyeShadow"></div><p class="hint">long hint</p></div>
        <div class="form-group"><label>Other</label><div class="form-fields"><input name="other-module.x"></div><p class="hint">theirs</p></div>`;
      document.body.append(sform);
      game.settings.settings = new Map([["penumbra-wall-murals.eyeShadow", { name: "PENUMBRA_MURALS.EyeShadow.Name" }]]);
      game.i18n.has = k => k === "PENUMBRA_MURALS.EyeShadow.Short";
      Hooks.callAll("renderSettingsConfig", { element: sform }, sform);
      const [mine, theirs] = sform.querySelectorAll(".form-group");
      check("kit 1.6: our setting compact, its short description shown", mine.classList.contains("pwm-setting") && !!mine.querySelector(".pwm-setting-short") && !theirs.classList.contains("pwm-setting"), mine.outerHTML.slice(0, 300));
      game.settings.settings = undefined; delete game.i18n.has;
      sform.remove();
    }
    walls.splice(walls.findIndex(w => w.document === gdoc), 1);
    gform.remove();
  }

  // ---- The eye shadow (0.14.0): a dark disc on a window hides an ellipse of floor behind it, from the viewer's eyes ----
  {
    const ES = M._test.eyeTest;
    const vmask = new PIXI.Container(); vmask.renderDirty = false;
    canvas.masks = { vision: vmask };
    // A 20 × 20 ft wall (x 1200–1600 at y 1200), clear but for a dark disc in its middle (radius a quarter of it).
    const dc = document.createElement("canvas"); dc.width = 128; dc.height = 128;
    const dg = dc.getContext("2d"); dg.fillStyle = "#300000"; dg.beginPath(); dg.arc(64, 64, 32, 0, 2 * Math.PI); dg.fill();
    const disc = dc.toDataURL("image/png");
    const ew = wallDoc("e1", [1200, 1200, 1600, 1200], { "penumbra-wall-murals": { mural: { image: disc, sight: "image", blend: 3 } }, "wall-height": { bottom: 0, top: 20 } });
    walls.push({ document: ew });
    // The viewer: 12 ft tall (eyes at 10.8 ft), 250 px in front of the wall.
    const viewer = { document: { x: 1350, y: 1400, elevation: 0, width: 1, height: 1, flags: { "wall-height": { tokenHeight: 12 } }, sight: { enabled: true } }, isOwner: true, vision: { data: { x: 1400, y: 1450 } }, center: { x: 1400, y: 1450 } };
    canvas.tokens.controlled = [viewer];
    Hooks.callAll("updateWall", ew, { flags: ew.flags });
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 50 && !ES.state.on; i++) { ES.update(); await sleep(30); }
    const shade = (x, y) => {
      const L = ES.state.layout, px = renderer.extract.pixels(ES.state.rt);
      const i = Math.floor((x - L.rect[0]) / L.texel), j = Math.floor((y - L.rect[1]) / L.texel);
      if (i < 0 || j < 0 || i >= L.tw || j >= L.th) return 255;
      return px[(j * L.tw + i) * 4];
    };
    // 0.20.0: the overlay (what a pane lets by, in its colour), over the same rect; channel c.
    const oshade = (x, y, c = 0) => {
      const L = ES.state.layout, px = renderer.extract.pixels(ES.state.ort);
      const i = Math.floor((x - L.rect[0]) / L.texel), j = Math.floor((y - L.rect[1]) / L.texel);
      if (i < 0 || j < 0 || i >= L.tw || j >= L.th) return 255;
      return px[(j * L.tw + i) * 4 + c];
    };
    check("eye shadow: on, the last thing in Foundry's vision mask, multiplying", ES.state.on && vmask.children.at(-1) === ES.state.sprite && ES.state.sprite.blendMode >= 7000, JSON.stringify(M._test.eyeTest.state.on));
    check("eye shadow: the floor behind the disc hidden (beyond where the disc's lower half lands)", shade(1400, 900) < 20, shade(1400, 900));
    check("eye shadow: nearer the wall (seen under the disc), seen", shade(1400, 1120) > 240, shade(1400, 1120));
    check("eye shadow: beside the disc's shadow, seen (round, not a wedge)", shade(1220, 900) > 240 && shade(1580, 900) > 240, `${shade(1220, 900)} ${shade(1580, 900)}`);
    // 0.60.0: who's hidden follows the build's cut: behind the solid disc hidden either way; at Alpha Gain 0.9 (10 %
    // passes), hidden with Current (below Limited, 15 %), seen with New (above the solid cut, 5 %).
    {
      const behind = { document: { id: "b60", x: 1350, y: 850, elevation: 0, width: 1, height: 1, flags: {} }, center: { x: 1400, y: 900 } };
      const set = (b, g) => { game.settings.set("penumbra-wall-murals", "eyeBuild", b); ew.flags["penumbra-wall-murals"].mural.alphaGain = g; Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.state.key = null; ES.update(); };
      set("new", 1); const n1 = ES.hidesToken(behind);
      set("new", 0.9); const n9 = ES.hidesToken(behind);
      set("current", 0.9); const c9 = ES.hidesToken(behind);
      delete ew.flags["penumbra-wall-murals"].mural.alphaGain; set("current", undefined); delete ew.flags["penumbra-wall-murals"].mural.alphaGain;
      Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.state.key = null; ES.update();
      check("0.60 tokens: behind the disc hidden (New); at 10 % seen with New, hidden with Current", n1 === true && n9 === false && c9 === true, JSON.stringify([n1, n9, c9]));
    }
    // 0.71.0 (the user): past the Frost threshold (0.5 by default) a token seen through the mural can't be seen.
    {
      const beside = { document: { id: "f71", x: 1530, y: 850, elevation: 0, width: 1, height: 1, flags: {} }, center: { x: 1580, y: 900 } };
      const setF = f => { if (f === undefined) delete ew.flags["penumbra-wall-murals"].mural.frost; else ew.flags["penumbra-wall-murals"].mural.frost = f; Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.state.key = null; ES.update(); };
      setF(0.2); const f3 = ES.hidesToken(beside);
      setF(0.8); const f8 = ES.hidesToken(beside);
      game.settings.set("penumbra-wall-murals", "frostHides", 1); const f8off = ES.hidesToken(beside);
      game.settings.set("penumbra-wall-murals", "frostHides", 0.3); setF(undefined);
      check("0.71 frost: seen through Frost 0.2; hidden through Frost 0.8 (threshold 0.3, 0.72.0); threshold 1: never", f3 === false && f8 === true && f8off === false, JSON.stringify([f3, f8, f8off]));
    }
    // 0.29.0: several eyes. A second controlled token off to the side (its line to the floor behind the disc passes
    // the wall's end): where its line of sight reaches, that floor is seen; with its los only round itself, not.
    {
      const box = (x0, y0, x1, y1) => ({ points: [x0, y0, x1, y0, x1, y1, x0, y1], contains: (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1 });
      const v2 = { document: { id: "v2", x: 950, y: 1400, elevation: 0, width: 1, height: 1, flags: { "wall-height": { tokenHeight: 12 } }, sight: { enabled: true } }, isOwner: true, hasSight: true, vision: { data: { x: 1000, y: 1450 }, los: box(0, 0, 3000, 3000) }, center: { x: 1000, y: 1450 } };
      const other = { document: { id: "o9", x: 1350, y: 850, elevation: 0, width: 1, height: 1, flags: {} }, center: { x: 1400, y: 900 } };
      const redraw = () => { ES.state.key = null; ES.update(); };
      canvas.tokens.controlled = [viewer, v2];
      redraw();
      check("0.29 eyes: two controlled tokens, two eyes", ES.eyeRigs().length === 2, ES.eyeRigs().length);
      check("0.29 eyes: the floor behind the disc seen by the second eye (its los reaches it)", shade(1400, 900) > 240, shade(1400, 900));
      check("0.29 eyes: the overlay leaves it as seen (the seeing eye's)", oshade(1400, 900) > 240, oshade(1400, 900));
      check("0.29 eyes: a token there not hidden (the second eye sees it)", ES.hidesToken(other) === false);
      // 0.35.0 (the user: two tokens selected, no blocking at all): both on the same side, both behind the disc:
      // what neither sees stays hidden; what one sees is seen.
      v2.vision.data = { x: 1450, y: 1450 }; v2.center = { x: 1450, y: 1450 };
      redraw();
      check("0.35 eyes: two eyes the same side, the floor behind the disc from both: still hidden", shade(1400, 900) < 20, shade(1400, 900));
      check("0.35 eyes: two eyes the same side, open floor: seen", shade(1220, 900) > 240, shade(1220, 900));
      v2.vision.data = { x: 1000, y: 1450 }; v2.center = { x: 1000, y: 1450 };
      v2.vision.los = box(900, 1350, 1100, 1550);
      redraw();
      check("0.29 eyes: the second eye's los only round itself: the floor behind the disc hidden again", shade(1400, 900) < 20, shade(1400, 900));
      check("0.29 eyes: outside both eyes' murals, still seen", shade(1220, 900) > 240, shade(1220, 900));
      check("0.29 eyes: and the token there hidden (the first eye blocked, the second can't see there)", ES.hidesToken(other) === true);
      check("0.29 eyes: the second eye itself never hidden", ES.hidesToken(v2) === false);
      canvas.tokens.controlled = [viewer];
      redraw();
      check("0.29 eyes: back to one eye, as before", shade(1400, 900) < 20 && shade(1400, 1120) > 240, `${shade(1400, 900)} ${shade(1400, 1120)}`);
    }
    // Against the CPU: the same lamp-at-the-eyes sums.
    {
      const p = ES.plan(), it = p.items.find(i => i.mural.ax === 1200);
      const flat = (u, v) => { const r = Math.hypot(u - 0.5, v - 0.5); return r < 0.25 ? [0x30 / 255, 0, 0, 1] : [0, 0, 0, 0]; };
      let worst = 0;
      for (const [x, y] of [[1400, 900], [1400, 1120], [1300, 800], [1500, 950], [1400, 1000], [1250, 700]]) {
        const want = G.transmissionAt(it.mural, p.rig, x, y, flat, { eye: true })[0];   // the eye texel (0.15.0)
        worst = Math.max(worst, Math.abs(want * 255 - shade(x, y)));
      }
      check("eye shadow: matches the CPU (a lamp at the eyes, the eye texel)", worst < 40, worst);
    }
    // 0.15.16 (the user: the edge "a tiny bit blurry and eroded" beside a wall's): on screen, a texel of about one
    // screen px whatever the zoom (quarter-octave steps), and the floor behind the disc still hidden.
    {
      canvas.stage = { scale: { x: 1.12 }, pivot: { x: 1400, y: 950 } };
      ES.update();
      const L = ES.state.layout;
      check("eye shadow: on screen, a texel of one screen px at most (zoom 1.12: 2^-¼ world px)", Math.abs(L.texel - 2 ** -0.25) < 1e-9 && L.texel * 1.12 <= 1.01, L.texel);
      check("eye shadow: at that texel, the floor behind the disc hidden, beside it seen", shade(1400, 900) < 20 && shade(1580, 900) > 240, `${shade(1400, 900)} ${shade(1580, 900)}`);
      canvas.stage.scale.x = 0.5; ES.update();
      check("eye shadow: zoomed out to 0.5, 2 world px (still one screen px)", ES.state.layout.texel === 2, ES.state.layout.texel);
      delete canvas.stage; ES.update();
    }
    // 0.15.19 (the user: a mural wall "bulging out" past the walls it joins, and fatter round a hole): no fade of the
    // eye shadow's own onto the viewer's side or past its ends; it starts on the wall's line (Foundry's blur softens it).
    {
      const mf = ew.flags["penumbra-wall-murals"].mural;
      Object.assign(mf, { scaleX: 0.5, scaleY: 0.5, fillOpacity: 1 });
      Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
      check("eye shadow: a solid stretch hides right behind the wall's line", shade(1250, 1194) < 30, shade(1250, 1194));
      check("eye shadow: nothing in front of the wall's line (no fade onto the viewer's side)", shade(1250, 1206) > 245 && shade(1250, 1203) > 245, `${shade(1250, 1206)} ${shade(1250, 1203)}`);
      for (const k of ["scaleX", "scaleY", "fillOpacity"]) delete mf[k];
      Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
    }
    // 0.15.18 (the user: a step where the eye shadow runs on from Foundry's own, blurred, sight edge): Foundry's
    // vision blur on our sprite too; what it hides blurred (so the filter's padding hides nothing), the mask darkened by it.
    {
      const made = [];
      canvas.blur = { enabled: true, strength: 6 };
      canvas.createBlurFilter = st => { const f = new PIXI.BlurFilter(st, 4); made.push(f); return f; };
      ES.update();
      const sp = ES.state.sprite;
      check("0.49.1 blur: the outline softened by our own Gaussian (no Foundry filter), the sprite multiplied in unfiltered", !sp.filters && sp.blendMode >= 7000 && made.length === 0 && ES.state.softDone === true, JSON.stringify([sp.filters?.length, made.length, ES.state.softDone]));
      // Render the vision mask (white: all seen) with our sprite in it, and read it back.
      const L = ES.state.layout, rt = PIXI.RenderTexture.create({ width: 2000, height: 1500 });
      const c = new PIXI.Container(), white = c.addChild(new PIXI.Graphics().beginFill(0xffffff).drawRect(0, 0, 2000, 1500).endFill());
      const host = c.addChild(new PIXI.Container());   // world px = the texture's px
      const was = sp.parent; host.addChild(sp);
      renderer.render(c, { renderTexture: rt, clear: true });
      const px = renderer.extract.pixels(rt), v = (x, y) => { const o = (y * 2000 + x) * 4; return Math.round(px[o] * px[o + 3] / 255); };   // premultiplied, as the mask holds it
      check("blur: behind the disc still hidden, beside it seen, outside the eye shadow's rect untouched", v(1400, 900) < 30 && v(1580, 900) > 225 && v(L.rect[0] - 2 > 950 ? L.rect[0] - 2 : 1840, 1300) > 245, `${v(1400, 900)} ${v(1580, 900)}`);
      // Across the disc's shadow edge: a ramp of greys (blurred), not a step.
      const row = []; for (let x = 1440; x <= 1600; x += 2) row.push(v(x, 900));
      // 0.49.0 (the user: the alpha inside the mural eroded and blurred): the disc is inside the mural: its edge sharp.
      check("0.49 blur: the disc's edge (inside the mural) kept sharp", row.filter(g => g > 40 && g < 215).length <= 2 && row.some(g => g < 20) && row.some(g => g > 240), row.join(","));
      // The mural's outline is soft as Foundry's own wall edge: solid all over, its shadow's far end ramps.
      {
        const mf = ew.flags["penumbra-wall-murals"].mural;
        // 0.67.0: 99 % solid (a mural letting nothing by at all is a plain wall now, no eye shadow of its own).
        mf.fillOpacity = 1; mf.alphaLift = 0.99;
        Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
        host.addChild(ES.state.sprite);
        renderer.render(c, { renderTexture: rt, clear: true });
        const q = renderer.extract.pixels(rt), w = (x, y) => { const o = (y * 2000 + x) * 4; return Math.round(q[o] * q[o + 3] / 255); };
        // Across the wall's line (the outline's near edge; the shadow fans out past the rect's sides here).
        const cols = []; for (let y = 1150; y <= 1260; y += 1) cols.push(w(1400, y));
        globalThis.__cols = cols.join(",");
        check("0.49 blur: the mural's outline soft, as Foundry's wall edge", cols.filter(g => g > 20 && g < 235).length >= 2 && cols.some(g => g < 20) && cols.some(g => g > 240), cols.join(","));
        // 0.49.1 (the user: a gap between the outline and its soft edge): one ramp, no lighter dip before it.
        {
          const lo = cols.findIndex(g => g < 20), hi = cols.findIndex((g, k) => k > lo && g > 240);
          const ramp = lo < 0 || hi < 0 ? [] : cols.slice(lo, hi + 1), dir = Math.sign((cols[hi] ?? 0) - (cols[lo] ?? 0));
          check("0.49.1 blur: across the outline one smooth ramp (no gap)", ramp.length > 2 && ramp.every((g, k) => k === 0 || (g - ramp[k - 1]) * dir >= -2), ramp.join(","));
        }
        delete mf.fillOpacity; delete mf.alphaLift;
        Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
      }
      check("0.49.1 blur: half Foundry's strength as a Gaussian, in the mask's texels", Math.abs((ES.stats.blur ?? 0) - 6 * 0.5 * Math.sqrt(1.056 / 2) / (L.texel * (canvas.stage?.scale?.x ?? 1))) < 1e-6, `${ES.stats.blur} ${L.texel}`);
      (was ?? vmask).addChild(sp); white.destroy(); rt.destroy(true);
      // 0.49.2: the user's test switches.
      {
        const rep = M.api?.eyeDebug?.({ overlay: false, mask: false }) ?? ES.eyeDebug({ overlay: false, mask: false });
        ES.update();
        const off = !ES.state.sprite.visible && (!ES.state.overlay || !ES.state.overlay.visible);
        (M.api?.eyeDebug ?? ES.eyeDebug)({ overlay: true, mask: true, soft: false }); ES.update();
        const sharp = !ES.state.sprite.filters && ES.state.softDone === false && ES.state.sprite.visible;
        const back = (M.api?.eyeDebug ?? ES.eyeDebug)({ soft: true }); ES.update();
        check("0.49.2 eyeDebug: mask and overlay off; soft off draws it sharp, unfiltered; all back on; a report", off && sharp && ES.state.sprite.visible && ES.state.softDone === true && !!back.flags && "blur" in back && "visionMask" in back, JSON.stringify([off, sharp, ES.state.softDone, Object.keys(rep ?? {})]));
      }
      // 0.50.0, the rebuild's step 1: the light's drawing from the eyes tints the view; nothing hidden.
      {
        game.settings.set("penumbra-wall-murals", "eyeBuild", "new"); ES.update();
        const ov = ES.state.overlay, sp2 = ES.state.sprite;
        // 0.77.0: the paint sprite, added right after the overlay (the view = behind × overlay + paint), the rebuild only.
        {
          // (The mock has no environment group to place the overlay in: a holder stands in for it.)
          const holder = new PIXI.Container(), wasP = ov?.parent ?? null;
          if (ov && !wasP) { holder.addChild(new PIXI.Container()); holder.addChild(ov); holder.addChild(new PIXI.Container()); ES.update(); }
          const pa = ES.state.paint, par = ov?.parent;
          check("0.77 paint: its sprite right after the overlay, added, shown with the rebuild", !!pa && pa.visible && pa.blendMode === PIXI.BLEND_MODES.ADD && par && pa.parent === par && par.getChildIndex(pa) === par.getChildIndex(ov) + 1 && ES.overlayMask()?.paint === ES.state.prt, JSON.stringify([!!pa, pa?.visible, pa?.blendMode, par && pa && par.getChildIndex(pa) - par.getChildIndex(ov), ES.state.paintOn, !!ov?.parent, ov?.visible, !!pa?.parent]));
          const n0 = ES.stats.paintAttached ?? 0, o0 = ES.stats.overlayAttached ?? 0; ES.update(); ES.update();
          check("0.77 paint: not moved again frame after frame", (ES.stats.paintAttached ?? 0) === n0 && (ES.stats.overlayAttached ?? 0) === o0, JSON.stringify([n0, ES.stats.paintAttached, o0, ES.stats.overlayAttached]));
          if (!wasP) { ov?.parent?.removeChild(ov); pa?.parent?.removeChild(pa); }
        }
        const rt2 = PIXI.RenderTexture.create({ width: 2000, height: 1500 });
        const c2 = new PIXI.Container(); c2.addChild(new PIXI.Graphics().beginFill(0xffffff).drawRect(0, 0, 2000, 1500).endFill());
        const wasO = ov?.parent; if (ov) c2.addChild(ov);
        renderer.render(c2, { renderTexture: rt2, clear: true });
        const q = renderer.extract.pixels(rt2), w2 = (x, y) => { const o = (y * 2000 + x) * 4; return q[o]; };
        check("0.50 step 1: the view tinted by the light's drawing from the eyes: dark behind the disc, clear beside it", w2(1400, 900) < 40 && w2(1580, 900) > 215, JSON.stringify([w2(1400, 900), w2(1580, 900)]));
        if (ov && wasO) wasO.addChild(ov);
        // Step 2 (0.51.0): the sprite hides what's solid only, sharp and unfiltered.
        {
          const c3 = new PIXI.Container(); c3.addChild(new PIXI.Graphics().beginFill(0xffffff).drawRect(0, 0, 2000, 1500).endFill());
          const wasS = sp2.parent; c3.addChild(sp2);
          renderer.render(c3, { renderTexture: rt2, clear: true });
          const q3 = renderer.extract.pixels(rt2), w3 = (x, y) => { const o = (y * 2000 + x) * 4; return q3[o]; };
          const edge = []; for (let x = 1440; x <= 1600; x += 2) edge.push(w3(x, 900));
          check("0.51 step 2: the disc (solid) hidden, beside it seen; sharp (no blur filter), its edge at most 2 greys", sp2.visible && !sp2.filters && w3(1400, 900) < 30 && w3(1580, 900) > 225 && edge.filter(g => g > 30 && g < 225).length <= 2, JSON.stringify([sp2.visible, !!sp2.filters, w3(1400, 900), w3(1580, 900), edge.join(",")]));
          if (wasS) wasS.addChild(sp2);
        }
        rt2.destroy(true);
        game.settings.set("penumbra-wall-murals", "eyeBuild", "current"); ES.update();
        check("0.50 step 1: back to current, the sprite shows again", ES.state.sprite.visible && !ES.state.noMask);
        check("0.77 paint: none with the old build", !ES.state.paint?.visible && !ES.overlayMask()?.paint);
      }
      delete canvas.blur; delete canvas.createBlurFilter;
      ES.update();
      check("blur: without Foundry's blur, multiplied in as before", !sp.filters && sp.blendMode >= 7000);
    }
    // 0.15.3 (the user: fog of war didn't follow it): while fog commits, Foundry's vision carries the eye mask, so
    // the floor the disc hides isn't recorded as explored; what was explored before stays explored.
    {
      const ES2 = await import("http://t/scripts/mural-eye-shadow.js");
      const vision = new PIXI.Container();
      const seen = vision.addChild(new PIXI.Graphics().beginFill(0xffffff).drawRect(1100, 500, 600, 1000).endFill());
      const explored = PIXI.RenderTexture.create({ width: 2000, height: 2000 });
      const old = new PIXI.Graphics().beginFill(0xffffff).drawRect(1350, 850, 100, 100).endFill();   // explored before, behind the disc
      renderer.render(old, { renderTexture: explored, clear: true });
      const was = canvas.visibility;
      canvas.visibility = { vision };
      window.__fogCommit = () => renderer.render(vision, { renderTexture: explored, clear: false });
      const c0 = ES2.stats.fogApplied;
      new foundry.canvas.perception.FogManager().commit();
      const px = renderer.extract.pixels(explored), e = (x, y) => px[(y * 2000 + x) * 4];
      const hid = [[1400, 800], [1400, 1000], [1300, 800], [1450, 700]].filter(([x, y]) => shade(x, y) < 20);
      check("fog: the floor the disc hides isn't explored", hid.length >= 2 && hid.every(([x, y]) => e(x, y) < 30), JSON.stringify(hid.map(([x, y]) => [x, y, shade(x, y), e(x, y)])));
      check("fog: beside it and nearer the wall, explored", e(1220, 900) > 225 && e(1580, 900) > 225 && e(1400, 1120) > 225, `${e(1220, 900)} ${e(1580, 900)} ${e(1400, 1120)}`);
      check("fog: explored before stays explored", e(1400, 900) > 225, e(1400, 900));
      check("fog: the mask drawn into the commit, then taken out again", ES2.stats.fogApplied === c0 + 1 && vision.children.length === 1 && vision.children[0] === seen && !vision.filters);
      // 0.57.0, the rebuild's step 4: fog records the same solid cut as the sight shadow.
      {
        game.settings.set("penumbra-wall-murals", "eyeBuild", "new"); ES.update();
        renderer.render(new PIXI.Graphics().beginFill(0).drawRect(0, 0, 2000, 2000).endFill(), { renderTexture: explored, clear: true });
        const c1 = ES2.stats.fogApplied;
        new foundry.canvas.perception.FogManager().commit();
        const pn = renderer.extract.pixels(explored), en = (x, y) => pn[(y * 2000 + x) * 4];
        check("0.57 fog (New): behind the disc not explored, beside it explored, the mask applied once", hid.every(([x, y]) => en(x, y) < 30) && en(1220, 900) > 225 && en(1580, 900) > 225 && ES2.stats.fogApplied === c1 + 1, JSON.stringify([hid.map(([x, y]) => en(x, y)), en(1220, 900), en(1580, 900), ES2.stats.fogApplied - c1]));
        // 0.73.0 (the user): past the Frost threshold (0.3), Frost × density above it explores nothing behind.
        {
          const mf = ew.flags["penumbra-wall-murals"].mural;
          const run = (lift, frost) => {
            mf.alphaLift = lift; mf.frost = frost;
            Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
            renderer.render(new PIXI.Graphics().beginFill(0).drawRect(0, 0, 2000, 2000).endFill(), { renderTexture: explored, clear: true });
            new foundry.canvas.perception.FogManager().commit();
            const q = renderer.extract.pixels(explored);
            return [q[(900 * 2000 + 1220) * 4], q[(900 * 2000 + 1580) * 4]];
          };
          const clear = run(0.5, 0.5), frosted = run(0.5, 0.8);
          delete mf.alphaLift; delete mf.frost;
          Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
          check("0.73 fog: half-dense glass: Frost 0.5 (0.5 × 0.5 = 0.25, under 0.3) explored; Frost 0.8 (0.4, over) not explored", clear.every(v => v > 225) && frosted.every(v => v < 30), JSON.stringify([clear, frosted]));
          const fl = ES2._test.fogLook({ frostSeen: 0.8, look: { frost: 0 } }, 0.3).look;
          check("0.73 fog: the fog's cut carries Frost and the threshold (none under it)", fl.fogFrost === 0.8 && fl.fogThr === 0.3 && ES2._test.fogLook({ frostSeen: 0.2, look: {} }, 0.3).look.fogFrost === undefined, JSON.stringify(fl));
        }
        game.settings.set("penumbra-wall-murals", "eyeBuild", "current"); ES.update();
        renderer.render(new PIXI.Graphics().beginFill(0).drawRect(0, 0, 2000, 2000).endFill(), { renderTexture: explored, clear: true });
        renderer.render(old, { renderTexture: explored, clear: false });
      }
      // 0.15.4: the commit draws the mask for the eyes as they are now (the ticker's copy may be a frame behind the
      // token, or not drawn yet after a redraw), over the whole vision being committed (not just the view).
      {
        const key0 = ES.state.key;
        viewer.vision.data.x = 1300; viewer.center.x = 1300;   // moved; the ticker hasn't run
        new foundry.canvas.perception.FogManager().commit();
        const fk = ES2._test.fog.key ?? "";
        check("fog: the commit's mask is for the eyes now, not the ticker's last", fk.includes("eye 1300.00,") && ES.state.key === key0, `${fk.slice(0, 80)} | ${String(key0).slice(0, 80)}`);
        const fr = ES2._test.fog.layout?.rect ?? [];
        check("fog: the commit's mask covers the vision's bounds", fr[0] <= 1100 && fr[1] <= 500 && fr[0] + fr[2] >= 1700 && fr[1] + fr[3] >= 1200, JSON.stringify(fr));
        viewer.vision.data.x = 1400; viewer.center.x = 1400;
      }
      // 0.15.11: a mural that lets a little sight by (Gain 0.9: 10 %) isn't explored commit by commit (30 a second
      // while a door moves): fog records seen or not, by the token's cut (SIGHT's Limited).
      {
        ew.flags["penumbra-wall-murals"].mural.alphaGain = 0.9;
        Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
        renderer.render(new PIXI.Graphics().beginFill(0).drawRect(0, 0, 2000, 2000).endFill(), { renderTexture: explored, clear: true });
        for (let i = 0; i < 12; i++) new foundry.canvas.perception.FogManager().commit();
        const px2 = renderer.extract.pixels(explored), e2 = (x, y) => px2[(y * 2000 + x) * 4];
        const hid2 = [[1400, 800], [1400, 1000], [1300, 800], [1450, 700]].filter(([x, y]) => shade(x, y) < 40);
        check("fog: 12 commits through 10 % sight leave it unexplored (no adding up)", hid2.length >= 2 && hid2.every(([x, y]) => e2(x, y) < 30) && e2(1580, 900) > 225, JSON.stringify(hid2.map(([x, y]) => [x, y, shade(x, y), e2(x, y)])));
        delete ew.flags["penumbra-wall-murals"].mural.alphaGain;
        Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
      }
      // No eye shadow drawing: the commit as Foundry has it.
      game.settings.set("penumbra-wall-murals", "eyeShadow", false);
      const ap = ES2.stats.fogApplied;
      new foundry.canvas.perception.FogManager().commit();
      check("fog: without the eye shadow, Foundry's own commit", ES2.stats.fogApplied === ap && vision.children.length === 1);
      game.settings.set("penumbra-wall-murals", "eyeShadow", true);
      // 0.17.2 (EWH's report: libWrapper unregistered the wrapper): Foundry's commit is called once on every path.
      {
        let calls = 0;
        window.__fogCommit = () => { calls++; renderer.render(vision, { renderTexture: explored, clear: false }); };
        const mf = ew.flags["penumbra-wall-murals"].mural, img0 = mf.image;
        // The light's copy loaded, the eye shadow's own copy (EYE_IMAGE px) still loading: a pending mural.
        game.settings.set("penumbra-wall-murals", "quality", "1");   // the light's copy 256 px, the eye's 512: two copies
        const slow = img0 + "#slow";
        M._test.images.set(`${slow}|${ES2.EYE_IMAGE}`, { src: slow, max: ES2.EYE_IMAGE, texture: null, error: null, promise: new Promise(() => {}) });
        mf.image = slow;
        Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush();
        await Promise.all([...M._test.images.values()].filter(e => e.src === slow && e.texture === null && e.max !== ES2.EYE_IMAGE).map(e => e.promise));
        Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush();
        renderer.render(new PIXI.Graphics().beginFill(0).drawRect(0, 0, 2000, 2000).endFill(), { renderTexture: explored, clear: true });
        const h0 = ES2.stats.fogHeld;
        new foundry.canvas.perception.FogManager().commit();
        const px3 = renderer.extract.pixels(explored);
        check("fog: an image still loading: Foundry's commit still called (once), recording nothing", calls === 1 && ES2.stats.fogHeld === h0 + 1 && px3[(900 * 2000 + 1580) * 4] < 30 && !vision.filters && vision.children.length === 1, `${calls} ${px3[(900 * 2000 + 1580) * 4]} held ${ES2.stats.fogHeld - h0} ${JSON.stringify(ES.plan({ bound: [0, 0, 2000, 2000] }) && Object.keys(ES.plan({ bound: [0, 0, 2000, 2000] })))} ${ES.plan()?.items?.map(i => i.wall)}`);
        mf.image = img0;
        game.settings.set("penumbra-wall-murals", "quality", "auto");
        Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
        calls = 0;
        const add = vision.addChild; vision.addChild = () => { throw new Error("boom"); };
        new foundry.canvas.perception.FogManager().commit();
        vision.addChild = add; ES2.stats.error = null;
        check("fog: our setup failing, Foundry's commit still called once, the vision as it was", calls === 1 && !vision.filters && vision.children.length === 1, calls);
        let thrown = 0; window.__fogCommit = () => { calls++; throw new Error("theirs"); };
        calls = 0;
        try { new foundry.canvas.perception.FogManager().commit(); } catch { thrown++; }
        check("fog: Foundry's commit throwing: called once, its error passed on, cleaned up", calls === 1 && thrown === 1 && !vision.filters && vision.children.length === 1, `${calls} ${thrown}`);
      }
      window.__fogCommit = null; canvas.visibility = was; explored.destroy(true);
    }
    // 0.15.6 (the user): a raised token looks down on the level's floor, not a floor at its own elevation. A window low
    // on the wall stayed under a floor at 5 ft, and only its top corner let sight by.
    {
      viewer.document.elevation = 5;
      const r = ES.eyeRig().rig;
      check("eye shadow: a raised token's floor is the level's, its eyes raised", r.floor === 0 && Math.abs(r.z - (5 + 0.9 * 12) * 20) < 1e-6, JSON.stringify([r.floor, r.z]));
      canvas.level = { elevation: { bottom: 2 } };
      check("eye shadow: the viewed level's floor", ES.eyeRig().rig.floor === 40, ES.eyeRig().rig.floor);
      // 0.15.13 (EWH 0.5.2): the floor from Enhanced Wall Height's floorAt for the viewer's vision source when it runs;
      // else its rule: the sweep's level's base elevation.
      delete canvas.level;
      viewer.vision.los = { level: { elevation: { base: 3, bottom: 1 } } };
      check("eye shadow: without EWH, the sweep's level's base elevation (EWH's rule)", ES.eyeRig().rig.floor === 60, ES.eyeRig().rig.floor);
      let asked = null;
      mods["enhanced-wall-height"] = { active: true, api: { floorAt: o => { asked = o?.source; return 4; } } };
      check("eye shadow: with EWH, its floorAt for the viewer's vision source", ES.eyeRig().rig.floor === 80 && asked === viewer.vision, ES.eyeRig().rig.floor);
      // 0.21.1 (EWH 0.6.2, Lean): each wall cast from EWH's leanPoint(vision source, a, b), cached until the eyes move.
      {
        const calls = [];
        mods["enhanced-wall-height"].api.leanPoint = (src, a, b) => { if (!a) return null; calls.push([src, a, b]); return { x: viewer.vision.data.x + 30, y: viewer.vision.data.y - 20 }; };   // an EWH before 0.6.5: no point without a wall
        const it = ES.plan()?.items?.[0];
        const n1 = calls.length; ES.plan();
        check("lean: a wall's eye shadow cast from EWH's leanPoint (vision source, the wall's ends), the eye's height kept", !!it && Math.abs(it.rig.x - (viewer.vision.data.x + 30)) < 1e-6 && Math.abs(it.rig.y - (viewer.vision.data.y - 20)) < 1e-6 && Math.abs(it.rig.z - ES.eyeRig().rig.z) < 1e-6 && calls[0]?.[0] === viewer.vision && Number.isFinite(calls[0]?.[1]?.x), JSON.stringify([it?.rig, calls.length]));
        check("lean: cached per wall until the eyes move", n1 > 0 && calls.length === n1, `${n1} ${calls.length}`);
        // 0.62.0: kept for one frame only, and keyed on the eye's height too (a lean from another elevation came back).
        ES.leanCache.frame = "an older frame"; ES.plan();
        check("0.62 lean: asked afresh on a new frame", calls.length > n1, `${n1} ${calls.length}`);
        check("0.62 lean: the cache key holds the eye's height", /^[-\d.]+,[-\d.]+,[-\d.]+\|/.test(ES.leanCache.key ?? ""), ES.leanCache.key);
        // 0.58.0 (EWH 0.6.5): leanPoint(source) with no wall, the eye's one point, is used for every wall.
        ES.leanCache.key = null; ES.leanCache.map.clear();
        mods["enhanced-wall-height"].api.leanPoint = (src, a, b) => a ? { x: 0, y: 0 } : { x: viewer.vision.data.x - 12, y: viewer.vision.data.y + 7 };
        const it2 = ES.plan()?.items?.[0];
        check("0.58 lean: EWH's one lean point per eye used (not the wall's)", !!it2 && Math.abs(it2.rig.x - (viewer.vision.data.x - 12)) < 1e-6 && Math.abs(it2.rig.y - (viewer.vision.data.y + 7)) < 1e-6, JSON.stringify(it2?.rig));
        delete mods["enhanced-wall-height"].api.leanPoint;
        ES.leanCache.key = null; ES.leanCache.map.clear();
      }
      // 0.40.0 (EWH 0.6.4): the eye's size follows EWH's lean fade at each wall (api.leanFade(source, a, b), 0–1).
      {
        const fades = [];
        mods["enhanced-wall-height"].api.leanFade = (src, a, b) => { fades.push([src, a, b]); return 0.25; };
        const it = ES.plan()?.items?.[0];
        check("0.40 lean fade: the eye's size is EWH's leanFade × the full eye (vision source, the wall's ends)", !!it && fades[0]?.[0] === viewer.vision && Number.isFinite(fades[0]?.[1]?.x) && Math.abs(it.eyeSize - 0.25 * 2 * (canvas.dimensions.distancePixels ?? canvas.dimensions.size / (canvas.dimensions.distance || 1))) < 1e-6, JSON.stringify([it?.eyeSize, fades.length]));
        mods["enhanced-wall-height"].api.leanFade = () => 0;
        check("0.40 lean fade: Lean off (0) is a point eye", ES.plan()?.items?.[0]?.eyeSize === 0);
        delete mods["enhanced-wall-height"].api.leanFade;
      }
      delete mods["enhanced-wall-height"]; delete viewer.vision.los;
      // With Wall Height active, the eye is its Token#losHeight (EWH's and Slow Doors' eye).
      mods["wall-height"] = { active: true }; viewer.losHeight = 17;
      check("eye shadow: with Wall Height, the eye at its losHeight", Math.abs(ES.eyeRig().rig.z - 17 * 20) < 1e-6, ES.eyeRig().rig.z);
      delete mods["wall-height"]; delete viewer.losHeight;
      viewer.document.elevation = 0;
    }
    // 0.15.12 (the user): on Level 2 (floor 20 ft) a wall on every level, standing from the ground, still hides what it
    // hides: the floor behind it is its own lowest level's (0), not the viewed level's.
    {
      const L = [{ id: "A", elevation: { bottom: 0, top: 20 } }, { id: "B", elevation: { bottom: 20, top: 40 } }];
      const wasLv = canvas.scene.levels; canvas.scene.levels = L; canvas.level = L[1];
      viewer.document.elevation = 25;
      ES.update();
      const it = ES.plan()?.items?.find(i => i.mural.ax === 1200);
      // 0.21.1 (the user's decision 11-28, as EWH and Slow Doors): the ground is the token's own level (20 ft), for every
      // mural: a wall standing below the viewer's floor hides nothing of it (0.15.12 used the wall's own floor, 0).
      check("levels: viewed from Level 2, the ground is the token's level (20 ft): a wall below it isn't drawn", ES.eyeRig().rig.floor === 400 && (!it || it.rig.floor === 400), JSON.stringify([it?.rig?.floor, ES.eyeRig().rig.floor]));
      canvas.scene.levels = wasLv; delete canvas.level; viewer.document.elevation = 0; ES.update();
    }
    // Unchanged: kept. The viewer moves: drawn again, the shadow moves with it.
    const d0 = ES.state.key, n0 = M._test.eyeTest.state.key && (await import("http://t/scripts/mural-eye-shadow.js")).stats.draws;
    ES.update();
    const st = (await import("http://t/scripts/mural-eye-shadow.js")).stats;
    check("eye shadow: nothing changed, kept", st.draws === n0 && ES.state.key === d0);
    viewer.vision.data.x = 1300; viewer.center.x = 1300;
    ES.update();
    check("eye shadow: the viewer moves, drawn again", st.draws === n0 + 1 && ES.state.key !== d0);
    // 0.19.0: the disc thinned by Gain (0x30 of sight by) and tinted: the floor behind is only dimmed, by the density.
    viewer.vision.data.x = 1400; viewer.center.x = 1400;
    ew.flags["penumbra-wall-murals"].mural.alphaGain = 1 - 0x30 / 255; ew.flags["penumbra-wall-murals"].mural.tint = "#ffe0e0";
    Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush();
    ES.update();
    // 0.20.0: Foundry's mask says seen (above Limited); the overlay holds how much: 1 − the density (a solid disc: no colour).
    check("eye shadow: a thinned disc is seen in Foundry's mask (above Limited)", shade(1400, 900) > 235, shade(1400, 900));
    // 0.27.0: read well inside the disc (the eye, 2 ft across, sees past its edge near 1400, 900).
    check("eye shadow overlay: the thinned disc lets 1 − its density by (0x30)", Math.abs(oshade(1400, 600) - 0x30) < 14 && Math.abs(oshade(1400, 600, 1) - oshade(1400, 600)) < 3, `${oshade(1400, 600)} ${oshade(1400, 600, 1)}`);
    check("eye shadow overlay: 1 beside the disc's shadow and nearer the wall", oshade(1220, 900) > 250 && oshade(1400, 1120) > 250, `${oshade(1220, 900)} ${oshade(1400, 1120)}`);
    check("eye shadow overlay: placed over the picture, multiplying", !!ES.state.overlay && ES.state.overlay.visible && ES.state.overlay.blendMode >= 7000, String(ES.state.overlay?.blendMode));
    // 0.21.0 (the user, v14: wall lines, doors and icons tinted; a wedge past the window): the environment's last
    // child, under the fog and the interface.
    {
      const envWas = canvas.environment, ifWas = canvas.interface;
      const env = new PIXI.Container(), iface = new PIXI.Container();
      env.addChild(new PIXI.Container()); canvas.stage?.addChild?.(env); canvas.stage?.addChild?.(iface);
      canvas.environment = env; canvas.interface = iface;
      ES.update();
      check("eye shadow overlay: the environment's last child, not in the interface", ES.state.overlay?.parent === env && env.children[env.children.length - 1] === ES.state.overlay && ES.state.overlay.parent !== iface, String(ES.state.overlay?.parent?.constructor?.name));
      env.addChild(new PIXI.Container()); ES.update();
      check("eye shadow overlay: kept last when something comes after it", env.children[env.children.length - 1] === ES.state.overlay);
      canvas.environment = envWas; canvas.interface = ifWas; env.parent?.removeChild(env); iface.parent?.removeChild(iface);
      ES.state.overlay?.parent?.removeChild(ES.state.overlay); ES.update();
    }
    // 0.14.4: Frost scatters the view beyond the glass, not the image on it: the eye shadow stays as it is.
    for (const fr of [0.05, 0.3, 0.75]) {
      ew.flags["penumbra-wall-murals"].mural.frost = fr;
      Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
      check(`eye shadow: Frost ${fr} doesn't wear it away`, Math.abs(oshade(1400, 600) - 0x30) < 14 && shade(1400, 600) > 235 && oshade(1220, 900) > 240, `${oshade(1400, 600)} ${shade(1400, 600)} ${oshade(1220, 900)}`);
    }
    // 0.21.0 (the user: Invert worked for light, not for sight): ticked, the disc (alpha 1) is clear and the clear
    // image round it solid, in Foundry's mask and the overlay alike.
    {
      const mf = ew.flags["penumbra-wall-murals"].mural;
      Object.assign(mf, { frost: 0, alphaGain: 1, tint: "#ffffff", alphaInvert: true });
      Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
      window.__invertProbe = { disc: [shade(1400, 900), oshade(1400, 900)], beside: [shade(1220, 900), oshade(1220, 900)], key: ES.state.key };
      check("eye shadow: Invert: the disc's shadow is seen, clear", shade(1400, 900) > 235 && oshade(1400, 900) > 240, JSON.stringify(window.__invertProbe));
      check("eye shadow: Invert: the clear image round the disc now hides", shade(1220, 900) < 30, JSON.stringify(window.__invertProbe));
      mf.alphaInvert = false;
      Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
      check("eye shadow: Invert off again: the disc hides", shade(1400, 900) < 30, shade(1400, 900));
      mf.alphaGain = 1 - 0x30 / 255; mf.tint = "#ffe0e0"; mf.frost = 0.75;
      Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
    }
    {
      // 0.14.4: while the eye shadow runs, the view through glass covers the whole pane (fog hides the rest).
      // 0.20.0: the eye shadow's overlay tints it, so the glass view keeps only Frost / Ripple there, untinted.
      const er = M._test.glassRegions().filter(r => r.id === "e1");
      const xs = er[0] ? [er[0].points[0], er[0].points[2]].sort((a, b) => a - b) : [];
      check("glass view: with the eye shadow, the whole pane (no untinted hole past the eye-level spans)", er.length === 1 && Math.abs(xs[0] - 1200) < 1 && Math.abs(xs[1] - 1600) < 1, JSON.stringify(er.map(r => r.points.slice(0, 4).map(Math.round))));
      check("glass view (0.20.0): with the eye shadow, Frost only: the overlay has the tint", er.length === 1 && er[0].tint.slice(0, 3).every(c => c === 1), JSON.stringify(er[0]?.tint));
    }
    delete ew.flags["penumbra-wall-murals"].mural.frost;
    Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
    {
      const er = M._test.glassRegions().filter(r => r.id === "e1");
      check("glass view (0.20.0): with the eye shadow and no Frost or Ripple, none (the overlay tints the pane once)", er.length === 0, JSON.stringify(er.map(r => r.tint)));
    }
    delete ew.flags["penumbra-wall-murals"].mural.alphaGain; delete ew.flags["penumbra-wall-murals"].mural.tint;
    Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
    // 0.14.1: while it runs it's the wall's only sight: its own edge lets sight by, no flat pieces on it.
    {
      const own = { id: "Wall.e1", a: { x: 1200, y: 1200 }, b: { x: 1600, y: 1200 }, sight: 20, light: 0, move: 20, sound: 20, direction: 0 };
      ew.object = { document: ew, edge: own }; own.object = ew.object;
      canvas.edges.set("Wall.e1", own);
      Hooks.callAll("updateWall", ew, { flags: { "penumbra-wall-murals": { mural: { sight: "image" } } } });
      const ep = () => [...canvas.edges.values()].filter(e => e._pwmPiece && e.id.includes(".e1."));
      await sleep(120); ES.update();
      check("eye shadow: running, the wall's sight is its: own edge lets sight by, no flat pieces", ES.state.active && own.sight === 0 && ep().length === 0, JSON.stringify([ES.state.active, own.sight, ep().length]));
      // It can't run (no vision mask): the flat pieces at eye level are back (the disc covers the eyes' row).
      const vm = canvas.masks; canvas.masks = {};
      ES.update(); await sleep(60);
      check("eye shadow: unable to run, the flat pieces back", !ES.state.active && ep().length >= 1 && own.sight === 0, ep().length);
      canvas.masks = vm; ES.update(); await sleep(60);
      check("eye shadow: running again, the pieces gone", ES.state.active && ep().length === 0);
      // Tokens: hidden when every line from the eyes to them is blocked.
      const CP = await import("http://t/scripts/card-preview.js");
      await new Promise(r => { CP.pixelsFor(disc, r); setTimeout(r, 300); });
      const vis = new foundry.canvas.groups.CanvasVisibility();
      const tokenAt = (x, y, tall = 5) => ({ document: { documentName: "Token", x: x - 50, y: y - 50, elevation: 0, width: 1, height: 1, flags: { "wall-height": { tokenHeight: tall } } }, center: { x, y } });
      const behind = tokenAt(1400, 900), beside = tokenAt(1150, 900), tall = tokenAt(1400, 900, 30), near = tokenAt(1400, 1350);
      check("tokens: one behind the disc is hidden", vis.testVisibility(behind.center, { object: behind }) === false);
      check("tokens: one beside it is seen", vis.testVisibility(beside.center, { object: beside }) === true);
      check("tokens: a tall one behind it is seen (its head over the disc)", vis.testVisibility(tall.center, { object: tall }) === true);
      check("tokens: one on the viewer's side is seen", vis.testVisibility(near.center, { object: near }) === true);
      // 0.24.0 (the user: a token pressed to a fence couldn't see one beyond it). 0.25.0: the eye has a size, what it
      // sees averaged over it (0.27.0: what its clearest part sees). Pickets 10 px wide every 20 px; the eye 4 px from
      // the fence, in front of a picket: from one point blocked, from the eye's clearest part seen.
      {
        const G = await import("http://t/scripts/mural-geometry.js");
        const W = 64, px = { data: new Uint8ClampedArray(W * 8 * 4), w: W, h: 8 };
        for (let y = 0; y < 8; y++) for (let x = 0; x < W; x++) if (x % 2 === 0) px.data[(y * W + x) * 4 + 3] = 255;
        const m = G.muralFrom({ ax: 0, ay: 200, bx: 640, by: 200, bottom: 0, top: 150 });
        const r = ES.eyeSizeAt({ x: 325, y: 196 }, { c: [0, 200, 640, 200] }) / 2;
        const list = [{ m, read: G.pixelReader(px), eye: { x: 325, y: 196 }, r }];
        const p = { x: 325, y: 600, z: 30 };
        check("0.24: token test, from one point at a picket the token beyond is blocked", ES.sightBetween(60, p, list) < 0.15, ES.sightBetween(60, p, list));
        const avg = ES.eyeSees(60, p, list);
        check("0.27: token test, the clearest part of the eye sees through the fence", avg > 0.9, avg);
        check("0.25: token test, so the token beyond is seen", ES.seenFrom(60, p, list) === true);
        // 0.28.0 (the user: as EWH's lean, none from 15 ft off, ramping up as the token nears): the eye's size by
        // distance to the wall (EYE_FADE). Mock: 20 px a ft.
        check("0.28: against the wall the eye is its full 2 ft", Math.abs(ES.eyeSizeAt({ x: 325, y: 200 }, { c: [0, 200, 640, 200] }) - 40) < 1e-9);
        check("0.28: 7.5 ft off, half that", Math.abs(ES.eyeSizeAt({ x: 325, y: 50 }, { c: [0, 200, 640, 200] }) - 20) < 1e-9);
        check("0.28: 15 ft off and further, a point", ES.eyeSizeAt({ x: 325, y: -100 }, { c: [0, 200, 640, 200] }) === 0 && ES.eyeSizeAt({ x: 325, y: -400 }, { c: [0, 200, 640, 200] }) === 0);
        const far = [{ ...list[0], eye: { x: 325, y: -200 }, r: 0 }];
        check("0.28: from 20 ft back, a point eye: through a picket blocked, as one point", ES.eyeSees(60, { x: 330, y: 600, z: 30 }, far) === ES.sightBetween(60, { x: 330, y: 600, z: 30 }, far));
      }
      // 0.15.20 (the user: with glass on a door, other doors' icons showed in the dark beyond it): a door's icon
      // (DoorControl: its wall) Foundry would show is hidden when the murals block every line to it.
      {
        const doorAt = (x, y, id = "dc") => ({ wall: { document: { id, c: [x - 50, y, x + 50, y], flags: { "wall-height": { bottom: 0, top: 6 } } } } });
        const behindD = doorAt(1400, 900), besideD = doorAt(1150, 900), nearD = doorAt(1400, 1350);
        check("doors: an icon behind the disc is hidden", vis.testVisibility({ x: 1400, y: 900 }, { object: behindD }) === false);
        check("doors: one beside it, or on the viewer's side, is seen", vis.testVisibility({ x: 1150, y: 900 }, { object: besideD }) === true && vis.testVisibility({ x: 1400, y: 1350 }, { object: nearD }) === true);
        const tall = doorAt(1400, 900, "dt"); tall.wall.document.flags["wall-height"].top = 60;
        check("doors: a tall door behind it, its top clearing the disc, is seen", vis.testVisibility({ x: 1400, y: 900 }, { object: tall }) === true);
        const own = doorAt(1400, 1200, "e1");
        check("doors: the mural's own wall doesn't hide its icon", vis.testVisibility({ x: 1400, y: 1200 }, { object: own }) === true);
      }
      check("tokens: the viewer itself, and things that aren't tokens, as Foundry says", vis.testVisibility(viewer.center, { object: viewer }) === true && vis.testVisibility({ x: 1400, y: 900 }, {}) === true);
      // 0.15.1: the timing probe (for Slow Doors' image bars) runs its four phases and the bench, and leaves things as they were.
      {
        const EM = await import("http://t/scripts/mural-eye-shadow.js");
        const was = { ready: canvas.ready, visibility: canvas.visibility, placeables: canvas.tokens.placeables };
        canvas.ready = true; canvas.visibility = vis; canvas.tokens.placeables = [behind, beside, near];
        canvas.app.ticker.start();
        const names = [];
        const rep = await EM.timeEyeShadow({ seconds: 0.25, bench: 3, onPhase: n => names.push(n) });
        canvas.app.ticker.stop();
        const ph = Object.fromEntries((rep?.phases ?? []).map(p => [p.name, p]));
        check("timing: four phases and the bench", names.join(",") === "asNow,everyFrame,paced,gpu,bench" && rep.active === true && rep.mask?.murals >= 1, JSON.stringify(names));
        check("timing: redrawn every frame when forced, paced fewer, kept when nothing changed", ph.everyFrame.redraws >= 3 && ph.gpu.redraws >= 3 && ph.asNow.redraws <= 1 && ph.paced.redraws <= ph.everyFrame.redraws, JSON.stringify((rep?.phases ?? []).map(p => [p.name, p.redraws, p.fps])));
        check("timing: paint and testVisibility timed", ph.gpu.paintMs?.mean > 0 && rep.bench.tokens === 3 && rep.bench.hidesTokenMsPerToken?.mean >= 0 && rep.bench.testVisibilityMsPerToken?.mean >= 0, JSON.stringify([ph.gpu.paintMs, rep.bench]));
        check("timing: off afterwards", EM._test.timing.on === false);
        console.log("timing (swiftshader, not a GPU): " + JSON.stringify({ gpu: ph.gpu.paintMs, hidesToken: rep.bench.hidesTokenMsPerToken, mask: rep.mask }));
        Object.assign(canvas, { ready: was.ready, visibility: was.visibility }); canvas.tokens.placeables = was.placeables;
      }
      game.settings.set("penumbra-wall-murals", "eyeShadow", false);
      check("tokens: Eye shadows off, as Foundry says", vis.testVisibility(behind.center, { object: behind }) === true);
      game.settings.set("penumbra-wall-murals", "eyeShadow", true);
      canvas.edges.delete("Wall.e1"); delete ew.object;
      for (const e of ep()) canvas.edges.delete(e.id);
    }
    // 0.15.5: image bars on Slow Doors' doors. A door (x 1700–1900 at y 1200) with Sight from the image and @door
    // (its own picture: the disc), Slow Doors' doorPieces giving its leaf: the eye shadow draws it, and tells Slow Doors.
    {
      const EM = await import("http://t/scripts/mural-eye-shadow.js");
      const api = game.modules.get("penumbra-wall-murals").api;
      const bars = { id: "bars", c: [1700, 1200, 1900, 1200], door: 1, ds: 0, light: 0, animation: { texture: disc },
        flags: { "penumbra-wall-murals": { mural: { image: "@door", sight: "image", blend: 3 } }, "wall-height": { bottom: 0, top: 10 } } };
      walls.push({ document: bars });
      const sdWas = mods["slow-doors"];
      mods["slow-doors"] = { active: true, api: { doorPieces: d => (d.id === "bars" ? { state: "closed", open: 0, pieces: [{ segment: [1700, 1200, 1900, 1200], u: [0, 1], bottom: 0, top: 10 }] } : null) } };
      canvas.scene.walls = { get: id => walls.find(w => w.document.id === id)?.document, *[Symbol.iterator]() { yield* walls.map(w => w.document); } };
      const told = [];
      const onTold = d => told.push(d?.id);
      Hooks.on("penumbraWallMurals.doorSightChanged", onTold);
      Hooks.callAll("updateWall", bars, { flags: bars.flags }); M.flush();
      ES.update();
      check("image bars: the door's leaf in the eye shadow", EM._test.doors.ids.has("bars") && ES.plan()?.items?.some(i => i.door && i.wall === "bars"), JSON.stringify([...EM._test.doors.ids]));
      check("image bars: coversDoorSight for the viewer whose eyes draw it (token, its vision source or document)", api.coversDoorSight("bars", viewer) === true && api.coversDoorSight("bars", { object: viewer }) === true && api.coversDoorSight("bars", viewer.document) === true);
      const other = { document: { documentName: "Token", id: "other" } };
      check("image bars: not for another vision source, nor with none given", api.coversDoorSight("bars", other) === false && api.coversDoorSight("bars") === false);
      check("image bars: a door it doesn't cover, false", api.coversDoorSight("d1", viewer) === false);
      check("image bars: Slow Doors told (doorSightChanged)", told.includes("bars"), JSON.stringify(told));
      // 0.21.0 (the user: after a reload a mural door blocked the view until opened): the first cover also tells
      // what a value change tells (glassChanged), once per canvas.
      {
        const gl = []; const onG = d => gl.push(d?.id);
        Hooks.on("penumbraWallMurals.glassChanged", onG);
        EM._test.doors.announced.delete("bars"); EM._test.doors.ids.delete("bars");
        const a0 = EM.stats.doorsAnnounced;
        ES.update(); ES.update();
        check("image bars: a door's first cover tells glassChanged once", EM.stats.doorsAnnounced === a0 + 1 && gl.filter(x => x === "bars").length === 1, JSON.stringify([EM.stats.doorsAnnounced - a0, gl]));
        Hooks.off("penumbraWallMurals.glassChanged", onG);
      }
      check("image bars: castsDoorLight while its leaf is cast", api.castsDoorLight("bars") === true && api.castsDoorLight(bars) === true);
      // 0.15.19 (Slow Doors): drawsDoorSight: the door's mural on with Sight from the image, whatever its Glass.
      check("drawsDoorSight: on, Sight from the image", api.drawsDoorSight("bars") === true && api.drawsDoorSight(bars) === true && api.drawsDoorSight("d1") === false);
      bars.flags["penumbra-wall-murals"].mural.sight = "wall";
      check("drawsDoorSight: Sight as the wall, false", api.drawsDoorSight("bars") === false);
      bars.flags["penumbra-wall-murals"].mural.sight = "image"; bars.flags["penumbra-wall-murals"].mural.enabled = false;
      check("drawsDoorSight: the mural off, false", api.drawsDoorSight("bars") === false);
      delete bars.flags["penumbra-wall-murals"].mural.enabled;
      // 0.16.1 (Slow Doors 1.47.28: no Bars Image any more): the 3D bars switch on any door with Slow Doors: the mural
      // on, Sight from the image, a picture of its own (empty: the door's own image).
      {
        const f3 = document.createElement("form");
        f3.innerHTML = `<fieldset><select name="light"><option value="20" selected>Normal</option><option value="0">None</option></select><select name="door"><option value="1" selected>Door</option></select></fieldset><footer class="form-footer"></footer>`;
        document.body.append(f3);
        const d3 = { id: "b3", door: 1, c: [0, 0, 200, 0], animation: { texture: disc }, flags: { "penumbra-wall-murals": { mural: { image: "", enabled: false } } } };
        Hooks.callAll("renderWallConfig", { document: d3, element: f3, setPosition() {} }, f3);
        const q = k => f3.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`);
        // 0.24.0 (the user): no 3D bars box; the Mural box, Sight and Image do it.
        check("0.24: no 3D bars box on a door; no @bars button", !f3.querySelector(".pwm-bars3d") && f3.querySelector(".pwm-bars-image")?.hidden === true);
        q("image").value = "@door"; q("image").dispatchEvent(new Event("change", { bubbles: true }));
        check("0.24: an image on a door turns the mural on", q("enabled").checked === true);
        Hooks.callAll("closeWallConfig", { document: d3 });
        f3.remove();
        const sdWas3 = mods["slow-doors"]; delete mods["slow-doors"];
        mods["slow-doors"] = sdWas3;
      }
      // 0.15.8 (Slow Doors' probe): a moving leaf. Its pieces change (edgesChanged) and Slow Doors' sweep asks before
      // our next update: still true, worked out now; the frame's render then draws the leaf where it is now.
      {
        const sdPieces = mods["slow-doors"].api.doorPieces;
        let seg = [1700, 1200, 1800, 1200];
        mods["slow-doors"].api.doorPieces = d => (d.id === "bars" ? { state: "moving", open: 0.5, live: true, pieces: [{ segment: seg, u: [0, 0.5], bottom: 0, top: 10 }] } : null);
        Hooks.callAll("slowDoors.edgesChanged", bars);
        check("moving door: covered while its pieces change, before our next update", api.coversDoorSight("bars", viewer) === true);
        const before = ES.state.key;
        renderer.render(new PIXI.Container());   // a frame to the screen: prerender brings the eye shadow up to date
        const leaf = ES.plan()?.items?.find(i => i.door && i.wall === "bars")?.mural;
        check("moving door: drawn for the leaf where it is now, before the frame renders", ES.state.key === ES.plan()?.key && Math.round(leaf?.bx) === 1800, JSON.stringify([leaf?.ax, leaf?.bx]));
        // Foundry rebuilds its vision mask mid-frame (our sprite out of it): back before the render.
        vmask.removeChild(ES.state.sprite);
        renderer.render(new PIXI.Container());
        check("moving door: our sprite back in Foundry's vision mask, last, before the render", vmask.children.at(-1) === ES.state.sprite && ES.state.sprite.visible);
        // Slid almost into the wall, then a frame later a little more: true each time it's asked (no flicker).
        const seen = [];
        for (const x of [1710, 1705, 1702]) { seg = [1700, 1200, x, 1200]; Hooks.callAll("slowDoors.edgesChanged", bars); seen.push(api.coversDoorSight("bars", viewer)); }
        check("moving door: no flicker while it opens", seen.every(Boolean), JSON.stringify(seen));
        // 0.15.9 (Slow Doors' probe): a Slide leaf as Slow Doors hands it: a at the wall end it slides into, b sliding
        // toward a, u = [open, 1]. The disc (the picture's middle) slides with the leaf: half open, it's at the wall end.
        {
          let open = 0, live = false;
          mods["slow-doors"].api.doorPieces = d => (d.id === "bars" ? { state: live ? "moving" : "closed", open, live, pieces: [{ segment: [1900, 1200, 1900 - 200 * (1 - open), 1200], u: [open, 1], bottom: 0, top: 10 }] } : null);
          viewer.vision.data.x = 1800; viewer.center.x = 1800;   // in front of the door (the mock scene ends at x 2000)
          const at = () => { Hooks.callAll("slowDoors.edgesChanged", bars); renderer.render(new PIXI.Container()); };
          const row = () => Array.from({ length: 15 }, (_, i) => 1640 + 25 * i).map(x => shade(x, 1000));
          at(); const shut = row();
          live = true; open = 0.5;
          Hooks.callAll("slowDoors.edgesChanged", bars);
          check("sliding leaf: redrawn there and then on edgesChanged (before Slow Doors' sweep and Foundry's vision redraw)", ES.state.key === ES.plan()?.key);
          renderer.render(new PIXI.Container());
          const half = row();
          // Shut: the disc's shadow straight behind the door's middle (x 1715–1865 here); half open: u [0.5, 1] from the
          // wall end, so the disc's right half sits at the wall end and its shadow moves with it (x 1890 on).
          const dark = r => r.map((v, i) => (v < 40 ? 1640 + 25 * i : null)).filter(v => v !== null);
          const ds = dark(shut), dh = dark(half);
          check("sliding leaf: the shadow slides with the leaf (u = [open, 1] from the wall end)", ds.length >= 4 && ds[0] < 1760 && dh.length >= 2 && dh[0] >= 1880 && !dh.some(x => x < 1880), JSON.stringify({ ds, dh }));
          // Foundry renders its vision mask with our sprite taken out: the mask's render puts it back first.
          vmask.removeChild(ES.state.sprite);
          vmask.render(renderer);
          check("vision mask: rendered with our sprite in it, last, even after its children were rebuilt", vmask.children.at(-1) === ES.state.sprite);
          // The probe for Slow Doors: a row per change, frame by frame.
          const pr = api.probeDoor("bars", { seconds: 0.3 });
          for (const o of [0.6, 0.7]) { open = o; Hooks.callAll("slowDoors.edgesChanged", bars); renderer.render(new PIXI.Container()); await new Promise(r => setTimeout(r, 30)); }
          const rep2 = await pr;
          check("probe: rows with what Slow Doors said, what was drawn, current, covers, sprite", rep2.rows.length >= 2 && rep2.rows.every(r => r.current && r.covers && r.sprite && r.drawn.length === 1) && rep2.rows.at(-1).drawn[0][4] === 0.7, JSON.stringify(rep2.rows.slice(-2)));
          live = false;
          viewer.vision.data.x = 1400; viewer.center.x = 1400;
        }
        // 0.15.10 (the user, a raised token at a swinging door): the wall above the doorway (the lintel) stays while the
        // door moves, also when the moving answer leaves out the doorway; and its shadow is there at rest.
        {
          const wasH = bars.flags["wall-height"].top; bars.flags["wall-height"].top = 11;
          let swing = 0, withDoorway = true;
          mods["slow-doors"].api.doorPieces = d => {
            if (d.id !== "bars") return null;
            const ang = swing * Math.PI / 2, seg = [1700, 1200, 1700 + 200 * Math.cos(ang), 1200 + 200 * Math.sin(ang)];
            return { state: swing ? "moving" : "closed", open: swing, live: !!swing, ...(withDoorway ? { doorway: { bottom: 0, top: 8 } } : {}), pieces: [{ segment: seg, u: [0, 1] }] };
          };
          viewer.vision.data.x = 1800; viewer.center.x = 1800; viewer.document.elevation = 10;
          const lintel = () => ES.plan()?.items?.find(i => i.door && i.wall === "bars" && i.mural.solid)?.mural;
          Hooks.callAll("updateWall", bars, { flags: bars.flags }); Hooks.callAll("slowDoors.edgesChanged", bars); renderer.render(new PIXI.Container());
          check("lintel: at rest, the wall above the doorway (8–11 ft) is in the eye shadow, and its shadow hides the floor beyond", !!lintel() && Math.round(lintel().bottom) === 160 && Math.round(lintel().top) === 220 && shade(1800, 980) < 60, `${lintel()?.bottom} ${lintel()?.top} ${shade(1800, 980)}`);
          // 0.15.16 (the user: the lintel below the eyes, at Fill Opacity 0.9, lighter and softer than a wall): sight
          // below Limited is none, so 10 % through hides fully, as Foundry's own walls do.
          bars.flags["penumbra-wall-murals"].mural.fillOpacity = 0.9;
          Hooks.callAll("updateWall", bars, { flags: bars.flags }); Hooks.callAll("slowDoors.edgesChanged", bars); renderer.render(new PIXI.Container());
          check("lintel: Fill Opacity 0.9 (10 % through, under Limited) hides fully, as a wall", shade(1800, 980) < 6, shade(1800, 980));
          delete bars.flags["penumbra-wall-murals"].mural.fillOpacity;
          Hooks.callAll("updateWall", bars, { flags: bars.flags }); Hooks.callAll("slowDoors.edgesChanged", bars); renderer.render(new PIXI.Container());
          swing = 0.4; withDoorway = false;
          Hooks.callAll("slowDoors.edgesChanged", bars); renderer.render(new PIXI.Container());
          check("lintel: swinging, with no doorway in the moving answer, the lintel stays", !!lintel() && Math.round(lintel().bottom) === 160 && shade(1800, 980) < 60, `${lintel()?.bottom} ${shade(1800, 980)}`);
          // 0.15.14: open, the leaf gone, the lintel still drawn: covered (EWH then leaves Slow Doors' lintel to us).
          const sdOpen = mods["slow-doors"].api.doorPieces;
          mods["slow-doors"].api.doorPieces = d => (d.id === "bars" ? { state: "open", open: 1, live: false, doorway: { bottom: 0, top: 8 }, pieces: [] } : null);
          Hooks.callAll("slowDoors.edgesChanged", bars); renderer.render(new PIXI.Container());
          check("lintel: open, no leaf, the lintel drawn: still covered (no second, crisp strip from EWH)", !!lintel() && api.coversDoorSight("bars", viewer) === true && api.castsDoorLight("bars") === false);
          mods["slow-doors"].api.doorPieces = sdOpen;
          withDoorway = true; swing = 0;
          viewer.vision.data.x = 1400; viewer.center.x = 1400; viewer.document.elevation = 0; bars.flags["wall-height"].top = wasH;
        }
        mods["slow-doors"].api.doorPieces = sdPieces;
        Hooks.callAll("slowDoors.edgesChanged", bars); M.flush(); ES.update();
      }
      check("image bars: no flat sight pieces of ours on the door", ![...(canvas.edges?.values?.() ?? [])].some(e => e._pwmPiece && String(e.id).includes(".bars.")));
      // The setting off: no longer covered, Slow Doors told (its flat bars back).
      told.length = 0;
      game.settings.set("penumbra-wall-murals", "eyeShadow", false); ES.update();
      check("image bars: Eye shadows off, false and Slow Doors told", api.coversDoorSight("bars", viewer) === false && told.includes("bars"));
      game.settings.set("penumbra-wall-murals", "eyeShadow", true); ES.update();
      // Another viewer's eyes: told again; the old viewer no longer covered.
      told.length = 0;
      const second = { document: { ...viewer.document, id: "second", documentName: "Token" }, isOwner: true, vision: { data: { x: 1800, y: 1450 } }, center: { x: 1800, y: 1450 } };
      canvas.tokens.controlled = [second]; ES.update();
      check("image bars: another token's eyes: it alone, Slow Doors told", api.coversDoorSight("bars", second) === true && api.coversDoorSight("bars", viewer) === false && told.includes("bars"));
      canvas.tokens.controlled = [viewer]; ES.update();
      // 0.16.1 (Slow Doors 1.47.28): any picture of the mural's own is the door's bars.
      bars.flags["penumbra-wall-murals"].mural.image = disc;
      Hooks.callAll("updateWall", bars, { flags: bars.flags }); M.flush(); ES.update();
      check("image bars: a picture of its own (not @door) covers too", api.coversDoorSight("bars", viewer) === true && EM._test.doors.ids.has("bars"));
      // Slow Doors 1.47.27 drops every piece while covered: a piece it gives no picture slice (u) for means not covered.
      {
        const sdp = mods["slow-doors"].api.doorPieces;
        mods["slow-doors"].api.doorPieces = d => { const r = sdp(d); return r ? { ...r, pieces: [...r.pieces, { segment: [1700, 1200, 1750, 1250], u: null }] } : r; };
        Hooks.callAll("slowDoors.edgesChanged", bars); M.flush(); ES.update();
        check("image bars: a piece with no u (not drawn), not covered", api.coversDoorSight("bars", viewer) === false && !EM._test.doors.ids.has("bars"));
        mods["slow-doors"].api.doorPieces = sdp;
        Hooks.callAll("slowDoors.edgesChanged", bars); M.flush(); ES.update();
      }
      // 0.15.7: "@bars", Slow Doors' Bars Image (doorPieces' barsImage), or that image's own path: covered too.
      const sdBars = mods["slow-doors"].api.doorPieces;
      let barsImage = disc;
      mods["slow-doors"].api.doorPieces = d => { const r = sdBars(d); return r ? { ...r, barsImage } : r; };
      for (const [img, label] of [["@bars", "@bars"], [disc, "the Bars Image's own path"]]) {
        bars.flags["penumbra-wall-murals"].mural.image = img;
        Hooks.callAll("updateWall", bars, { flags: bars.flags }); M.flush(); ES.update();
        check(`image bars: ${label}, covered`, api.coversDoorSight("bars", viewer) === true && M.imageSrc(bars) === disc, M.imageSrc(bars));
      }
      const rep = api.diagnose().eyeShadow.doors.find(r => r.wall === "bars");
      check("diagnose: doors is an array of { wall, image, picture, covered, viewer, why }", Array.isArray(api.diagnose().eyeShadow.doors) && rep && ["wall", "image", "picture", "covered", "viewer", "why"].every(k => k in rep));
      check("image bars: diagnose says it's covered and for whom", rep?.covered === true && rep.why === "covered", JSON.stringify(rep));
      barsImage = null;
      bars.flags["penumbra-wall-murals"].mural.image = "@bars";
      Hooks.callAll("updateWall", bars, { flags: bars.flags }); M.flush(); ES.update();
      check("image bars: @bars with no Bars Image, none", api.coversDoorSight("bars", viewer) === false && api.castsDoorLight("bars") === false);
      mods["slow-doors"].api.doorPieces = sdBars;
      // The mural off: castsDoorLight false.
      bars.flags["penumbra-wall-murals"].mural.image = "@door"; bars.flags["penumbra-wall-murals"].mural.enabled = false;
      Hooks.callAll("updateWall", bars, { flags: bars.flags }); M.flush(); ES.update();
      check("image bars: the mural off, castsDoorLight false, not covered", api.castsDoorLight("bars") === false && api.coversDoorSight("bars", viewer) === false);
      // Without Slow Doors: none (a core door's edge is Foundry's).
      delete bars.flags["penumbra-wall-murals"].mural.enabled;
      mods["slow-doors"] = sdWas;
      Hooks.callAll("updateWall", bars, { flags: bars.flags }); M.flush(); ES.update();
      check("image bars: without Slow Doors, none", !EM._test.doors.ids.has("bars"));
      Hooks.off("penumbraWallMurals.doorSightChanged", onTold);
      walls.splice(walls.findIndex(w => w.document === bars), 1);
      Hooks.callAll("deleteWall", bars); M.flush(); ES.update();
    }
    // Off: the setting, no viewer, or Sight as the wall: nothing drawn into the vision mask.
    game.settings.set("penumbra-wall-murals", "eyeShadow", false);
    ES.update();
    check("eye shadow: the setting off, none", !ES.state.on && ES.state.sprite.visible === false);
    game.settings.set("penumbra-wall-murals", "eyeShadow", true);
    canvas.tokens.controlled = [];
    ES.update();
    check("eye shadow: no viewer (a GM, nothing selected), none", !ES.state.on);
    canvas.tokens.controlled = [viewer];
    ew.flags["penumbra-wall-murals"].mural.sight = "wall";
    Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush();
    ES.update();
    check("eye shadow: Sight as the wall, none from this mural", !ES.plan()?.items?.some(i => i.mural.ax === 1200));
    delete canvas.masks;
    ES.update();
    check("eye shadow: no vision mask (another Foundry), nothing, no error", !ES.state.on && !(await import("http://t/scripts/mural-eye-shadow.js")).stats.error);
    walls.splice(walls.findIndex(w => w.document === ew), 1);
    canvas.tokens.controlled = [];
  }

  // ---- 0.18.0: glass glow and the background's level, from Penumbra (lightAppears, filterLevel), read live ----
  {
    const pen = game.modules.get("penumbra"), was = pen.api;
    flushAll();
    let appears = 0.3, level = 0.25;
    pen.api = { ...(was ?? {}), lightAppears: s => (s === lamp ? appears : 1), filterLevel: s => (s === lamp ? level : 1) };
    game.modules.get("penumbra-wall-murals").api.refresh(); flushAll();
    const U = k => lamp.layers[k].shader.uniforms;
    check("glow: illumination and coloration take Glow ÷ how bright the light shows", Math.abs(U("illumination").penumbraMuralGain - 1 / 0.3) < 1e-6 && Math.abs(U("coloration").penumbraMuralGain - 1 / 0.3) < 1e-6, U("illumination").penumbraMuralGain);
    check("glow: the background takes no gain, its level by Brightness instead", U("background").penumbraMuralGain === 1 && U("background").penumbraMuralLevel === 0.25 && U("illumination").penumbraMuralLevel === 1);
    // The Lighting Multiplier changed: read again, nothing redrawn.
    appears = 0.6; const d0 = M._test.stats.draws;
    Hooks.callAll("clientSettingChanged", "penumbra.general.brightnessAt");
    check("glow: Penumbra's Lighting Multiplier changing, read again (no redraw)", Math.abs(U("illumination").penumbraMuralGain - 1 / 0.6) < 1e-6 && M._test.stats.draws === d0);
    // Glow on the mural: the light's gain follows its strongest.
    mural.flags["penumbra-wall-murals"].mural.glow = 2;
    Hooks.callAll("updateWall", mural, { flags: mural.flags }); flushAll();
    check("glow: the mural's Glow 2 doubles it (capped at 4)", Math.abs(U("illumination").penumbraMuralGain - 2 / 0.6) < 1e-6);
    appears = 0; Hooks.callAll("clientSettingChanged", "penumbra.general.brightnessAt");
    check("glow: never past 4", U("illumination").penumbraMuralGain === 4);
    delete mural.flags["penumbra-wall-murals"].mural.glow;
    pen.api = was;
    Hooks.callAll("updateWall", mural, { flags: mural.flags }); game.modules.get("penumbra-wall-murals").api.refresh(); flushAll();
    check("glow: without Penumbra's names, gain and level 1", U("illumination").penumbraMuralGain === 1 && U("background").penumbraMuralLevel === 1);
  }

  // Tear down: masks freed.
  Hooks.callAll("canvasTearDown");
  check("tear down: masks freed", !M._test.stateOf(lamp).rt);
  return out;
});

await browser.close();
// 0.17.0: the preview window's card, to look at (test/out/preview-*.png).
fs.mkdirSync(path.join(root, "test/out"), { recursive: true });
for (const [name, url] of Object.entries(result.shots ?? {})) fs.writeFileSync(path.join(root, `test/out/${name}.png`), Buffer.from(url.split(",")[1], "base64"));
if (result.fails.length) { console.log(result.fails.join("\n")); console.log(`mock: ${result.passed} passed, ${result.fails.length} FAILED`); process.exit(1); }
console.log(`mock: ${result.passed} passed`);
