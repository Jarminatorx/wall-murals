// A stubbed Foundry 14: settings, hooks, PointLightSource and a small ApplicationV2.
const hooks = {};
window.Hooks = {
  once: (n, f) => (hooks[n] ??= []).push(f), on: (n, f) => { (hooks[n] ??= []).push(f); return f; },
  off: (n, f) => { hooks[n] = (hooks[n] ?? []).filter(g => g !== f); },
  callAll: (n, ...a) => (hooks[n] ?? []).forEach(f => f(...a))
};
const settings = {};
// Wall Profile's answers from its own flags, by its default settings. Its lean is off centre by nothing and fades in a straight line over 15 ft.
const ownHeights = doc => doc?.flags?.["wall-profile"] ?? {};
const orElse = (value, fallback) => (Number.isFinite(value) ? value : fallback);
const wallProfile = {
  heightsApply: () => true,
  defaultWallHeight: () => 0,
  getWallBounds: wall => ({ bottom: orElse(ownHeights(wall).bottom, -Infinity), top: orElse(ownHeights(wall).top, Infinity) }),
  sweepBounds: wall => wallProfile.getWallBounds(wall),
  wallBoundsUpdate: (bottom, top) => ({ "flags.wall-profile.bottom": orElse(bottom, null), "flags.wall-profile.top": orElse(top, null) }),
  heightsChanged: changes => !!changes?.flags?.["wall-profile"],
  wallConfigSection: root => root.querySelector('[name="flags.wall-profile.top"]')?.closest("fieldset") ?? null,
  eye(token) {
    const doc = token.document ?? token;
    return (doc.elevation || 0) + (ownHeights(doc).tokenHeight ?? 0.89 * 5 * Math.max(doc.width ?? 1, doc.height ?? 1));
  },
  floorAt({ level, source } = {}) {
    const at = (level ?? source?.los?.level ?? canvas.level)?.elevation;
    return Number(at?.base ?? at?.bottom ?? 0);
  },
  leanPoint: source => ({ x: source.data.x, y: source.data.y })
};
// Penumbra's answers for a plain lamp; a light's object may carry others in `reading`. test/e2e/lights.spec.js checks the real ones.
window.__quality = 3;
const penumbra = {
  qualityLevel: () => window.__quality,
  readLight(source) {
    const { x, y } = source.data, z = source.object?.document?.elevation ?? 0;
    return { type: "point", x, y, z: z > 0 ? z : null, floor: 0, radius: source.radius, direction: null, bulb: null, ...source.object?.reading };
  },
  provideShade: (id, shadeOf) => { window.__shadeOf = shadeOf; return { changed: () => {}, withdraw: () => {} }; }
};
const mods = { "penumbra-wall-murals": {}, penumbra: { active: true, api: penumbra }, "wall-profile": { active: true, api: wallProfile } };
window.game = {
  settings: { register: (m, k, o) => { settings[k] = o.default; }, get: (m, k) => settings[k], set: (m, k, v) => { settings[k] = v; } },
  i18n: { localize: k => k, format: k => k },
  user: { isGM: true },
  modules: { get: id => mods[id] }
};
// lib-wrapper is required, so the module always finds it.
window.libWrapper = { register(id, path, fn) {
  const keys = path.split("."), method = keys.pop(), owner = keys.reduce((o, k) => o[k], globalThis), original = owner[method];
  owner[method] = function (...args) { return fn.call(this, original.bind(this), ...args); };
} };
window.CONST = { WALL_DOOR_STATES: { CLOSED: 0, OPEN: 1, LOCKED: 2 }, EDGE_SENSE_TYPES: { NONE: 0, LIMITED: 10, NORMAL: 20, PROXIMITY: 30, DISTANCE: 40 } };
window.foundry = { utils: { hasProperty: (o, p) => p.split(".").reduce((x, k) => (x == null ? undefined : x[k]), o) !== undefined } };
class FakeShader {
  static _createFragmentShader() { return "#version 300 es\nprecision mediump float;\nin vec2 vUvs;\nout vec4 fragColor;\nvoid main() {\n  fragColor = vec4(1.0);\n}"; }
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
foundry.canvas = { sources: { PointLightSource }, groups: { CanvasVisibility: class { tokenVision = true; testVisibility(point, options = {}) { return true; } } },
  perception: { FogManager: class { commit() { return window.__fogCommit?.(); } } } };
foundry.documents = { WallDocument: class { initializeEdge() {} } };
window.CONFIG = { Canvas: { fogManager: foundry.canvas.perception.FogManager } };
window.__PointLightSource = PointLightSource;
// Foundry's file picker, as a text field.
customElements.define("file-picker", class extends HTMLElement {
  #input = document.createElement("input");
  connectedCallback() {
    this.#input.type = "text";
    this.#input.value = this.getAttribute("value");
    this.append(this.#input);
  }
  get name() { return this.getAttribute("name"); }
  get value() { return this.#input.value; }
  set value(value) { this.#input.value = value; }
});
// A small ApplicationV2 (0.17.0: the preview window): a frame with a title and a content section, the subclass's
// _renderHTML / _replaceHTML / _onRender / _onPosition / _onClose called as v13+ does.
foundry.applications = { api: { DialogV2: { confirm: async () => true }, ApplicationV2: class {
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
