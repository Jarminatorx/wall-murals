/**
 * Penumbra – Wall Murals (prototype): an image on a wall casts its shadow from
 * every light, with or without Penumbra.
 *
 * - A mural is a wall with flags["penumbra-wall-murals"].mural = { image,
 *   glass, thickness, height }. It stands from the wall's bottom to its top
 *   (Wall Height's flags; without a top: its own Height, else the world's
 *   Mural height), along the wall from its end a to its end b, centred on the
 *   wall's line and `thickness` deep.
 * - Each light that reaches a mural gets a small mask (mural-render.js): how
 *   much light, and what colour, gets past its murals to each floor point.
 *   Its shaders multiply their output by it. Only lights with a mural in reach
 *   have one; it's redrawn when the light changes (moves, orbits) or a mural
 *   does, just before the canvas renders.
 * - Visual only: Foundry's vision, movement and lighting rules never see it.
 *   The wall itself keeps whatever restrictions it has (for the image's shadow
 *   to show, its Light restriction should be None).
 * - Works on every PointLightSource: ambient and token lights, and Penumbra's
 *   spotlights (lamp at the light, floor at its target) and directional
 *   lights (parallel, at their altitude). With Penumbra's Soft Shadows on, a
 *   light's shadow darkness applies to its mural shadows too.
 *
 * Settings (world): Mural height (walls with no top), Height of lights on the
 * floor (a light at floor level is treated as this high).
 * API: game.modules.get("penumbra-wall-murals").api = { refresh, diagnose, maskFor }.
 */

import { MODULE_ID, muralFrom, lookFrom, pointRig, directionalRig, relevant, footprint, maskLayout } from "./mural-geometry.js";
import { MuralPainter, injectMural, MURAL_UNIFORMS } from "./mural-render.js";
import { addWallSection } from "./wall-sheet.js";

const KEY = Symbol(MODULE_ID);
const FLAG = "mural";
const CLASS_PATH = "foundry.canvas.sources.PointLightSource";
const setting = k => game.settings.get(MODULE_ID, k);

/** Texels: at least this many world px each, doubled until a mask fits MAX_SIDE. */
const MIN_TEXEL = 2;
const MAX_SIDE = 1024;
/** Longest side of the image copy a mural samples (low resolution is fine). */
const IMAGE_MAX = 512;

/* -------------------------------------------- */
/*  Settings                                    */
/* -------------------------------------------- */

function registerSettings() {
  const redraw = () => { murals.dirty = true; queueAll(); };
  game.settings.register(MODULE_ID, "defaultHeight", {
    name: "PENUMBRA_MURALS.DefaultHeight.Name", hint: "PENUMBRA_MURALS.DefaultHeight.Hint",
    scope: "world", config: true, type: Number, default: 10, range: { min: 1, max: 100, step: 1 }, onChange: redraw
  });
  game.settings.register(MODULE_ID, "floorLampHeight", {
    name: "PENUMBRA_MURALS.FloorLampHeight.Name", hint: "PENUMBRA_MURALS.FloorLampHeight.Hint",
    scope: "world", config: true, type: Number, default: 5, range: { min: 1, max: 30, step: 0.5 }, onChange: redraw
  });
}

/* -------------------------------------------- */
/*  Murals: from the scene's walls              */
/* -------------------------------------------- */

const num = v => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const pxPerUnit = () => { const d = canvas.dimensions; return d.distancePixels ?? (d.size / (d.distance || 1)); };
const levelBottom = (lvl = canvas.level) => Number(lvl?.elevation?.bottom ?? lvl?.bottom ?? 0) || 0;

/** Unsaved values from an open wall sheet (live preview), by wall id; dropped when the sheet closes. */
const previews = new Map();

/** A wall's mural settings: the open sheet's unsaved values first, else its flags (raw: getFlag throws while this module's scope isn't registered). */
export const muralFlags = doc => {
  const f = previews.get(doc?.id) ?? doc?.flags?.[MODULE_ID]?.[FLAG];
  return f && typeof f === "object" && typeof f.image === "string" && f.image.trim() ? f : null;
};

/** A wall's length and the mural's height (scene units) for the sheet's card, with the sheet's values. */
function cardSizeOf(doc, values) {
  const c = doc?.c ?? [], k = pxPerUnit();
  const length = c.length >= 4 ? Math.hypot(c[2] - c[0], c[3] - c[1]) / k : 0;
  const { bottom, top } = wallHeights(doc, { ...(doc?.flags?.[MODULE_ID]?.[FLAG] ?? {}), ...(values ?? {}) });
  return { length, height: Math.max(0, top - bottom), units: canvas?.scene?.grid?.units ?? "" };
}

/** The sheet's live preview: these values for this wall until saved or closed (null: back to its flags). */
export function setPreview(id, values) {
  if (!id) return;
  if (values) previews.set(id, values); else if (!previews.delete(id)) return;
  murals.dirty = true;
  queueAll();
}

/** A wall's bottom and top (scene units): Wall Height's flags, else the floor and the mural's own height. */
export function wallHeights(doc, f = muralFlags(doc)) {
  const wh = doc?.flags?.["wall-height"] ?? {}, lv = doc?.flags?.levels ?? {};
  const bottom = num(wh.bottom) ?? num(lv.rangeBottom) ?? levelBottom();
  const top = num(wh.top) ?? num(lv.rangeTop) ?? bottom + (num(f?.height) ?? (Number(setting("defaultHeight")) || 10));
  return { bottom, top };
}

const murals = { list: [], dirty: true };
const images = new Map();   // src -> { texture, promise, error }

/** The image's small copy (≤ IMAGE_MAX px, no mipmaps), loaded once per path. */
function imageFor(src) {
  let e = images.get(src);
  if (e) return e;
  e = { texture: null, error: null, promise: null };
  images.set(src, e);
  e.promise = new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const s = Math.min(1, IMAGE_MAX / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        e.texture = PIXI.Texture.from(c, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES?.OFF ?? 0, wrapMode: PIXI.WRAP_MODES.CLAMP });
      } catch (err) { e.error = String(err); console.error(`${MODULE_ID} | image ${src}`, err); }
      murals.dirty = true;
      queueAll();
      resolve();
    };
    img.onerror = () => { e.error = "failed to load"; console.warn(`${MODULE_ID} | image failed to load: ${src}`); resolve(); };
    img.src = src;
  });
  return e;
}

/** The scene's murals: [{ id, mural (px), texture, sig }] (those whose image is loaded). */
function currentMurals() {
  if (!murals.dirty) return murals.list;
  murals.dirty = false;
  const k = pxPerUnit(), out = [];
  const walls = canvas.walls?.placeables?.map(w => w.document) ?? [...(canvas.scene?.walls ?? [])];
  for (const doc of walls) {
    const f = muralFlags(doc);
    if (!f || !Array.isArray(doc.c) || doc.c.length < 4) continue;
    const { bottom, top } = wallHeights(doc, f);
    const m = muralFrom({ ...lookFrom(f), ax: doc.c[0], ay: doc.c[1], bx: doc.c[2], by: doc.c[3], bottom: bottom * k, top: top * k, thickness: (num(f.thickness) ?? 0) * k, glass: num(f.glass) ?? 0 });
    if (!m) continue;
    const img = imageFor(f.image.trim());
    if (!img.texture) continue;
    out.push({ id: doc.id, mural: m, texture: img.texture, sig: `${doc.id}:${doc.c.join(",")}:${bottom},${top}:${m.half},${m.glass}:${Object.values(m.look).join(",")}:${f.image}` });
  }
  murals.list = out;
  return out;
}

/* -------------------------------------------- */
/*  Lights                                      */
/* -------------------------------------------- */

const sourceRadius = s => s?.radius || Math.max(Number(s?.data?.bright) || 0, Number(s?.data?.dim) || 0);
const isDirectional = s => s?.constructor?.penumbraSizeUnit === "deg" || /Directional/.test(s?.constructor?.name ?? "");

/** How a light sees murals (mural-geometry rig), or null for lights that ignore them. */
export function rigFor(source) {
  const d = source?.data ?? {};
  if (!source || d.walls === false || d.disabled) return null;
  if (String(source.sourceId ?? "").startsWith("penumbra.bounce.")) return null;
  if (source.isGlobal || /global/i.test(source.constructor?.name ?? "")) return null;
  const k = pxPerUnit(), base = levelBottom(source.level ?? canvas.level);
  const dir = source.object?._penumbraDir;
  if (dir && isDirectional(source)) return directionalRig({ toLight: Number(dir.toLight) || 0, altitude: Number(dir.altitude) || 45, floor: base * k });
  const r = sourceRadius(source);
  if (!(r > 0)) return null;
  const doc = source.object?.document;
  let floor = base, z;
  if (doc?.documentName === "Token") {
    floor = Number(doc.elevation) || 0;
    const th = Number(doc.flags?.["wall-height"]?.tokenHeight), dist = Number(canvas.scene?.grid?.distance ?? canvas.dimensions?.distance) || 5;
    z = floor + (th > 0 ? th : Math.max(Number(doc.width) || 1, Number(doc.height) || 1) * dist);
  } else {
    z = Number(doc?.elevation ?? d.elevation ?? 0) || 0;
    const target = source.object?._penumbraSpot?.target;   // a Penumbra spotlight: its floor is its target's
    if (target) floor = Number(target.elevation) || 0;
  }
  if (!(z > floor + 1e-6)) z = floor + (Number(setting("floorLampHeight")) || 5);
  return pointRig({ x: d.x, y: d.y, z: z * k, floor: floor * k, radius: r });
}

/** Penumbra's shadow darkness for this light (its mural shadows match its wall shadows); 1 without it. */
function darknessOf(source) {
  try {
    const api = game.modules.get("penumbra")?.api?.softShadows;
    const cfg = api?.config?.(source);
    return cfg?.on && Number.isFinite(cfg.darkness) ? Math.min(1, Math.max(0, cfg.darkness)) : 1;
  } catch { return 1; }
}

let painter = null;

/** Work out (and draw if it changed) this light's mask. */
function updateMask(source) {
  const st = (source[KEY] ??= {});
  const rig = rigFor(source);
  const list = rig ? currentMurals().filter(e => relevant(e.mural, rig)) : [];
  if (!list.length) return setOff(source);
  const r = sourceRadius(source), sx = source.data.x - r, sy = source.data.y - r;
  let bound = [sx, sy, 2 * r, 2 * r];
  if (rig.kind === "directional") { const s = canvas.dimensions.sceneRect; bound = [s.x, s.y, s.width, s.height]; }
  const items = list.map(e => ({ mural: e.mural, texture: e.texture, footprint: footprint(e.mural, rig), sig: e.sig }));
  const layout = maskLayout(items.map(i => i.footprint), bound, { minTexel: MIN_TEXEL, maxSide: MAX_SIDE });
  if (!layout) return setOff(source);
  const rk = rig.kind === "point" ? [rig.x, rig.y, rig.z, rig.floor, rig.radius] : [rig.dx, rig.dy, rig.dz, rig.floor];
  const key = `${rk.map(v => v.toFixed(2)).join(",")}|${layout.rect.join(",")}|${items.map(i => i.sig).join(";")}`;
  if (st.key !== key || !st.rt || st.rt.destroyed) {
    if (!st.rt || st.rt.destroyed) st.rt = PIXI.RenderTexture.create({ width: layout.tw, height: layout.th, resolution: 1 });
    else if (st.rt.width !== layout.tw || st.rt.height !== layout.th) st.rt.resize(layout.tw, layout.th);
    painter ??= new MuralPainter(canvas.app.renderer);
    painter.paint(st.rt, layout, rig, items);
    st.key = key;
    stats.draws++;
  } else stats.kept++;
  const [rx, ry, rw, rh] = layout.rect;
  st.uvRect = new Float32Array([(rx - sx) / (2 * r), (ry - sy) / (2 * r), rw / (2 * r), rh / (2 * r)]);
  st.layout = layout;
  st.murals = items.length;
  st.on = true;
  st.darkness = darknessOf(source);
  applyUniforms(source);
}

function setOff(source) {
  const st = (source[KEY] ??= {});
  st.on = false;
  st.murals = 0;
  applyUniforms(source);
}

function release(source) {
  const st = source?.[KEY];
  if (!st) return;
  st.rt?.destroy(true);
  st.rt = null; st.on = false; st.key = null;
  pending.delete(source);
}

/** The shaders a source's layers use now (v14: on the layer or its mesh). */
function layerShaders(source) {
  const out = [];
  for (const layer of Object.values(source?.layers ?? {})) {
    const sh = layer?.shader ?? layer?.mesh?.shader;
    if (sh?.uniforms) out.push(sh);
  }
  return out;
}

/** Which layer of a source a shader belongs to ("illumination", "coloration", "background"…). */
function layerOf(source, shader) {
  for (const [k, l] of Object.entries(source?.layers ?? {})) if (l?.shader === shader || l?.mesh?.shader === shader) return k;
  return null;
}

/** A colour as [r, g, b] (0–1): a Color, an array, a Float32Array or a number. */
function rgbOf(c) {
  if (!c && c !== 0) return null;
  if (Array.isArray(c?.rgb)) return c.rgb;
  if (c instanceof Float32Array || Array.isArray(c)) return c.length >= 3 ? [c[0], c[1], c[2]] : null;
  const n = Number(c);
  return Number.isFinite(n) ? [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255] : null;
}

/**
 * What the illumination layer is drawn over: canvas.colors.background, the daylight colour mixed towards the
 * darkness colour by the scene's darkness (seen in v14: darkness 0.65 gives 0.447 from 0.933 and 0.188).
 * Not the light shader's colorBackground uniform: in v14 that's white (as are colorDim and colorBright), and
 * shading towards it erased the shadow (0.1.1). Without a background colour: the darkness colour.
 */
function floorColour() {
  return rgbOf(canvas?.colors?.background) ?? rgbOf(canvas?.colors?.ambientDarkness) ?? [0, 0, 0];
}

function applyUniforms(source, shaders = layerShaders(source), layerId = null) {
  const st = source?.[KEY];
  const on = !!(st?.on && st.rt && !st.rt.destroyed);
  for (const sh of shaders) {
    const u = sh?.uniforms;
    if (!u || !("penumbraMuralOn" in u)) continue;
    u.penumbraMuralOn = on ? 1 : 0;
    u.penumbraMuralMask = on ? st.rt : PIXI.Texture.WHITE;
    u.penumbraMuralRect = on ? st.uvRect : new Float32Array([0, 0, 1, 1]);
    u.penumbraMuralDarkness = on ? st.darkness ?? 1 : 1;
    // The illumination layer (blended MAX over the darkness): the shadow scales the light towards the darkness.
    const illum = (layerId ?? layerOf(source, sh)) === "illumination";
    u.penumbraMuralFloorOn = illum ? 1 : 0;
    if (illum) {
      const f = floorColour();
      if (u.penumbraMuralFloor instanceof Float32Array) u.penumbraMuralFloor.set(f); else u.penumbraMuralFloor = new Float32Array(f);
    }
  }
}

/* -------------------------------------------- */
/*  Drawing just before the canvas renders      */
/* -------------------------------------------- */

const pending = new Set();
const stats = { draws: 0, kept: 0 };
let tickerOn = false;

function queue(source) {
  pending.add(source);
  const ticker = canvas?.app?.ticker;
  if (!tickerOn && ticker) { ticker.add(flush, null, (PIXI.UPDATE_PRIORITY?.LOW ?? -25) + 1); tickerOn = true; }
}

function queueAll() {
  for (const src of canvas?.effects?.lightSources?.values?.() ?? []) queue(src);
}

/** Draw the masks of lights that changed (render textures are drawn outside Foundry's own render). */
export function flush() {
  if (!pending.size) return;
  const renderer = canvas?.app?.renderer;
  if (!renderer) return;
  const list = [...pending];
  pending.clear();
  const prev = renderer.renderTexture?.current ?? null;
  try {
    for (const src of list) {
      if (src.destroyed) continue;
      try { updateMask(src); } catch (err) { console.error(`${MODULE_ID} | mask failed for ${src.sourceId}`, err); setOff(src); }
    }
  } finally {
    const ok = prev && !prev.destroyed && prev.baseTexture && !prev.baseTexture.destroyed;
    try { renderer.renderTexture.bind(ok ? prev : null); } catch { renderer.renderTexture.bind(null); }
  }
}

/* -------------------------------------------- */
/*  Patching the light shaders                  */
/* -------------------------------------------- */

const muralShaders = new Map();
const failures = {};

function muralShaderFor(Base) {
  if (!Base || Base.penumbraMural) return Base;
  if (muralShaders.has(Base)) return muralShaders.get(Base);
  let Derived = Base;
  try {
    const viaCreate = typeof Base._createFragmentShader === "function";
    const src = viaCreate ? Base._createFragmentShader() : Base.fragmentShader;
    const frag = injectMural(src);
    if (frag) {
      Derived = viaCreate
        ? class extends Base {
          static penumbraMural = true;
          static _createFragmentShader(...args) { const out = super._createFragmentShader(...args); return injectMural(out) ?? out; }
          static get defaultUniforms() { return { ...(super.defaultUniforms ?? {}), ...MURAL_UNIFORMS() }; }
        }
        : class extends Base {
          static penumbraMural = true;
          static fragmentShader = frag;
          static get defaultUniforms() { return { ...(super.defaultUniforms ?? {}), ...MURAL_UNIFORMS() }; }
        };
      Object.defineProperty(Derived, "name", { value: `PenumbraMural${Base.name || "Shader"}` });
    } else failures[Base.name] = "unexpected fragment source";
  } catch (err) {
    failures[Base?.name] = String(err);
    console.error(`${MODULE_ID} | failed to patch ${Base?.name}`, err);
  }
  muralShaders.set(Base, Derived);
  return Derived;
}

/** After Foundry draws a layer mesh: a mural-aware shader of the same class (uniform values copied), then the mask. */
function ensureShader(source, layerId, mesh) {
  const sh = mesh?.shader;
  if (!sh?.uniforms) return;
  if (!("penumbraMuralOn" in sh.uniforms)) {
    const Cls = muralShaderFor(sh.constructor);
    if (Cls !== sh.constructor && typeof Cls.create === "function") {
      const ns = Cls.create();
      for (const [k, v] of Object.entries(sh.uniforms)) if (k in ns.uniforms) ns.uniforms[k] = v;
      mesh.shader = ns;
      const layer = typeof layerId === "string" ? source.layers?.[layerId] : null;
      if (layer && "shader" in layer) layer.shader = ns;
    }
  }
  applyUniforms(source, [mesh.shader], typeof layerId === "string" ? layerId : null);
}

/** Wrap a method by dotted path (libWrapper when there, a plain wrapper otherwise). */
function wrap(path, fn) {
  const parts = path.split("."), method = parts.pop();
  const owner = parts.reduce((o, k) => o?.[k], globalThis);
  if (typeof owner?.[method] !== "function") { console.warn(`${MODULE_ID} | ${path} not found`); return false; }
  if (globalThis.libWrapper) { libWrapper.register(MODULE_ID, path, fn, "WRAPPER"); return true; }
  const original = owner[method];
  owner[method] = function (...args) { return fn.call(this, original.bind(this), ...args); };
  return true;
}

function patch() {
  const P = `${CLASS_PATH}.prototype`;
  wrap(`${P}._configureShaders`, function (wrapped, ...args) {
    const shaders = wrapped(...args);
    for (const k of Object.keys(shaders ?? {})) shaders[k] = muralShaderFor(shaders[k]);
    return shaders;
  });
  wrap(`${P}._drawMesh`, function (wrapped, layerId, ...args) {
    const mesh = wrapped(layerId, ...args);
    try { ensureShader(this, layerId, mesh); } catch (err) { console.error(`${MODULE_ID} | light mesh`, err); }
    return mesh;
  });
  wrap(`${P}._updateCommonUniforms`, function (wrapped, shader, ...args) {
    const out = wrapped(shader, ...args);
    try { if (shader?.uniforms && "penumbraMuralOn" in shader.uniforms) applyUniforms(this, [shader]); } catch { /* not ours */ }
    return out;
  });
  wrap(`${P}.initialize`, function (wrapped, ...args) {
    const out = wrapped(...args);
    queue(this);
    return out;
  });
  wrap(`${P}.destroy`, function (wrapped, ...args) {
    try { release(this); } catch { /* gone */ }
    return wrapped(...args);
  });
}

/* -------------------------------------------- */
/*  Hooks and API                               */
/* -------------------------------------------- */

const touchesMural = (doc, changes) => !!muralFlags(doc) || foundry.utils?.hasProperty?.(changes ?? {}, `flags.${MODULE_ID}`);

function diagnose(source) {
  source ??= canvas.lighting?.controlled?.[0]?.lightSource ?? [...(canvas.effects?.lightSources?.values?.() ?? [])].find(s => s?.[KEY]?.on);
  if (source && !source.data && "lightSource" in source) source = source.lightSource;
  const st = source?.[KEY];
  const out = {
    murals: currentMurals().map(e => ({ wall: e.id, length: Math.round(e.mural.len), bottom: Math.round(e.mural.bottom), top: Math.round(e.mural.top), thickness: e.mural.half * 2, glass: e.mural.glass })),
    images: [...images].map(([src, e]) => ({ src, loaded: !!e.texture, error: e.error })),
    light: source ? { id: source.sourceId, rig: rigFor(source), on: !!st?.on, murals: st?.murals ?? 0, mask: st?.rt ? `${st.rt.width}x${st.rt.height}` : "none", texel: st?.layout?.texel ?? null, darkness: st?.darkness ?? null } : null,
    stats: { ...stats }, failures: { ...failures }
  };
  console.log(`${MODULE_ID} | diagnose ${JSON.stringify(out)}`);
  return out;
}

Hooks.once("init", () => {
  registerSettings();
  patch();
  // The scene's images start loading as soon as it's drawn (each light is drawn again once they're in).
  Hooks.on("canvasReady", () => { murals.dirty = true; currentMurals(); queueAll(); });
  Hooks.on("canvasTearDown", () => {
    for (const src of canvas?.effects?.lightSources?.values?.() ?? []) release(src);
    pending.clear();
    canvas?.app?.ticker?.remove(flush, null);
    tickerOn = false;
    painter?.destroy(); painter = null;
    murals.list = []; murals.dirty = true;
  });
  for (const h of ["createWall", "deleteWall"]) Hooks.on(h, doc => { if (muralFlags(doc)) { murals.dirty = true; queueAll(); } });
  Hooks.on("updateWall", (doc, changes) => { if (touchesMural(doc, changes) || murals.list.some(e => e.id === doc.id)) { murals.dirty = true; queueAll(); } });
  Hooks.on("renderWallConfig", (app, element) => addWallSection(app, element, { preview: setPreview, sizeOf: cardSizeOf }));
  // Closed (saved or not): the wall's own flags again (a save has already written them).
  Hooks.on("closeWallConfig", app => setPreview(app?.document?.id, null));
  // The scene's darkness changing (its colour is the illumination layer's floor): uniforms again, nothing redrawn.
  Hooks.on("lightingRefresh", () => { for (const src of canvas?.effects?.lightSources?.values?.() ?? []) if (src?.[KEY]?.on) applyUniforms(src); });
  const mod = game.modules.get(MODULE_ID);
  if (mod) mod.api = { refresh: () => { murals.dirty = true; queueAll(); flush(); }, diagnose, maskFor: s => s?.[KEY]?.rt ?? null };
});

/** For tests. */
export const _test = { currentMurals, updateMask, muralShaderFor, stateOf: s => s?.[KEY] ?? null, images, murals, stats };
