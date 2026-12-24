/**
 * Each light with a mural in reach gets a small mask of what its murals let by, which Penumbra draws into it.
 * The wall's own Light restriction still applies: it must be None for the image's shadow to show.
 */

import * as fx from "../kit/fx.js";
import { coreDoorLeaves, coreDoorHeights, carriesImage } from "./core/door-leaves.js";
import { MODULE_ID, DOOR_IMAGE, BARS_IMAGE } from "./core/ids.js";
import { bleedColour, paneRow } from "./core/image-copies/panes.js";
import { blurPyramid, openPyramid, pyramidLayout } from "./core/image-copies/pyramids.js";
import { LEVELS, dilate } from "./core/image-copies/widened.js";
import { LOOK_DEFAULTS, lookFrom } from "./core/look/look.js";
import { fxOn, fxMovingLook, animatedLook } from "./core/look/motion.js";
import { heightFromImage, heightFromImageOn, placeLook } from "./core/look/placement.js";
import { texelTransmission, gradeTexel, alphaGrade } from "./core/look/texel.js";
import { isPatternSrc, patternOf, patternSrc } from "./core/pattern.js";
import { segDist } from "./core/segment.js";
import { EDGE_SOFT } from "./core/shadow/edges.js";
import { relevant, footprint } from "./core/shadow/footprint.js";
import { maskLayout, viewBound } from "./core/shadow/mask-layout.js";
import { faceLight, lineGroups, muralFrom } from "./core/shadow/mural.js";
import { pointRig, directionalRig } from "./core/shadow/rig.js";
import { eyeRow } from "./core/sight/runs.js";
import { swayOffset, swaying, phaseOf } from "./core/sway.js";
import { drawScaled, patternCanvas } from "./host/picture.js";
import { MuralPainter, warmUp, warm, firstPaint } from "./mural-render.js";
import { addWallSection, kit, doorImageOf, DEFAULT_IMAGE } from "./wall-sheet.js";
import { motionsOf, motionApi } from "./mural-motion.js";
import { installSight, queueWall as sightWall, applyAll as sightAll, sightFor, viewer, eyeLevel, cardEye, stats as sightStats } from "./mural-sight.js";
import { pixelsFor, naturalOf, naturalSizes } from "./card-preview.js";
import { installGlassView, stats as glassStats, regions as glassRegions } from "./mural-glass-view.js";
import { installEyeShadow, eyeDebug, saveEyeMask, timeEyeShadow, coversDoorSight, doorReport, probeDoor, tintsView as eyeTints, covers as eyeCovers, seenMask as eyeSeenMask, overlayMask as eyeOverlayMask, stats as eyeStats, _test as eyeTest, EYE_IMAGE } from "./mural-eye-shadow.js";
import { readLight, qualityLevel, onQualityChanged, shadeLights } from "./host/penumbra.js";
import { wallBounds, topWithoutOwn, heightsApply, heightsChanged, saveWallTop, onDefaultWallHeightChanged } from "./host/heights.js";

const KEY = Symbol(MODULE_ID);
const FLAG = "mural";
const CLASS_PATH = "foundry.canvas.sources.PointLightSource";
const setting = k => game.settings.get(MODULE_ID, k);

/*
 * What each of Penumbra's quality levels costs here.
 * minTexel: fewest world px a mask texel covers. maxSide, viewSide: most texels a side, for a lamp's and a directional light's mask.
 * image: longest side of the image copy, px. lightSamples: points of the light's bulb averaged into a soft edge.
 */
export const QUALITY_LEVELS = {
  1: { minTexel: 4, maxSide: 512, viewSide: 1024, maxSteps: 6, image: 256, motionMs: 100, lightSamples: 4 },
  2: { minTexel: 3, maxSide: 768, viewSide: 1536, maxSteps: 8, image: 256, motionMs: 66, lightSamples: 6 },
  3: { minTexel: 2, maxSide: 1024, viewSide: 2048, maxSteps: 12, image: 512, motionMs: 50, lightSamples: 8 },
  4: { minTexel: 2, maxSide: 1536, viewSide: 2560, maxSteps: 16, image: 512, motionMs: 33, lightSamples: 12 },
  5: { minTexel: 1, maxSide: 2048, viewSide: 3072, maxSteps: 24, image: 1024, motionMs: 16, lightSamples: 16 }
};
export const quality = () => QUALITY_LEVELS[qualityLevel()];

/** Mask drawing per frame (ms); the lights left over draw next frame, from their latest state. */
const DRAW_BUDGET_MS = 4;

/* -------------------------------------------- */
/*  Settings                                    */
/* -------------------------------------------- */

function registerSettings() {
  const redraw = () => { murals.dirty = true; queueAll(); };
  game.settings.register(MODULE_ID, "defaultHeight", {
    name: "PENUMBRA_MURALS.DefaultHeight.Name", hint: "PENUMBRA_MURALS.DefaultHeight.Hint",
    scope: "world", config: true, type: Number, default: 20, range: { min: 1, max: 100, step: 1 }, onChange: redraw
  });
  game.settings.register(MODULE_ID, "eyeShadow", {
    name: "PENUMBRA_MURALS.EyeShadow.Name", hint: "PENUMBRA_MURALS.EyeShadow.Hint",
    scope: "client", config: true, type: Boolean, default: true
  });
  // "current" is the older sight shadow, kept beside its replacement.
  game.settings.register(MODULE_ID, "eyeBuild", {
    name: "PENUMBRA_MURALS.EyeBuild.Name", hint: "PENUMBRA_MURALS.EyeBuild.Hint",
    scope: "client", config: true, type: String, default: "new",
    choices: { new: "PENUMBRA_MURALS.EyeBuild.New", current: "PENUMBRA_MURALS.EyeBuild.Current" }
  });
  game.settings.register(MODULE_ID, "frostHides", {
    name: "PENUMBRA_MURALS.FrostHides.Name", hint: "PENUMBRA_MURALS.FrostHides.Hint",
    scope: "world", config: true, type: Number, default: 0.3, range: { min: 0, max: 1, step: 0.05 },
    onChange: () => { try { canvas?.perception?.update?.({ refreshVision: true }); } catch { /* no canvas */ } }
  });
  game.settings.register(MODULE_ID, "floorLampHeight", {
    name: "PENUMBRA_MURALS.FloorLampHeight.Name", hint: "PENUMBRA_MURALS.FloorLampHeight.Hint",
    scope: "world", config: true, type: Number, default: 10, range: { min: 1, max: 30, step: 0.5 }, onChange: redraw
  });
}

/* -------------------------------------------- */
/*  Murals: from the scene's walls              */
/* -------------------------------------------- */

const num = v => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const pxPerUnit = () => { const d = canvas.dimensions; return d.distancePixels ?? (d.size / (d.distance || 1)); };
/** Unsaved values from an open wall sheet, by wall id. */
const previews = new Map();

/** The open sheet's unsaved values first, else the wall's flags, read raw: getFlag throws until this module's scope is registered. */
export const muralFlags = doc => {
  const f = previews.get(doc?.id) ?? doc?.flags?.[MODULE_ID]?.[FLAG];
  // Older saves carry no `enabled`, and count as on.
  const has = patternOf(f) || (typeof f?.image === "string" && f.image.trim());
  return f && typeof f === "object" && f.enabled !== false && has ? f : null;
};

const muralHeight = () => Number(setting("defaultHeight")) || 20;

/** The wall's bounds with the sheet's unsaved values in place of the saved ones; a wallTop of Infinity is an emptied field. */
function boundsWith(doc, { wallBottom, wallTop }) {
  const saved = wallBounds(doc), bottom = wallBottom ?? saved.bottom;
  return { bottom, top: wallTop === Infinity ? topWithoutOwn(bottom) : wallTop ?? saved.top };
}

/** Length and height in scene units; `band` is the doorway as shares of the height, from the top. */
function cardSizeOf(doc, values = {}) {
  const c = doc?.c ?? [], k = pxPerUnit();
  const length = c.length >= 4 ? Math.hypot(c[2] - c[0], c[3] - c[1]) / k : 0;
  const { bottom, top: ownTop } = boundsWith(doc, values);
  const finiteTop = Number.isFinite(ownTop);
  const top = finiteTop ? ownTop : bottom + muralHeight();
  const out = { length, height: Math.max(0, top - bottom), units: canvas?.scene?.grid?.units ?? "", endless: finiteTop ? null : "wall", band: null };
  if (values.door !== false && isDoor(doc)) {
    const d = doorOf(doc, { bottom, top });
    if (d.rawDoorway && d.rawDoorway.top !== undefined && d.rawDoorway.top !== null && !Number.isFinite(Number(d.rawDoorway.top))) out.endless = "door";
    // The card stands to Door Top on a Slow Doors door.
    if (d.doorway && d.doorway.top > bottom) {
      const t = d.doorway.top;
      out.height = t - bottom;
      out.endless = out.endless === "door" ? "door" : null;
      out.band = { from: 0, to: (t - d.doorway.bottom) / (t - bottom) };
    }
  }
  return out;
}

/** A swung leaf stands up to a door's length off the wall line, so the light's radius grows by that much. */
function nearDoor(src, doc) {
  if (src?.[KEY]?.walls?.has(doc.id)) return true;
  const light = src?.data ? readLight(src) : null;
  if (!light || light.direction) return !!light;
  const c = doc.c ?? [], reach = Math.hypot(c[2] - c[0], c[3] - c[1]);
  return segDist(light.x, light.y, c[0], c[1], c[2], c[3]) <= light.radius + reach;
}

/** `values` null: back to the wall's saved flags. */
export function setPreview(id, values) {
  if (!id) return;
  if (values) previews.set(id, values); else if (!previews.delete(id)) return;
  murals.dirty = true;
  queueAll();
  glassChangedFor(w => w.id === id, true);
  sightWall(id);
}

/** The sight runs on the sheet's card. eyeOnly: the eye's height alone, for Sight as the wall or an image still loading. */
function sightPreview(doc, values) {
  const f = { ...(doc?.flags?.[MODULE_ID]?.[FLAG] ?? {}), ...values };
  const src = imageSrc(doc, { ...f, enabled: true });
  const own = boundsWith(doc, values), { bottom } = own;
  const top = Number.isFinite(own.top) ? own.top : bottom + muralHeight();
  const { eye, token } = cardEye();
  const who = token?.name ?? token?.document?.name ?? null;
  const size = cardSizeOf(doc, values);
  const t = size.height > 0 ? bottom + size.height : top;
  const s = f.sight === "image" ? sightFor(doc, f, pixelsFor(src), { bottom, top: t }, eye) : null;
  if (s) return { ...s, who };
  return Number.isFinite(eye) && t > bottom ? { eye, v: eyeRow(eye, bottom, t), runs: [], who, eyeOnly: true } : null;
}

/** The wall's sight runs at this client's eye level, or null on a door or a wall with Sight as the wall. */
function sightOf(wall) {
  const doc = typeof wall === "string" ? canvas?.scene?.walls?.get?.(wall) : wall?.document ?? wall;
  const f = muralFlags(doc);
  if (f?.sight !== "image" || isDoor(doc)) return null;
  return sightFor(doc, f, pixelsFor(imageSrc(doc, f)), wallHeights(doc));
}

/**
 * The glassChanged hook tells Slow Doors to read tintsLight again when an image loads or a sheet previews, since no
 * updateWall follows. `paced`: at most every 100 ms a wall, for a slider drag.
 */
const glassTold = new Map();
function glassChangedFor(test, paced = false) {
  const walls = sceneWalls();
  for (const doc of walls) {
    if (!(Number(doc?.door) > 0) || !test(doc)) continue;
    const tell = () => { glassTold.delete(doc.id); for (const h of ["glassChanged", "doorLightChanged"]) { try { Hooks.callAll(`penumbraWallMurals.${h}`, doc); } catch (err) { console.error(`${MODULE_ID} | ${h} hook`, err); } } };
    if (!paced) { tell(); continue; }
    if (!glassTold.has(doc.id)) glassTold.set(doc.id, setTimeout(tell, 100));
  }
}

/** A wall with no top gets the world's Mural height. */
export function wallHeights(doc) {
  const { bottom, top } = wallBounds(doc);
  return { bottom, top: Number.isFinite(top) ? top : bottom + muralHeight() };
}

/**
 * The Wall Top that Fit "Wall height from image" sets (an elevation, to 0.01), or null. `bottom`: the wall's bottom where
 * it differs from the saved one. `onLoad` runs once the image's size is known.
 */
export function imageTopOf(doc, f, bottom = null, onLoad = null) {
  if (!f || f.enabled === false || !heightFromImageOn(f) || isDoor(doc) || !Array.isArray(doc?.c) || doc.c.length < 4) return null;
  const n = naturalOf(imageSrc(doc, { ...f, enabled: true }), onLoad);
  const h = n ? heightFromImage(Math.hypot(doc.c[2] - doc.c[0], doc.c[3] - doc.c[1]) / pxPerUnit(), n.w, n.h) : null;
  if (!h) return null;
  const b = Number.isFinite(bottom) ? bottom : wallHeights(doc).bottom;
  return Math.round((b + h) * 100) / 100;
}

/** The active GM's client saves. The save returns through updateWall with the same top, which ends the loop. */
function syncImageTop(doc) {
  if (!doc?.id || deletedWalls.has(doc.id) || !heightsApply(doc.parent)) return;
  const gm = game.users?.activeGM;
  if (gm ? !gm.isSelf : !game.user?.isGM) return;
  const top = imageTopOf(doc, doc.flags?.[MODULE_ID]?.[FLAG], null, () => syncImageTop(doc));
  if (top === null || Math.abs(wallBounds(doc).top - top) < 0.005) return;
  saveWallTop(doc, top);
}

const sceneWalls = () => canvas?.walls?.placeables?.map(w => w.document) ?? [...(canvas?.scene?.walls ?? [])];

const murals = { list: [], dirty: true, level: null };
const images = new Map();   // "src|max" -> { src, max, texture, pixels, promise, error }

/** Each step of a slider drag draws a new pattern, so only the last few stay. */
const PATTERNS_KEPT = 12;
function dropOldPatterns() {
  const ids = [...images.keys()].filter(id => isPatternSrc(id));
  for (const id of ids.slice(0, Math.max(0, ids.length - PATTERNS_KEPT))) {
    const e = images.get(id);
    if (murals.list.some(m => m.texture === e?.texture)) continue;
    dropImage(id);
  }
}

function dropImage(id) {
  const t = images.get(id)?.texture;
  images.delete(id);
  for (const copy of [t?.penumbraBlur?.texture, t?.penumbraOpen?.texture, t?.penumbraOpenInv?.texture, t]) copy?.destroy(true);
}

/** Runs as a scene opens, so a picture two scenes share is prepared once. */
function dropUnusedImages() {
  const used = new Set(sceneWalls().map(doc => imageSrc(doc)));
  for (const [id, e] of images) if (!used.has(e.src)) dropImage(id);
}

/** Loaded once per path and size; `max` is the copy's longest side, px. */
function imageFor(src, max = quality().image) {
  const id = `${src}|${max}`;
  let e = images.get(id);
  if (e) return e;
  e = { src, max, texture: null, error: null, promise: null };
  images.set(id, e);
  if (isPatternSrc(src)) dropOldPatterns();
  e.asked = performance.now();
  e.promise = new Promise(resolve => {
    const pat = isPatternSrc(src) ? patternCanvas(src) : null;
    const img = pat ?? new Image();
    if (!pat) img.crossOrigin = "anonymous";
    img.onload = () => {
      // Dropped while it loaded: a texture made now would have no owner to free it.
      if (images.get(id) !== e) { resolve(); return; }
      const tLoaded = performance.now();
      naturalSizes.set(src, { w: img.width, h: img.height });
      try {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
        const c = drawScaled(img, w, h);
        const g = c.getContext("2d", { willReadFrequently: true });
        // The image and its thickened copies (dilate), then the pane map as the last row: one texture, one read a step.
        const straight = g.getImageData(0, 0, w, h).data;
        bleedColour(straight, w, h);           // the panes' colour runs under the lead, or light lines show beside it
        e.pixels = { data: straight, w, h };
        const levels = dilate(straight, w, h, LEVELS);
        const atlas = document.createElement("canvas");
        atlas.width = w; atlas.height = h * (levels.length + 1);
        const ag = atlas.getContext("2d");
        levels.forEach((l, k) => ag.putImageData(new ImageData(l.data, w, h), 0, k * h));
        ag.putImageData(new ImageData(paneRow(straight, w, h), w, h), 0, levels.length * h);
        e.texture = PIXI.Texture.from(atlas, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES?.OFF ?? 0, wrapMode: PIXI.WRAP_MODES.CLAMP });
        e.texture.penumbraLevels = levels.length;
        e.texture.penumbraRows = levels.length + 1;
        // Blurred copies, for soft edges from a light's bulb.
        const pyr = blurPyramid(new Uint8ClampedArray(straight), w, h), lay = pyramidLayout(pyr);
        const bc = document.createElement("canvas");
        bc.width = lay.W; bc.height = lay.H;
        pyr.forEach((l, k) => bc.getContext("2d").putImageData(new ImageData(l.data, l.w, l.h), lay.rects[k][0], lay.rects[k][1]));
        e.texture.penumbraBlur = { texture: PIXI.Texture.from(bc, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES?.OFF ?? 0, wrapMode: PIXI.WRAP_MODES.CLAMP }), ...lay };
        // Opened copies (each texel the clearest of the four it covers) and Invert's, for the eye shadow.
        for (const inv of [false, true]) {
          const opy = openPyramid(straight, w, h, inv), olay = pyramidLayout(opy);
          const oc = document.createElement("canvas");
          oc.width = olay.W; oc.height = olay.H;
          opy.forEach((l, k) => oc.getContext("2d").putImageData(new ImageData(l.data, l.w, l.h), olay.rects[k][0], olay.rects[k][1]));
          e.texture[inv ? "penumbraOpenInv" : "penumbraOpen"] = { texture: PIXI.Texture.from(oc, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES?.OFF ?? 0, wrapMode: PIXI.WRAP_MODES.CLAMP }), ...olay };
        }
      } catch (err) { e.error = String(err); console.error(`${MODULE_ID} | image ${src}`, err); }
      e.loadMs = Math.round(tLoaded - e.asked); e.prepMs = Math.round(performance.now() - tLoaded);
      murals.dirty = true;
      queueAll();
      glassChangedFor(w => imageSrc(w) === src);
      resolve();
    };
    img.onerror = () => { e.error = "failed to load"; console.warn(`${MODULE_ID} | image failed to load: ${src}`); resolve(); };
    if (pat) queueMicrotask(() => img.onload()); else img.src = src;
  });
  return e;
}

/** Sets the mural's sway (a share of its wall's length) and its look now, and the signature that decides a redraw. */
function lean(e, now = Date.now()) {
  e.mural.sway = e.sway ? swayOffset(e.sway, now, e.phase) * pxPerUnit() / (e.doorLen || e.mural.len) : 0;
  let sig = e.sway ? `${e.base}:${e.mural.sway.toFixed(5)}` : e.base;
  if (e.anim) {
    const L = animatedLook(e.look0, fx.fxTime({ id: e.wall }), e.anim);
    e.mural.look = L;
    const u = L.fx ? `${L.fx.A[0].toFixed(4)},${L.fx.B[0].toFixed(4)},${(L.fx.D?.[0] ?? 0).toFixed(4)}` : "";
    sig += `:${L.rotation.toFixed(3)},${L.offsetX.toFixed(5)},${L.offsetY.toFixed(5)},${L.scaleX.toFixed(5)},${L.scaleY.toFixed(5)},${u}`;
  }
  e.sig = sig;
}

/** Foundry may still list a wall's placeable while its deleteWall hook runs. */
const deletedWalls = new Set();

/** The murals whose image has loaded, a door's pieces one each. Lengths and heights in world px. */
function currentMurals() {
  if (!murals.dirty) return murals.list;
  murals.dirty = false;
  const k = pxPerUnit(), out = [];
  const walls = sceneWalls();
  // An end two mural walls share stays hard: two soft ends overlapping make a dark seam.
  const endKey = (x, y) => `${Math.round(x)},${Math.round(y)}`, ends = new Map();
  for (const doc of walls) {
    if (deletedWalls.has(doc?.id) || doc?.object?.destroyed || !Array.isArray(doc?.c) || doc.c.length < 4 || !muralFlags(doc)) continue;
    for (const [x, y] of [[doc.c[0], doc.c[1]], [doc.c[2], doc.c[3]]]) ends.set(endKey(x, y), (ends.get(endKey(x, y)) ?? 0) + 1);
  }
  const soft = EDGE_SOFT * (canvas.dimensions?.size ?? 100);
  for (const doc of walls) {
    if (deletedWalls.has(doc?.id) || doc?.object?.destroyed) continue;
    const f = muralFlags(doc);
    if (!f || !Array.isArray(doc.c) || doc.c.length < 4) continue;
    const src = imageSrc(doc, f);
    if (!src) continue;
    const img = imageFor(src);
    // While a new size loads, the copy at another size stands in.
    const texture = img.texture ?? [...images.values()].find(x => x.src === img.src && x.texture)?.texture;
    if (!texture) continue;
    const doorLen = Math.hypot(doc.c[2] - doc.c[0], doc.c[3] - doc.c[1]);
    const imgH = (texture.height || 1) / (texture.penumbraRows ?? texture.penumbraLevels ?? 1);
    let { bottom, top } = wallHeights(doc);
    const fromImage = heightFromImageOn(f) && !isDoor(doc) ? heightFromImage(doorLen / k, texture.width || 1, imgH) : null;
    if (fromImage) top = bottom + fromImage;
    const sway = previews.get(doc.id)?.motion?.sway ?? motionsOf(doc, MODULE_ID).sway ?? null;
    const door = isDoor(doc) ? doorOf(doc, { bottom, top }) : null;
    const pieces = door ? door.pieces : [{ segment: doc.c, u: [0, 1] }];
    // A door's image is on its leaves, which fill the doorway.
    const band = door?.doorway ?? { bottom, top };
    // A door's leaves share one image, so Fit and Cover measure the whole door.
    const look = placeLook(wallLook(doc, f), doorLen / Math.max(1e-6, (band.top - band.bottom) * k), (texture.width || 1) / imgH, { w: doorLen / k, h: band.top - band.bottom });
    const mine = [], add = e => mine.push(e);
    pieces.forEach((p, i) => {
      // A rising or sinking leaf has heights of its own.
      const pb = num(p.bottom) ?? band.bottom, pt = num(p.top) ?? band.top;
      const [ax, ay, bx, by] = p.segment;
      // A piece casts only within the doorway: a rising leaf goes into the wall above, a sinking one into the floor.
      // Only a plain wall's edges fade; a door's pieces meet, so theirs stay hard.
      const sf = door ? {} : { softA: ends.get(endKey(doc.c[0], doc.c[1])) === 1, softB: ends.get(endKey(doc.c[2], doc.c[3])) === 1, softZ: true };
      const m = muralFrom({ ...look, ...sf, soft, ax, ay, bx, by, bottom: pb * k, top: pt * k, clipBottom: band.bottom * k, clipTop: band.top * k, thickness: (num(f.thickness) ?? 0) * k, u0: p.u[0], u1: p.u[1] });
      if (!m) return;
      const fxArgs = { lenPx: doorLen, heightPx: (band.top - band.bottom) * k, grid: canvas.dimensions?.size ?? 100 };
      const look0 = m.look;
      if (fxOn(look0)) m.look = animatedLook(look0, fx.fxTime({ id: doc.id }), fxArgs);
      add({
        id: pieces.length > 1 || door ? `${doc.id}#${i}` : doc.id, wall: doc.id, doc, mural: m, texture, doorLen,
        sway: swaying(sway) ? sway : null, phase: phaseOf(doc.id),
        // A still Swirl or Ripple bends the image once; only a moving one redraws.
        anim: fxMovingLook(m.look) ? fxArgs : null,
        look0,
        // A door's leaves stand where the door puts them.
        face: f.face === true && !door,
        base: `${doc.id}#${i}:${p.segment.map(v => Math.round(v * 10) / 10).join(",")}:${p.u.join(",")}:${pb},${pt}:${band.bottom},${band.top}:${m.half}:${Object.values(look0).join(",")}:${src}:${f.face === true ? "face" : ""}:s${m.soft},${+m.softA}${+m.softB}${+m.softZ}`
      });
    });
    // The wall below and above the doorway casts as Fill.
    if (door?.doorway) for (const [lo, hi, tag] of [[bottom, band.bottom, "below"], [band.top, top, "above"]]) {
      if (!(hi - lo > 1e-6)) continue;
      const m = muralFrom({ ...look, soft, ax: doc.c[0], ay: doc.c[1], bx: doc.c[2], by: doc.c[3], bottom: lo * k, top: hi * k, thickness: (num(f.thickness) ?? 0) * k, solid: true });
      if (!m) continue;
      add({ id: `${doc.id}#${tag}`, wall: doc.id, doc, mural: m, texture, doorLen, sway: null, phase: 0, face: false,
        base: `${doc.id}#${tag}:${doc.c.join(",")}:${lo},${hi}:${m.half}:${look.fillR},${look.fillG},${look.fillB},${look.fillOpacity}` });
    }
    // Pieces on one wall line add up what they stop and enter the mask as one, so no strip of light shows between them.
    if (mine.length > 1) lineGroups(mine.map(e => e.mural)).forEach((g, k) => g.forEach(i => { mine[i].group = `${doc.id}:${k}`; mine[i].base += `:g${k}`; }));
    for (const e of mine) { lean(e); out.push(e); }
  }
  murals.list = out;
  return out;
}

const isDoor = doc => Number(doc?.door) > 0;
/** Fill on a door defaults to solid, so the wall round the doorway stops light. */
const wallLook = (doc, f) => lookFrom(isDoor(doc) && (f.fillOpacity ?? "") === "" ? { ...f, fillOpacity: 1 } : f);
/** Each door's last doorway from Slow Doors, for a moving answer that leaves it out. */
const lastDoorway = new Map();
const OPEN_STATE = () => CONST.WALL_DOOR_STATES?.OPEN ?? 1;
function doorPieces(doc, heights) {
  return doorOf(doc, heights).pieces;
}

/**
 * Slow Doors' api.doorPieces gives { state, open, live, doorway, pieces: [{ segment, u, bottom?, top? }] }: each piece casts
 * its slice `u` of the image, and a piece without one casts nothing. Without Slow Doors, core's door at rest stands in.
 * `doorway` null: the leaves fill the whole wall. Elevations are in scene units.
 */
function doorOf(doc, heights) {
  let got = null;
  try {
    const sd = game.modules?.get?.("slow-doors");
    if (sd?.active !== false && typeof sd?.api?.doorPieces === "function") got = sd.api.doorPieces(doc);
  } catch (err) { console.warn(`${MODULE_ID} | slow-doors doorPieces failed for ${doc?.id}`, err); got = null; }
  if (got && typeof got === "object") {
    const pieces = Array.isArray(got.pieces) ? got.pieces.filter(p => Array.isArray(p?.segment) && p.segment.length >= 4 && carriesImage(p)) : [];
    // Without its doorway the wall above a moving door drops out mid-swing.
    let raw = got.doorway ?? got.band ?? null;
    if (raw) lastDoorway.set(doc.id, raw);
    else if (got.live || got.state === "moving") { raw = lastDoorway.get(doc.id) ?? null; if (raw) stats.doorwayKept++; }
    return { pieces, doorway: bandOf(raw, heights), rawDoorway: raw };
  }
  const raised = heights ? coreDoorHeights(doc, heights.bottom, heights.top, OPEN_STATE()) : null;
  return { pieces: coreDoorLeaves(doc, OPEN_STATE()).filter(carriesImage).map(p => (raised ? { ...p, ...raised } : p)), doorway: null };
}

/** Tests the door's state: core's open leaves still count as pieces, though drawing clips them away. */
function doorOpenClear(doc) {
  return isDoor(doc) && doc?.ds === OPEN_STATE();
}

/** Core reports no door movement, so a door counts as moving for this long after its state changes (ms). */
const DOOR_MOVING_MS = 2500;
const doorChanged = new Map();
function doorMoving(doc) {
  if (!isDoor(doc)) return false;
  try {
    const sd = game.modules?.get?.("slow-doors");
    const got = sd?.active !== false && typeof sd?.api?.doorPieces === "function" ? sd.api.doorPieces(doc) : null;
    if (got && (got.live || got.state === "moving")) return true;
  } catch { /* the timer decides */ }
  const t = doorChanged.get(doc.id);
  return t !== undefined && performance.now() - t < DOOR_MOVING_MS;
}

/** The doorway clipped to the wall's heights; null when none is given or it fills the wall. */
function bandOf(b, heights) {
  const lo = num(b?.bottom), hi = num(b?.top);
  if (lo === null && hi === null) return null;
  const bottom = Math.max(heights.bottom, lo ?? heights.bottom), top = Math.min(heights.top, hi ?? heights.top);
  if (!(top > bottom)) return null;
  return bottom <= heights.bottom + 1e-6 && top >= heights.top - 1e-6 ? null : { bottom, top };
}

/** "@door" and "@bars" name the door's own pictures. */
export function imageSrc(doc, f = muralFlags(doc)) {
  const ps = patternOf(f);
  if (ps) return patternSrc(ps);
  const img = String(f?.image ?? "").trim();
  if (img === DOOR_IMAGE || img === BARS_IMAGE) return doorImageOf(doc, img) || null;
  return img || null;
}

/* -------------------------------------------- */
/*  Lights                                      */
/* -------------------------------------------- */

/** The light as murals see it, in world px, or null for a light that ignores them. */
export function rigFor(source) {
  const d = source?.data;
  if (!d || d.walls === false || d.disabled) return null;
  const light = readLight(source);
  if (!light) return null;
  const k = pxPerUnit(), floor = light.floor * k;
  if (light.direction) {
    const { toLight, altitude } = light.direction;
    return { ...directionalRig({ toLight, altitude, floor }), bulb: light.bulb ? Math.tan(light.bulb.deg * Math.PI / 180) : 0 };
  }
  if (!(light.radius > 0)) return null;
  // Penumbra gives no height to a lamp on the floor. From there every ray would cross the picture's lowest row alone.
  const z = light.z ?? light.floor + setting("floorLampHeight");
  return { ...pointRig({ x: light.x, y: light.y, z: z * k, floor, radius: light.radius }), bulb: light.bulb?.px ?? 0 };
}

let painter = null;

/** Core's rule for the walls a light sees: its own level, else the viewed one. */
function lightLevel(source) {
  return source?.level ?? canvas?.level ?? null;
}

/** Core's own test, or the same rule by hand where it is missing: a wall that lists no levels is on every level. */
export function onLevel(doc, level) {
  if (!level || !doc) return true;
  try {
    if (typeof doc.includedInLevel === "function") {
      const r = doc.includedInLevel(level);
      if (typeof r === "boolean") return r;
    }
    const ids = doc.levels;
    const list = ids instanceof Set ? [...ids] : Array.isArray(ids) ? ids : ids && typeof ids[Symbol.iterator] === "function" ? [...ids] : [];
    if (!list.length) return true;
    const id = level.id ?? level._id ?? level;
    return list.some(x => (x?.id ?? x) === id);
  } catch { return true; }
}

const muralFor = (e, rig) => (e.face ? faceLight(e.mural, rig) : e.mural);

function updateMask(source) {
  const st = (source[KEY] ??= {});
  const rig = rigFor(source);
  st.directional = rig?.kind === "directional";
  const level = lightLevel(source);
  // A wall whose mural blocks all light stops it itself (mural-sight.js); a mask too makes the shadow thicker and blurrier.
  const list = rig ? currentMurals().filter(e => onLevel(e.doc, level) && !(Number(e.doc?.door) > 0 ? false : blocksLight(e.doc))).map(e => ({ e, m: muralFor(e, rig) })).filter(x => relevant(x.m, rig)) : [];
  if (!list.length) return setOff(source);
  const q = quality();
  let bound, maxSide;
  // One mask over a big scene is coarse, so a directional light's covers the view, snapped so small pans keep it.
  if (rig.kind === "directional") {
    const s = canvas.dimensions.sceneRect;
    bound = viewBound(viewRect(0.15), [s.x, s.y, s.width, s.height]);
    maxSide = q.viewSide;
  } else {
    bound = [rig.x - rig.radius, rig.y - rig.radius, 2 * rig.radius, 2 * rig.radius];
    maxSide = q.maxSide;
  }
  const items = list.map(({ e, m }) => ({ mural: m, texture: e.texture, footprint: footprint(m, rig), sig: e.sig, group: e.group ?? null }));
  const layout = bound && maskLayout(items.map(i => i.footprint), bound, { minTexel: q.minTexel, maxSide });
  if (!layout) return setOff(source);
  const rk = [...(rig.kind === "point" ? [rig.x, rig.y, rig.z, rig.floor, rig.radius] : [rig.dx, rig.dy, rig.dz, rig.floor]), rig.bulb];
  const base = `${qualityLevel()}|${rk.map(v => v.toFixed(4)).join(",")}|${layout.rect.join(",")}|${items.map(i => i.sig).join(";")}`;
  // A changing mask redraws at most once per motionMs, always at full Quality; a trailing draw catches the last change.
  const key = base;
  const now = performance.now();
  if (pacing.on && st.key && st.key !== key && st.rt && !st.rt.destroyed && now - (st.drawnAt ?? -Infinity) < q.motionMs) {
    stats.paced++;
    drawLater(source, st, q.motionMs - (now - st.drawnAt));
    return;
  }
  if (st.key !== key || !st.rt || st.rt.destroyed) {
    if (!st.rt || st.rt.destroyed) st.rt = PIXI.RenderTexture.create({ width: layout.tw, height: layout.th, resolution: 1 });
    else if (st.rt.width !== layout.tw || st.rt.height !== layout.th) st.rt.resize(layout.tw, layout.th);
    painter ??= new MuralPainter(canvas.app.renderer);
    painter.paint(st.rt, layout, rig, items, { maxSteps: q.maxSteps, lightSamples: q.lightSamples });
    st.key = key;
    st.drawnAt = now;
    stats.draws++;
    st.changed = true;
  } else stats.kept++;
  st.layout = layout;
  st.murals = items.length;
  st.swaying = list.some(x => x.e.sway || x.e.anim);
  st.walls = new Set(list.map(x => x.e.wall));
  st.on = true;
  // A light has one glow gain: the strongest Glow of its murals.
  st.glow = Math.max(0, ...list.filter(x => !x.e.mural.solid).map(x => x.e.mural.look?.glow ?? 1));
  shadeChanged(source);
  if (st.changed) { st.changed = false; maskChanged(source); }
}

/**
 * The light's mask as Penumbra draws it, null for none. Format "penumbra-mural-v1": premultiplied RGB = what passes × A,
 * A = 1 − solid / 2, over `rect` in world px.
 */
function shadowMaskFor(source) {
  const st = source?.[KEY];
  if (!st?.on || !st.rt || st.rt.destroyed || !st.layout) return null;
  return { texture: st.rt, rect: Float32Array.from(st.layout.rect), format: "penumbra-mural-v1", glow: st.glow };
}
const shadeChanged = shadeLights(MODULE_ID, shadowMaskFor);
function maskChanged(source) {
  try { Hooks.callAll("penumbraWallMurals.maskChanged", source); } catch (err) { console.error(`${MODULE_ID} | maskChanged hook`, err); }
}

function castersOf(id) {
  let n = 0;
  for (const src of canvas?.effects?.lightSources?.values?.() ?? []) if (src?.[KEY]?.on && src[KEY].walls?.has(id)) n++;
  return n;
}

/** Tests turn this off to see each change drawn at once. */
const pacing = { on: true };

/** A timer already set stays: its draw reads the latest state. */
function drawLater(source, st, ms) {
  if (st.later) return;
  st.later = setTimeout(() => { st.later = null; if (!source.destroyed) queue(source); }, Math.max(1, ms) + 1);
}

function setOff(source) {
  const st = (source[KEY] ??= {});
  const was = st.on;
  st.on = false;
  st.murals = 0;
  shadeChanged(source);
  if (was) maskChanged(source);
}

function release(source) {
  const st = source?.[KEY];
  if (!st) return;
  st.rt?.destroy(true);
  st.rt = null; st.on = false; st.key = null;
  clearTimeout(st.later); st.later = null;
  pending.delete(source);
}

/* -------------------------------------------- */
/*  Drawing just before the canvas renders      */
/* -------------------------------------------- */

const pending = new Set();
const stats = { draws: 0, kept: 0, paced: 0, deferred: 0, swayTicks: 0, culled: 0, doorwayKept: 0 };
let tickerOn = false;

function queue(source) {
  pending.add(source);
  const ticker = canvas?.app?.ticker;
  // LOW + 2 draws the masks before the eye shadow and Penumbra draw, both at LOW + 1.
  if (!tickerOn && ticker) { ticker.add(flush, null, (PIXI.UPDATE_PRIORITY?.LOW ?? -25) + 2); tickerOn = true; }
}

function queueAll() {
  for (const src of canvas?.effects?.lightSources?.values?.() ?? []) queue(src);
  updateSway();
}

/* -------------------------------------------- */
/*  Sway                                        */
/* -------------------------------------------- */

const run = { ticker: null, last: 0 };
let swayAgain = 0;

function swayTick() {
  const now = performance.now();
  if (now - run.last < (quality().motionMs ?? 33)) return;
  run.last = now;
  const moving = currentMurals().filter(e => e.sway || e.anim);
  if (!moving.length) { stopSway(); return; }
  const t = Date.now();
  for (const e of moving) lean(e, t);
  stats.swayTicks++;
  // A light whose mural shadows are off screen keeps its last mask until the view reaches it.
  const view = viewRect();
  for (const src of canvas?.effects?.lightSources?.values?.() ?? []) {
    const st = src?.[KEY];
    if (!st?.swaying) continue;
    if (view && st.layout && !overlaps(st.layout.rect, view)) { stats.culled++; continue; }
    queue(src);
  }
}

/** The view in world px, with `margin` as a share of its size on each side; null without a stage. */
function viewRect(margin = 0.1) {
  const stage = canvas?.stage, screen = canvas?.app?.renderer?.screen, zoom = stage?.scale?.x;
  if (!(zoom > 0) || !screen?.width || !stage.pivot) return null;
  const w = screen.width / zoom, h = screen.height / zoom;
  return [stage.pivot.x - w * (0.5 + margin), stage.pivot.y - h * (0.5 + margin), w * (1 + 2 * margin), h * (1 + 2 * margin)];
}
const overlaps = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
function stopSway() {
  if (run.ticker) globalThis.canvas?.app?.ticker?.remove?.(run.ticker);
  run.ticker = null;
}
export function updateSway() {
  if (!canvas?.dimensions) return;
  if (currentMurals().some(e => e.sway || e.anim)) {
    if (!run.ticker && canvas?.app?.ticker) { run.ticker = swayTick; canvas.app.ticker.add(run.ticker); }
  } else stopSway();
}

/** Runs on the ticker, because render textures must be drawn outside Foundry's own render. */
export function flush() {
  if (!pending.size) return;
  const renderer = canvas?.app?.renderer;
  if (!renderer) return;
  const list = [...pending];
  pending.clear();
  const prev = renderer.renderTexture?.current ?? null;
  try {
    const t0 = performance.now();
    for (let i = 0; i < list.length; i++) {
      if (i > 0 && performance.now() - t0 > DRAW_BUDGET_MS) { for (const s of list.slice(i)) pending.add(s); stats.deferred += list.length - i; break; }
      const src = list[i];
      if (src.destroyed) continue;
      try { updateMask(src); } catch (err) { console.error(`${MODULE_ID} | mask failed for ${src.sourceId}`, err); setOff(src); }
    }
  } finally {
    const ok = prev && !prev.destroyed && prev.baseTexture && !prev.baseTexture.destroyed;
    try { renderer.renderTexture.bind(ok ? prev : null); } catch { renderer.renderTexture.bind(null); }
  }
}

/* -------------------------------------------- */
/*  Following the light sources                 */
/* -------------------------------------------- */

function wrap(path, fn) {
  const parts = path.split("."), method = parts.pop();
  const owner = parts.reduce((o, k) => o?.[k], globalThis);
  if (typeof owner?.[method] !== "function") { console.warn(`${MODULE_ID} | ${path} not found`); return false; }
  if (globalThis.libWrapper) { libWrapper.register(MODULE_ID, path, fn, "WRAPPER"); return true; }
  const original = owner[method];
  owner[method] = function (...args) { return fn.call(this, original.bind(this), ...args); };
  return true;
}

function followLightSources() {
  const P = `${CLASS_PATH}.prototype`;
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

/** For tintsLight, a texel at most this dense is see-through. */
const SEE_THROUGH = 0.95;
/** Nothing lets light or sight by, so the wall keeps its own sight and has no eye shadow. */
export const solidSight = doc => !(Number(doc?.door) > 0) && blocksLight(doc) && (Number(muralFlags(doc)?.sightDensity ?? 1) >= 1);
const blocksCache = new Map();
/**
 * Whether every texel and any Fill round the image is solid. The wall then stops light itself (mural-sight.js), so a
 * token does not see the floor beyond as lit. False while the image loads; onLoad runs once it has.
 */
export function blocksLight(doc, onLoad) {
  const f = muralFlags(doc), src = f ? imageSrc(doc, f) : null;
  if (!src) return false;
  const look = wallLook(doc, f);
  const framed = !(look.tile ? look.tile !== "off" : look.repeat) && (look.fit !== "stretch" || Math.abs(look.scaleX) < 0.999 || Math.abs(look.scaleY) < 0.999 || Math.abs(look.offsetX) > 1e-3 || Math.abs(look.offsetY) > 1e-3 || Math.abs(look.rotation) > 1e-3);
  if (framed && (look.fillOpacity ?? 0) < 0.999) return false;
  const e = imageFor(src), px = e.pixels ?? [...images.values()].find(x => x.src === src && x.pixels)?.pixels;
  if (!px) { if (onLoad) e.promise?.then?.(onLoad, () => {}); return false; }
  const key = `${src}|${look.alphaInvert}|${look.alphaLift}|${look.alphaGain}|${look.alphaGamma}`;
  if (!blocksCache.has(key)) {
    if (blocksCache.size > 200) blocksCache.clear();
    let all = true;
    for (let i = 3; i < px.data.length && all; i += 4) if (alphaGrade(px.data[i] / 255, look).d < 0.999) all = false;
    blocksCache.set(key, all);
  }
  return blocksCache.get(key);
}

const seeThroughCache = new Map();
/**
 * Slow Doors reads this and treats the door as see-through while it is true: light passes the mural somewhere.
 * False while the image loads; glassChanged then asks for another read. `wall`: a document, a placeable or an id.
 */
export function tintsLight(wall) {
  const doc = typeof wall === "string" ? canvas?.scene?.walls?.get?.(wall) : wall?.document ?? wall;
  const f = muralFlags(doc), src = f ? imageSrc(doc, f) : null;
  if (!src) return false;
  const look = wallLook(doc, f);
  const framed = !(look.tile ? look.tile !== "off" : look.repeat) && (look.fit !== "stretch" || Math.abs(look.scaleX) < 0.999 || Math.abs(look.scaleY) < 0.999 || Math.abs(look.offsetX) > 1e-3 || Math.abs(look.offsetY) > 1e-3 || Math.abs(look.rotation) > 1e-3);
  if (framed && look.fillOpacity < SEE_THROUGH) return true;
  const px = imageFor(src).pixels ?? [...images.values()].find(x => x.src === src && x.pixels)?.pixels;
  if (!px) return false;
  const key = `${src}|${look.alphaInvert}|${look.alphaLift}|${look.alphaGain}|${look.alphaGamma}`;
  if (!seeThroughCache.has(key)) {
    let any = false;
    for (let i = 3; i < px.data.length && !any; i += 4) if (alphaGrade(px.data[i] / 255, look).d <= SEE_THROUGH) any = true;
    seeThroughCache.set(key, any);
  }
  return seeThroughCache.get(key);
}

/**
 * The mural as one sheet of glass, averaged over its image; null while the image loads. color: the light let through, at
 * full brightness. strength: 0 grey to 1 a single colour. transmission: the brightest channel. diffusion: Frost.
 */
export function glassOf(wall) {
  const doc = typeof wall === "string" ? canvas?.scene?.walls?.get?.(wall) : wall?.document ?? wall;
  const f = muralFlags(doc), src = f ? imageSrc(doc, f) : null;
  if (!src) return null;
  const e = imageFor(src), px = e.pixels ?? [...images.values()].find(x => x.src === src && x.pixels)?.pixels;
  if (!px) return null;
  const look = wallLook(doc, f), N = 48, mean = [0, 0, 0];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = Math.min(px.w - 1, Math.floor((i + 0.5) / N * px.w)), y = Math.min(px.h - 1, Math.floor((j + 0.5) / N * px.h)), o = (y * px.w + x) * 4;
    const T = texelTransmission(gradeTexel([px.data[o] / 255, px.data[o + 1] / 255, px.data[o + 2] / 255, px.data[o + 3] / 255], look), look);
    for (let c = 0; c < 3; c++) mean[c] += T[c] / (N * N);
  }
  const hi = Math.max(...mean), lo = Math.min(...mean);
  const hex = hi > 1e-6 ? `#${mean.map(v => Math.round(v / hi * 255).toString(16).padStart(2, "0")).join("")}` : "#000000";
  const tint = f.tint || LOOK_DEFAULTS.tint;
  return { color: hex, strength: hi > 1e-6 ? 1 - lo / hi : 0, transmission: hi, mean, diffusion: look.frost,
    glass: tintsLight(doc), tint, tintStrength: /^#?f{6}$/i.test(tint) ? 0 : 1, frost: look.frost, ripple: look.ripple };
}

/**
 * Offered to Slow Doors, whose current version does not call it: whether murals cast this door's shadow now.
 * The doorLightChanged hook says the answer may have changed.
 */
export function castsDoorLight(wall) {
  const doc = typeof wall === "string" ? canvas?.scene?.walls?.get?.(wall) : wall?.document ?? wall;
  if (!isDoor(doc) || !muralFlags(doc)) return false;
  return currentMurals().some(e => e.wall === doc.id && !e.mural.solid);
}

/** Slow Doors reads this live: while true, murals draw the view through the door, and it stays solid in Slow Doors' flat view. */
export function drawsDoorSight(wall) {
  const doc = typeof wall === "string" ? canvas?.scene?.walls?.get?.(wall) : wall?.document ?? wall;
  if (!isDoor(doc)) return false;
  return muralFlags(doc)?.sight === "image";
}

function diagnose(source) {
  source ??= canvas.lighting?.controlled?.[0]?.lightSource ?? [...(canvas.effects?.lightSources?.values?.() ?? [])].find(s => s?.[KEY]?.on);
  if (source && !source.data && "lightSource" in source) source = source.lightSource;
  const st = source?.[KEY];
  const out = {
    murals: currentMurals().map(e => ({ wall: e.id, length: Math.round(e.mural.len), bottom: Math.round(e.mural.bottom), top: Math.round(e.mural.top), thickness: e.mural.half * 2 })),
    images: [...images].map(([src, e]) => ({ src, loaded: !!e.texture, error: e.error, loadMs: e.loadMs ?? null, prepMs: e.prepMs ?? null })),
    firstDraw: { warm: { ...warm }, firstPaintMs: firstPaint.ms },
    light: source ? { id: source.sourceId, rig: rigFor(source), on: !!st?.on, murals: st?.murals ?? 0, mask: st?.rt ? `${st.rt.width}x${st.rt.height}` : "none", texel: st?.layout?.texel ?? null } : null,
    quality: { level: qualityLevel(), ...quality() },
    swaying: currentMurals().filter(e => e.sway).map(e => e.id),
    stats: { ...stats }, sight: { eye: eyeLevel(), ...sightStats }, glassView: { ...glassStats }, eyeShadow: { on: eyeTest.state.on, ...eyeStats, doors: doorReport() }
  };
  console.log(`${MODULE_ID} | diagnose ${JSON.stringify(out)}`);
  return out;
}

function logVersion() {
  try {
    const v = game.modules?.get?.(MODULE_ID)?.version ?? "?";
    const get = k => { try { return setting(k); } catch { return undefined; } };
    console.log(`penumbra-wall-murals ${v} | sight shadow ${get("eyeBuild") ?? "?"} | eye shadows ${get("eyeShadow") === false ? "off" : "on"}`);
  } catch { /* never in the way */ }
}

Hooks.once("init", () => {
  registerSettings();
  logVersion();
  followLightSources();
  try { kit.installStyles(); } catch (err) { console.error(`${MODULE_ID} | panel kit styles`, err); }
  // currentMurals starts the images loading.
  Hooks.on("canvasReady", () => { deletedWalls.clear(); dropUnusedImages(); murals.dirty = true; currentMurals(); queueAll(); warmUp(canvas.app?.renderer); });
  // The first image takes about a second to prepare, so a sheet opened on a wall with no mural starts the default one,
  // at the light's size and at sight's.
  Hooks.on("renderWallConfig", app => {
    const doc = app?.document ?? app?.object;
    if (muralFlags(doc)) return;
    const go = () => { try { imageFor(DEFAULT_IMAGE); imageFor(DEFAULT_IMAGE, EYE_IMAGE); } catch { /* not yet */ } };
    if (typeof requestIdleCallback === "function") requestIdleCallback(go, { timeout: 1500 }); else setTimeout(go, 200);
  });
  // Swaying lights skipped off screen catch up at once, and a directional light's mask follows the view.
  Hooks.on("canvasPan", () => {
    if (run.ticker) run.last = 0;
    for (const src of canvas?.effects?.lightSources?.values?.() ?? []) if (src?.[KEY]?.directional) queue(src);
  });
  Hooks.on("canvasTearDown", () => {
    stopSway();
    for (const src of canvas?.effects?.lightSources?.values?.() ?? []) release(src);
    pending.clear();
    canvas?.app?.ticker?.remove(flush, null);
    tickerOn = false;
    painter?.destroy(); painter = null;
    murals.list = []; murals.dirty = true;
  });
  // Foundry may still list the wall while deleteWall runs, so everything is looked at again a moment later.
  for (const h of ["createWall", "deleteWall"]) Hooks.on(h, doc => {
    if (h === "deleteWall") deletedWalls.add(doc.id);
    if (!muralFlags(doc)) return;
    murals.dirty = true; queueAll();
    setTimeout(() => { murals.dirty = true; queueAll(); }, 60);
  });
  Hooks.on("updateWall", (doc, changes) => {
    if (touchesMural(doc, changes) || murals.list.some(e => e.wall === doc.id)) { murals.dirty = true; queueAll(); }
    if (changes && "ds" in changes) { doorChanged.set(doc.id, performance.now()); setTimeout(() => { murals.dirty = true; updateSway(); }, DOOR_MOVING_MS + 100); }
    if (changes?.c || changes?.flags?.[MODULE_ID] || heightsChanged(changes)) syncImageTop(doc);
  });
  Hooks.on("createWall", doc => syncImageTop(doc));
  Hooks.on("canvasReady", () => { for (const w of canvas?.walls?.placeables ?? []) syncImageTop(w.document); });
  Hooks.on("slowDoors.edgesChanged", door => {
    const doc = door?.document ?? door ?? null;
    if (!doc || !muralFlags(doc)) return;
    murals.dirty = true;
    for (const src of canvas?.effects?.lightSources?.values?.() ?? []) if (nearDoor(src, doc)) queue(src);
    // An open door casts nothing, which stops the motion ticker; start it again once the door has pieces.
    updateSway();
    clearTimeout(swayAgain); swayAgain = setTimeout(updateSway, 150);
  });
  Hooks.on("renderWallConfig", (app, element) => addWallSection(app, element, { preview: setPreview, sizeOf: cardSizeOf, castersOf, sightOf: sightPreview, doorOpenClear, doorMoving, srcOf: (doc, values) => imageSrc(doc, { ...(doc.flags?.[MODULE_ID]?.[FLAG] ?? {}), ...values, enabled: true }) }));
  Hooks.on("renderSettingsConfig", (app, element) => {
    try { kit.settings.compact(element instanceof HTMLElement ? element : element?.[0] ?? app?.element, { module: MODULE_ID }); }
    catch (err) { console.error(`${MODULE_ID} | settings layout`, err); }
  });
  const reheight = () => { murals.dirty = true; queueAll(); sightAll(); };
  onDefaultWallHeightChanged(reheight);
  Hooks.on("updateScene", (scene, changes) => { if (scene === canvas.scene && heightsChanged(changes)) reheight(); });
  installSight({ muralFlags, imageSrc, wallHeights, pxPerUnit, wrap, eyeCovers, blocksLight, solidSight });
  installGlassView({ currentMurals, pxPerUnit, sightOf, viewer, eyeLevel, eyeCovers, eyeTints, eyeSeenMask, eyeOverlayMask });
  installEyeShadow({ frostHides: () => { try { return Number(setting("frostHides")); } catch { return 0.3; } }, solidSight, currentMurals, muralFlags, imageSrc, imageFor, doorImageOf, pxPerUnit, wrap, onActiveChange: () => sightAll(), doorsCovered: docs => { const ids = new Set(docs.map(d => d.id)); glassChangedFor(w => ids.has(w.id)); }, enabled: () => { try { return setting("eyeShadow") !== false; } catch { return true; } }, build: () => { try { return setting("eyeBuild"); } catch { return "new"; } } });
  onQualityChanged(() => { murals.dirty = true; queueAll(); });
  // A save has already written the flags.
  Hooks.on("closeWallConfig", app => setPreview(app?.document?.id, null));
  Hooks.on("lightingRefresh", () => {
    // A light with no level of its own sees the viewed level's murals.
    const lv = canvas?.level?.id ?? null;
    if (lv !== murals.level) { murals.level = lv; queueAll(); }
  });
  // Slow Doors and Wall Profile read coversDoorSight in every sight sweep.
  const mod = game.modules.get(MODULE_ID);
  if (mod) mod.api = { refresh: () => { murals.dirty = true; queueAll(); flush(); }, diagnose, tintsLight, glassOf, maskFor: s => s?.[KEY]?.rt ?? null, shadowMaskFor, motion: motionApi(MODULE_ID), sightOf, eyeLevel, timeEyeShadow, eyeDebug, saveEyeMask, coversDoorSight, castsDoorLight, drawsDoorSight, probeDoor, quality: () => ({ level: qualityLevel(), ...quality() }) };
});

export const _test = { eyeTest, glassRegions, sightPreview, sightOf, doorPieces, nearDoor, swayTick, run, viewRect, castersOf, shadowMaskFor, QUALITY_LEVELS, currentMurals, updateMask, stateOf: s => s?.[KEY] ?? null, images, murals, stats, previews, onLevel, pacing, cardSizeOf, imageTopOf, syncImageTop, doorOpenClear, doorMoving };
