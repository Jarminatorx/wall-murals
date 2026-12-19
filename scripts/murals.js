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
 * API: game.modules.get("penumbra-wall-murals").api = { refresh, diagnose, eyeDebug, saveEyeMask, tintsLight, glassOf, glassParts, maskFor, shadowMaskFor, motion, quality, timeEyeShadow, coversDoorSight, castsDoorLight, drawsDoorSight }.
 */

import * as fx from "../kit/fx.js";
import { bleedColour, fxOn, fxMovingLook, animatedLook, texelTransmission, gradeTexel, faceLight, heightFromImage, heightFromImageOn, blurPyramid, openPyramid, pyramidLayout, placeLook, coreDoorLeaves, coreDoorHeights, carriesImage, lineGroups, paneTint, alphaGrade, LOOK_DEFAULTS, MODULE_ID, LEVELS, dilate, segDist, muralFrom, lookFrom, EDGE_SOFT, pointRig, directionalRig, relevant, footprint, maskLayout, viewBound, glassGain, paneRow, glassPartsOf, drawScaled, eyeRow } from "./mural-geometry.js";
import { MuralPainter, injectMural, MURAL_UNIFORMS, warmUp, warm, firstPaint } from "./mural-render.js";
import { addWallSection, kit, doorImageOf, DEFAULT_IMAGE } from "./wall-sheet.js";
import { motionsOf, swayOffset, swaying, phaseOf, motionApi } from "./mural-motion.js";
import { installSight, queueWall as sightWall, applyAll as sightAll, sightFor, eyeLevel, cardEye, stats as sightStats } from "./mural-sight.js";
import { pixelsFor, naturalOf, naturalSizes } from "./card-preview.js";
import { installGlassView, stats as glassStats, regions as glassRegions } from "./mural-glass-view.js";
import { installEyeShadow, eyeDebug, saveEyeMask, timeEyeShadow, coversDoorSight, doorReport, probeDoor, tintsView as eyeTints, covers as eyeCovers, glassMask as eyeGlassMask, seenMask as eyeSeenMask, overlayMask as eyeOverlayMask, stats as eyeStats, _test as eyeTest, EYE_IMAGE } from "./mural-eye-shadow.js";
import { isPatternSrc, patternCanvas, patternOf, patternSrc } from "./pattern.js";

const KEY = Symbol(MODULE_ID);
const FLAG = "mural";
const CLASS_PATH = "foundry.canvas.sources.PointLightSource";
const setting = k => game.settings.get(MODULE_ID, k);

/*
 * Quality, as Penumbra does it: Auto follows Foundry's Performance Mode (Low → 2, Medium → 3, High → 4,
 * Maximum → 5), or a fixed level 1–5. With Penumbra running, its own Quality setting decides (one setting for
 * both); this module's is hidden then. Each level (written as a QUALITY_LEVELS entry would be in Penumbra's
 * shared.js, to fold in as its `murals` key later):
 * - minTexel / maxSide: a mask's coarsest grid (world px per texel at least, texels a side at most);
 * - viewSide: a directional light's mask, texels a side at most (0.17.1: it covers the view, not the scene);
 * - maxSteps: steps through a thick mural at most (thin murals take one);
 * - image: the longest side of the image copy a mural reads;
 * - motionMs: how often a swaying mural's shadows move (Penumbra's motion pace);
 * - lightSamples: points of a light's bulb each shadow is averaged over (0.7.0; soft edges, with Penumbra).
 * Visual only (shared rule 1): lower quality is coarser and slower, never hiding or showing anything.
 */
export const QUALITY_LEVELS = {
  1: { minTexel: 4, maxSide: 512, viewSide: 1024, maxSteps: 6, image: 256, motionMs: 100, lightSamples: 4 },
  2: { minTexel: 3, maxSide: 768, viewSide: 1536, maxSteps: 8, image: 256, motionMs: 66, lightSamples: 6 },
  3: { minTexel: 2, maxSide: 1024, viewSide: 2048, maxSteps: 12, image: 512, motionMs: 50, lightSamples: 8 },
  4: { minTexel: 2, maxSide: 1536, viewSide: 2560, maxSteps: 16, image: 512, motionMs: 33, lightSamples: 12 },
  5: { minTexel: 1, maxSide: 2048, viewSide: 3072, maxSteps: 24, image: 1024, motionMs: 16, lightSamples: 16 }
};
const FROM_PERFORMANCE_MODE = { 0: 2, 1: 3, 2: 4, 3: 5 };
/** Does Penumbra's Quality setting decide (Penumbra running, its setting registered)? */
const penumbraQuality = () => !!game.modules?.get?.("penumbra")?.active && !!game.settings?.settings?.has?.("penumbra.general.quality");

/** This client's quality level, 1–5. */
export function qualityLevel() {
  let v = "auto";
  try { v = penumbraQuality() ? game.settings.get("penumbra", "general.quality") : setting("quality"); } catch { /* not registered (tests) */ }
  const n = Number(v);
  if (n >= 1 && n <= 5) return Math.round(n);
  let mode = null;
  try { mode = game.settings.get("core", "performanceMode"); } catch { /* none */ }
  return FROM_PERFORMANCE_MODE[mode] ?? 3;
}
export const quality = () => QUALITY_LEVELS[qualityLevel()];

/** Mask drawing per frame (ms): past it, the remaining lights are drawn next frame (from their latest state). */
const DRAW_BUDGET_MS = 4;

/* -------------------------------------------- */
/*  Settings                                    */
/* -------------------------------------------- */

function registerSettings() {
  const redraw = () => { murals.dirty = true; queueAll(); };
  // Hidden while Penumbra runs: its own Quality setting decides then.
  game.settings.register(MODULE_ID, "quality", {
    name: "PENUMBRA_MURALS.Quality.Name", hint: "PENUMBRA_MURALS.Quality.Hint",
    scope: "client", config: !game.modules?.get?.("penumbra")?.active, type: String, default: "auto",
    choices: { auto: "PENUMBRA_MURALS.Quality.Auto", 1: "PENUMBRA_MURALS.Quality.L1", 2: "PENUMBRA_MURALS.Quality.L2", 3: "PENUMBRA_MURALS.Quality.L3", 4: "PENUMBRA_MURALS.Quality.L4", 5: "PENUMBRA_MURALS.Quality.L5" },
    onChange: redraw
  });
  game.settings.register(MODULE_ID, "defaultHeight", {
    name: "PENUMBRA_MURALS.DefaultHeight.Name", hint: "PENUMBRA_MURALS.DefaultHeight.Hint",
    scope: "world", config: true, type: Number, default: 20, range: { min: 1, max: 100, step: 1 }, onChange: redraw
  });
  // The eye shadow (0.14.0): what a mural with Sight from the image hides from the viewer, in 3D.
  game.settings.register(MODULE_ID, "eyeShadow", {
    name: "PENUMBRA_MURALS.EyeShadow.Name", hint: "PENUMBRA_MURALS.EyeShadow.Hint",
    scope: "client", config: true, type: Boolean, default: true
  });
  // 0.50.0: the sight shadow rebuilt step by step (the user, 12-15); the one before kept as "current".
  game.settings.register(MODULE_ID, "eyeBuild", {
    name: "PENUMBRA_MURALS.EyeBuild.Name", hint: "PENUMBRA_MURALS.EyeBuild.Hint",
    scope: "client", config: true, type: String, default: "new",
    choices: { new: "PENUMBRA_MURALS.EyeBuild.New", current: "PENUMBRA_MURALS.EyeBuild.Current" }
  });
  // 0.71.0 (the user): a token seen only through a mural frosted past this can't be seen or targeted (too blurry).
  game.settings.register(MODULE_ID, "frostHides", {
    name: "PENUMBRA_MURALS.FrostHides.Name", hint: "PENUMBRA_MURALS.FrostHides.Hint",
    scope: "world", config: true, type: Number, default: 0.3, range: { min: 0, max: 1, step: 0.05 },   // 0.72.0: 0.3 (the user)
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
const levelBottom = (lvl = canvas.level) => Number(lvl?.elevation?.bottom ?? lvl?.bottom ?? 0) || 0;

/**
 * The floor a light's shadows fall on (0.16.2, as Penumbra 0.50.1 has it): Enhanced Wall Height's
 * `floorAt({ level })` for the light's level when EWH runs, else EWH's rule (the level's elevation.base, else
 * .bottom), else 0. Before, the level's bottom only: on a level whose base differs, a mural's shadow fell on
 * another floor than the walls' beside it.
 */
function lightFloor(lvl = canvas.level) {
  try {
    const ewh = game.modules?.get?.("enhanced-wall-height");
    const f = ewh?.active && typeof ewh.api?.floorAt === "function" ? ewh.api.floorAt({ level: lvl ?? null }) : undefined;
    if (f !== null && f !== undefined && Number.isFinite(Number(f))) return Number(f);
  } catch { /* EWH's rule below */ }
  const base = Number(lvl?.elevation?.base ?? lvl?.elevation?.bottom ?? lvl?.bottom);
  return Number.isFinite(base) ? base : 0;
}

/**
 * Where a wall with no bottom of its own stands (0.15.12): the lowest floor among the levels it's on (every level
 * when it lists none), not the level being viewed. The user: a mural wall on three levels (bottom −∞, top 15.5 ft)
 * vanished when the token climbed to Level 2 (floor 20 ft): standing on the viewed level's floor, it had no height
 * left. A wall's picture spans the same heights whichever level is viewed. No levels: the viewed level's floor (0).
 */
function wallFloor(doc) {
  const all = [...(canvas?.scene?.levels ?? [])];
  if (!all.length) return levelBottom();
  const ids = doc?.levels;
  const list = ids instanceof Set ? [...ids] : Array.isArray(ids) ? ids : ids && typeof ids[Symbol.iterator] === "function" && typeof ids !== "string" ? [...ids] : [];
  const want = list.map(x => x?.id ?? x);
  const mine = want.length ? all.filter(l => want.includes(l?.id ?? l?._id)) : all;
  // A level's floor as EWH reads it (0.15.13): its base elevation, else its bottom.
  const floors = (mine.length ? mine : all).map(l => Number(l?.elevation?.base ?? l?.elevation?.bottom ?? l?.bottom)).filter(Number.isFinite);
  return floors.length ? Math.min(...floors) : levelBottom();
}

/** Unsaved values from an open wall sheet (live preview), by wall id; dropped when the sheet closes. */
const previews = new Map();

/** A wall's mural settings: the open sheet's unsaved values first, else its flags (raw: getFlag throws while this module's scope isn't registered). */
export const muralFlags = doc => {
  const f = previews.get(doc?.id) ?? doc?.flags?.[MODULE_ID]?.[FLAG];
  // Off (0.11.0, the box in the section's legend): a plain wall. No flag (saved before 0.11.0): on.
  // 0.19.0: an image makes a mural (no Glass box, no plain pane).
  const has = typeof f?.image === "string" && f.image.trim();
  return f && typeof f === "object" && f.enabled !== false && has ? f : null;
};

/** A wall's length and the mural's height (scene units) for the sheet's card, with the sheet's values. */
function cardSizeOf(doc, values = {}) {
  const c = doc?.c ?? [], k = pxPerUnit();
  const length = c.length >= 4 ? Math.hypot(c[2] - c[0], c[3] - c[1]) / k : 0;
  // The wall's heights as the sheet has them now (its Wall Height fields before saving), else as saved.
  const wh = doc?.flags?.["wall-height"] ?? {}, lv = doc?.flags?.levels ?? {};
  const bottom = num(values.wallBottom) ?? num(wh.bottom) ?? num(lv.rangeBottom) ?? wallFloor(doc);
  const ownTop = num(values.wallTop) ?? num(wh.top) ?? num(lv.rangeTop);
  const finiteTop = ownTop !== null && Number.isFinite(ownTop);
  const top = finiteTop ? ownTop : bottom + (Number(setting("defaultHeight")) || 20);
  const out = { length, height: Math.max(0, top - bottom), units: canvas?.scene?.grid?.units ?? "", endless: finiteTop ? null : "wall", band: null };
  // A door: its doorway (Door Bottom / Top), as shares of the wall from its top; an endless one is said so too.
  if (values.door !== false && isDoor(doc)) {
    const d = doorOf(doc, { bottom, top });
    if (d.rawDoorway && d.rawDoorway.top !== undefined && d.rawDoorway.top !== null && !Number.isFinite(Number(d.rawDoorway.top))) out.endless = "door";
    // On a Slow Doors door the card stands to Door Top, not Wall Top (0.10.2): the doorway's band within it.
    if (d.doorway && d.doorway.top > bottom) {
      const t = d.doorway.top;
      out.height = t - bottom;
      out.endless = out.endless === "door" ? "door" : null;
      out.band = { from: 0, to: (t - d.doorway.bottom) / (t - bottom) };
    }
  }
  return out;
}

/** Could this light reach this door (or does it already cast it)? Directional lights reach every door. */
function nearDoor(src, doc) {
  if (src?.[KEY]?.walls?.has(doc.id)) return true;
  const d = src?.data;
  if (!d || isDirectional(src)) return !!d;
  const c = doc.c ?? [], r = sourceRadius(src), reach = Math.hypot(c[2] - c[0], c[3] - c[1]);
  return segDist(d.x, d.y, c[0], c[1], c[2], c[3]) <= r + reach;
}

/** The sheet's live preview: these values for this wall until saved or closed (null: back to its flags). */
export function setPreview(id, values) {
  if (!id) return;
  if (values) previews.set(id, values); else if (!previews.delete(id)) return;
  murals.dirty = true;
  queueAll();
  glassChangedFor(w => w.id === id, true);
  sightWall(id);
}

/**
 * Sight from the image (0.12.0) for the sheet's card: the runs at eye level with the sheet's values (its edited
 * Wall Height fields too), or null. { eye, v, bottom, top, runs }.
 */
function sightPreview(doc, values) {
  const f = { ...(doc?.flags?.[MODULE_ID]?.[FLAG] ?? {}), ...values };
  const src = imageSrc(doc, { ...f, enabled: true });
  const h = wallHeights(doc, f);
  const top = values.wallTop !== undefined ? (Number.isFinite(values.wallTop) ? values.wallTop : h.bottom + (Number(setting("defaultHeight")) || 20)) : h.top;
  const bottom = values.wallBottom !== undefined ? values.wallBottom : h.bottom;
  // 0.21.0: the card's eye: the selected token's, else the one selected last (the Walls layer releases it).
  const { eye, token } = cardEye();
  const who = token?.name ?? token?.document?.name ?? null;
  // 0.31.0 (the user: the card's eye line vanished as soon as Door was set): on a door too, over the card as it
  // stands (from its bottom to Door Top), what sight does along the eye line.
  const size = cardSizeOf(doc, values);
  const t = size.height > 0 ? bottom + size.height : top;
  const s = f.sight === "image" ? sightFor(doc, f, pixelsFor(src), { bottom, top: t }, eye) : null;
  if (s) return { ...s, who };
  // 0.25.0: Sight as the wall, or the image still loading: the eye's height alone (eyeOnly).
  return Number.isFinite(eye) && t > bottom ? { eye, v: eyeRow(eye, bottom, t), runs: [], who, eyeOnly: true } : null;
}

/** The API's sightOf(wall): its sight runs at this client's eye level now, or null (not from its image). */
function sightOf(wall) {
  const doc = typeof wall === "string" ? canvas?.scene?.walls?.get?.(wall) : wall?.document ?? wall;
  const f = muralFlags(doc);
  if (f?.sight !== "image" || isDoor(doc)) return null;
  return sightFor(doc, f, pixelsFor(imageSrc(doc, f)), wallHeights(doc, f));
}

/**
 * For Slow Doors (0.11.0): tintsLight / glassOf of these door walls may have changed without an updateWall (the
 * image finished loading, or the sheet's live preview). "penumbraWallMurals.glassChanged"(wallDoc) asks it to read
 * them again. Previews are told at most every 100 ms per wall (a slider drag).
 */
const glassTold = new Map();
function glassChangedFor(test, paced = false) {
  const walls = canvas?.walls?.placeables?.map(w => w.document) ?? [...(canvas?.scene?.walls ?? [])];
  for (const doc of walls) {
    if (!(Number(doc?.door) > 0) || !test(doc)) continue;
    // 0.15.5: castsDoorLight may have changed with it (an image loaded, the mural previewed on or off).
    const tell = () => { glassTold.delete(doc.id); for (const h of ["glassChanged", "doorLightChanged"]) { try { Hooks.callAll(`penumbraWallMurals.${h}`, doc); } catch (err) { console.error(`${MODULE_ID} | ${h} hook`, err); } } };
    if (!paced) { tell(); continue; }
    if (!glassTold.has(doc.id)) glassTold.set(doc.id, setTimeout(tell, 100));
  }
}

/** A wall's bottom and top (scene units): Wall Height's flags, else the floor and the mural's own height. */
export function wallHeights(doc, f = muralFlags(doc)) {
  const wh = doc?.flags?.["wall-height"] ?? {}, lv = doc?.flags?.levels ?? {};
  const bottom = num(wh.bottom) ?? num(lv.rangeBottom) ?? wallFloor(doc);
  // The wall's own heights only (0.9.0: the mural's Height field is gone); none: the world's Mural height.
  const top = num(wh.top) ?? num(lv.rangeTop) ?? bottom + (Number(setting("defaultHeight")) || 20);
  return { bottom, top };
}

/**
 * Fit "Wall height from image" sets the wall's Wall Top (0.26.0, the user): the wall's bottom + its length × the
 * image's height ÷ width (scene units, to 0.01), or null (not that Fit, a door, no image size yet: `onLoad` runs once
 * there is one). `f`: the mural's settings (saved, or the sheet's); `bottom`: the wall's bottom if not as saved.
 */
export function imageTopOf(doc, f, bottom = null, onLoad = null) {
  if (!f || f.enabled === false || !heightFromImageOn(f) || isDoor(doc) || !Array.isArray(doc?.c) || doc.c.length < 4) return null;
  const n = naturalOf(imageSrc(doc, { ...f, enabled: true }), onLoad);
  const h = n ? heightFromImage(Math.hypot(doc.c[2] - doc.c[0], doc.c[3] - doc.c[1]) / pxPerUnit(), n.w, n.h) : null;
  if (!h) return null;
  const b = Number.isFinite(bottom) ? bottom : wallHeights(doc, f).bottom;
  return Math.round((b + h) * 100) / 100;
}

/**
 * Keep a wall's Wall Top on its image's height (0.26.0): Wall Height's flag, written by the active GM only (once), when
 * the wall's length, bottom, image or Fit change, or its image loads. Its own write comes back as the same top: no loop.
 */
function syncImageTop(doc) {
  try {
    if (!doc?.id || deletedWalls.has(doc.id) || !game.modules?.get?.("wall-height")?.active) return;
    const gm = game.users?.activeGM;
    if (gm ? !gm.isSelf : !game.user?.isGM) return;
    const f = doc.flags?.[MODULE_ID]?.[FLAG];
    const t = imageTopOf(doc, f, null, () => syncImageTop(doc));
    if (t === null) return;
    const cur = num(doc.flags?.["wall-height"]?.top);
    if (cur !== null && Math.abs(cur - t) < 0.005) return;
    doc.update({ "flags.wall-height.top": t })?.catch?.(err => console.warn(`${MODULE_ID} | Wall Top from the image`, err));
  } catch (err) { console.warn(`${MODULE_ID} | Wall Top from the image`, err); }
}

const murals = { list: [], dirty: true, level: null };
const images = new Map();   // src -> { texture, promise, error }

/** The image's small copy (≤ Quality's image size, no mipmaps), loaded once per path and size. */
/**
 * Patterns' pictures kept (0.36.0): each setting draws a new one (dragging a slider, many), so only the last few stay;
 * an older one goes (its textures freed) once no mural draws it.
 */
const PATTERNS_KEPT = 12;
function dropOldPatterns() {
  const ids = [...images.keys()].filter(id => isPatternSrc(id));
  for (const id of ids.slice(0, Math.max(0, ids.length - PATTERNS_KEPT))) {
    const e = images.get(id);
    if (murals.list.some(m => m.texture === e?.texture)) continue;
    images.delete(id);
    try { for (const t of [e?.texture?.penumbraBlur?.texture, e?.texture?.penumbraOpen?.texture, e?.texture?.penumbraOpenInv?.texture, e?.texture]) t?.destroy(true); } catch { /* gone */ }
  }
}

function imageFor(src, max = quality().image) {
  const id = `${src}|${max}`;
  let e = images.get(id);
  if (e) return e;
  e = { src, max, texture: null, error: null, promise: null };
  images.set(id, e);
  if (isPatternSrc(src)) dropOldPatterns();
  e.asked = performance.now();
  e.promise = new Promise(resolve => {
    // 0.36.0: a pattern (pattern.js) is drawn here, in place of a file loaded; then the same as an image.
    const pat = isPatternSrc(src) ? patternCanvas(src) : null;
    const img = pat ?? new Image();
    if (!pat) img.crossOrigin = "anonymous";
    img.onload = () => {
      const tLoaded = performance.now();
      naturalSizes.set(src, { w: img.width, h: img.height });
      try {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
        // 0.24.0: shrunk in well-filtered steps (drawScaled): a one-step downscale aliased slanted edges (the rope).
        const c = drawScaled(img, w, h);
        const g = c.getContext("2d", { willReadFrequently: true });
        // The image and its thickened copies (mural-geometry.js dilate), stacked: one texture, one read a step.
        const straight = g.getImageData(0, 0, w, h).data;
        bleedColour(straight, w, h);           // 0.52.0: the panes' colour runs under the lead (no light lines)
        e.pixels = { data: straight, w, h };   // for glassOf (0.10.0)
        const levels = dilate(straight, w, h, LEVELS);
        const atlas = document.createElement("canvas");
        // 0.24.0: and the pane map (mural-geometry.js paneMap) as the last row.
        atlas.width = w; atlas.height = h * (levels.length + 1);
        const ag = atlas.getContext("2d");
        levels.forEach((l, k) => ag.putImageData(new ImageData(l.data, w, h), 0, k * h));
        ag.putImageData(new ImageData(paneRow(straight, w, h), w, h), 0, levels.length * h);
        e.texture = PIXI.Texture.from(atlas, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES?.OFF ?? 0, wrapMode: PIXI.WRAP_MODES.CLAMP });
        e.texture.penumbraLevels = levels.length;
        e.texture.penumbraRows = levels.length + 1;
        // Its blurred copies (0.7.0, soft edges from a light's bulb): one atlas, level 0 left, the rest on its right.
        const pyr = blurPyramid(new Uint8ClampedArray(straight), w, h), lay = pyramidLayout(pyr);
        const bc = document.createElement("canvas");
        bc.width = lay.W; bc.height = lay.H;
        pyr.forEach((l, k) => bc.getContext("2d").putImageData(new ImageData(l.data, l.w, l.h), lay.rects[k][0], lay.rects[k][1]));
        e.texture.penumbraBlur = { texture: PIXI.Texture.from(bc, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES?.OFF ?? 0, wrapMode: PIXI.WRAP_MODES.CLAMP }), ...lay };
        // 0.27.0: its opened copies (the clearest of each four; Invert's clearest too), for the eye shadow's eye.
        for (const inv of [false, true]) {
          const opy = openPyramid(straight, w, h, inv), olay = pyramidLayout(opy);
          const oc = document.createElement("canvas");
          oc.width = olay.W; oc.height = olay.H;
          opy.forEach((l, k) => oc.getContext("2d").putImageData(new ImageData(l.data, l.w, l.h), olay.rects[k][0], olay.rects[k][1]));
          e.texture[inv ? "penumbraOpenInv" : "penumbraOpen"] = { texture: PIXI.Texture.from(oc, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES?.OFF ?? 0, wrapMode: PIXI.WRAP_MODES.CLAMP }), ...olay };
        }
      } catch (err) { e.error = String(err); console.error(`${MODULE_ID} | image ${src}`, err); }
      // 0.75.0: how long it took (diagnose().images): loading the file, then preparing its copies here.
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

/** A mural's lean now (sway), as a share of its wall, and its signature with it (masks redraw when it moves). */
function lean(e, now = Date.now()) {
  e.mural.sway = e.sway ? swayOffset(e.sway, now, e.phase) * pxPerUnit() / (e.doorLen || e.mural.len) : 0;
  let sig = e.sway ? `${e.base}:${e.mural.sway.toFixed(5)}` : e.base;
  // The motions (0.22.0: the panel kit's fx.js, shared with Penumbra's gobos): the look at this moment, from each
  // client's own clock (fx.fxTime: small numbers, each wall a little out of step with its neighbours).
  if (e.anim) {
    const L = animatedLook(e.look0, fx.fxTime({ id: e.wall }), e.anim);
    e.mural.look = L;
    const u = L.fx ? `${L.fx.A[0].toFixed(4)},${L.fx.B[0].toFixed(4)},${(L.fx.D?.[0] ?? 0).toFixed(4)}` : "";
    sig += `:${L.rotation.toFixed(3)},${L.offsetX.toFixed(5)},${L.offsetY.toFixed(5)},${L.scaleX.toFixed(5)},${L.scaleY.toFixed(5)},${u}`;
  }
  e.sig = sig;
}

/** The scene's murals: [{ id, mural (px), texture, sway, sig }] (those whose image is loaded). */
/** Walls deleted on this canvas (ids are never reused; cleared with the canvas). */
const deletedWalls = new Set();

function currentMurals() {
  if (!murals.dirty) return murals.list;
  murals.dirty = false;
  const k = pxPerUnit(), out = [];
  const walls = canvas.walls?.placeables?.map(w => w.document) ?? [...(canvas.scene?.walls ?? [])];
  // Soft edges (0.13.3): a mural wall's end is free unless another mural wall ends there too (two soft ends
  // overlapping would make a dark seam).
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
    // While a new size loads (Quality changed), the copy already loaded at another size stands in.
    const texture = img.texture ?? [...images.values()].find(x => x.src === img.src && x.texture)?.texture;
    if (!texture) continue;
    const doorLen = Math.hypot(doc.c[2] - doc.c[0], doc.c[3] - doc.c[1]);
    const imgH = (texture.height || 1) / (texture.penumbraRows ?? texture.penumbraLevels ?? 1);
    let { bottom, top } = wallHeights(doc, f);
    // Height from the image (0.8.0): as tall as the image is for the wall's length (not on doors: a door is its wall).
    const fromImage = heightFromImageOn(f) && !isDoor(doc) ? heightFromImage(doorLen / k, texture.width || 1, imgH) : null;
    if (fromImage) top = bottom + fromImage;
    // Sway: the sheet's unsaved values first, else the wall's motion flag (mural-motion.js).
    const sway = previews.get(doc.id)?.motion?.sway ?? motionsOf(doc, MODULE_ID).sway ?? null;
    // A door: its pieces as they stand (one mural each, carrying its slice of the image); else the whole wall.
    const door = isDoor(doc) ? doorOf(doc, { bottom, top }) : null;
    const pieces = door ? door.pieces : [{ segment: doc.c, u: [0, 1] }];
    // A door's leaves fill its doorway (Door Bottom / Top); the image is on the leaves, so its band is the doorway's.
    const band = door?.doorway ?? { bottom, top };
    // Fill on a door defaults to solid (the wall round a doorway, and a leaf outside its image, stop light).
    const ff = door && (f.fillOpacity === undefined || f.fillOpacity === null || f.fillOpacity === "") ? { ...f, fillOpacity: 1 } : f;
    // Fit / Cover (0.6.0): the image's shape against the whole door's (its leaves sharing it), or the wall's.
    const look = placeLook(lookFrom(ff), doorLen / Math.max(1e-6, (band.top - band.bottom) * k), (texture.width || 1) / imgH, { w: doorLen / k, h: band.top - band.bottom });
    const mine = [], add = e => mine.push(e);
    pieces.forEach((p, i) => {
      // A leaf's own heights when it has them (a rising leaf), else the doorway's: the same band moving or at rest.
      const pb = num(p.bottom) ?? band.bottom, pt = num(p.top) ?? band.top;
      const [ax, ay, bx, by] = p.segment;
      // A door's piece casts only within its doorway (a rising leaf goes into the wall above, a sinking one into
      // the floor); its image stays fixed to the leaf.
      // Soft edges (0.13.3): on a plain wall its free ends, top and bottom; a door's pieces only fade in behind it.
      const sf = door ? {} : { softA: ends.get(endKey(doc.c[0], doc.c[1])) === 1, softB: ends.get(endKey(doc.c[2], doc.c[3])) === 1, softZ: true };
      const m = muralFrom({ ...look, ...sf, soft, ax, ay, bx, by, bottom: pb * k, top: pt * k, clipBottom: band.bottom * k, clipTop: band.top * k, thickness: (num(f.thickness) ?? 0) * k, u0: p.u[0], u1: p.u[1] });
      if (!m) return;
      const fxArgs = { lenPx: doorLen, heightPx: (band.top - band.bottom) * k, grid: canvas.dimensions?.size ?? 100 };
      const look0 = m.look;
      if (fxOn(look0)) m.look = animatedLook(look0, fx.fxTime({ id: doc.id }), fxArgs);
      add({
        id: pieces.length > 1 || door ? `${doc.id}#${i}` : doc.id, wall: doc.id, doc, mural: m, texture, doorLen,
        sway: swaying(sway) ? sway : null, phase: phaseOf(doc.id),
        // The motions (fx.js): what the image is on, for grid squares (the whole door, its leaves sharing it). Moving
        // ones redraw (anim); a still Swirl or Ripple bends the image once.
        anim: fxMovingLook(m.look) ? fxArgs : null,
        look0,
        // Turn to face each light (0.8.0; not doors: a door's leaves stand where the door puts them).
        face: f.face === true && !door,
        base: `${doc.id}#${i}:${p.segment.map(v => Math.round(v * 10) / 10).join(",")}:${p.u.join(",")}:${pb},${pt}:${band.bottom},${band.top}:${m.half}:${Object.values(look0).join(",")}:${src}:${f.face === true ? "face" : ""}:s${m.soft},${+m.softA}${+m.softB}${+m.softZ}`
      });
    });
    // The wall round a doorway (0.9.0): solid stretches below and above it, cast as Fill (solid by default).
    if (door?.doorway) for (const [lo, hi, tag] of [[bottom, band.bottom, "below"], [band.top, top, "above"]]) {
      if (!(hi - lo > 1e-6)) continue;
      const m = muralFrom({ ...look, soft, ax: doc.c[0], ay: doc.c[1], bx: doc.c[2], by: doc.c[3], bottom: lo * k, top: hi * k, thickness: (num(f.thickness) ?? 0) * k, solid: true });
      if (!m) continue;
      add({ id: `${doc.id}#${tag}`, wall: doc.id, doc, mural: m, texture, doorLen, sway: null, phase: 0, face: false,
        base: `${doc.id}#${tag}:${doc.c.join(",")}:${lo},${hi}:${m.half}:${look.fillR},${look.fillG},${look.fillB},${look.fillOpacity}` });
    }
    // Seams (0.12.0): a door's pieces on its wall line (the doorway, the wall above and below it, closed leaves)
    // add up what they stop, then multiply into the mask as one (lineGroups): no strip of light between them.
    if (mine.length > 1) lineGroups(mine.map(e => e.mural)).forEach((g, k) => g.forEach(i => { mine[i].group = `${doc.id}:${k}`; mine[i].base += `:g${k}`; }));
    for (const e of mine) { lean(e); out.push(e); }
  }
  murals.list = out;
  return out;
}

/*
 * Doors (agreed with Slow Doors; 1.44.1's answer, wall-mural/HANDOFF.md). A mural on a door wall casts from the
 * door's leaves where they stand, open or shut (an open glass door doesn't vanish: it stands swung):
 * - Slow Doors active: api.doorPieces(doc) → { state, open, live, pieces: [{ segment, u, bottom?, top? }] } for every
 *   door wall (null only for "not a door"). live: as laid down now (moving); else the door at rest. Each piece
 *   casts its slice of the image (a double door's two leaves: one continuous image); a piece with an empty u
 *   (slid into the wall) or u null casts nothing. bottom / top, when given, are the piece's own (a raised or sunk
 *   leaf), clipped to the wall's height. Destroyed: no pieces.
 * - Otherwise (no Slow Doors, or an older one returning null): core's door at rest (coreDoorLeaves, Slow Doors' own
 *   leaf layout), jumping on click as core's walls do; an open Ascend / Descend raised or sunk by its height.
 * Redrawn on slowDoors.edgesChanged (only lights near it) and on updateWall.
 * 0.9.0: the image is on the doorway (Slow Doors' Door Bottom / Top, `doorway` in doorPieces' answer; the whole
 * wall without it), the same band whether Slow Doors reports a moving door or one at rest (no jump as it settles).
 * The wall below and above the doorway casts as Fill, solid by default on doors.
 */
const isDoor = doc => Number(doc?.door) > 0;
/** Each door's last doorway from Slow Doors (0.15.10), for a moving answer that leaves it out. */
const lastDoorway = new Map();
const OPEN_STATE = () => CONST.WALL_DOOR_STATES?.OPEN ?? 1;
function doorPieces(doc, heights) {
  return doorOf(doc, heights).pieces;
}

/**
 * A door as murals see it (0.9.0): its pieces, and its doorway, the band its leaves fill (Slow Doors' Door Bottom /
 * Door Top, absolute, from doorPieces' `doorway`; null: the whole wall, as for core doors). The wall outside the
 * doorway is a solid stretch.
 */
function doorOf(doc, heights) {
  let got = null;
  try {
    const sd = game.modules?.get?.("slow-doors");
    if (sd?.active !== false && typeof sd?.api?.doorPieces === "function") got = sd.api.doorPieces(doc);
  } catch (err) { console.warn(`${MODULE_ID} | slow-doors doorPieces failed for ${doc?.id}`, err); got = null; }
  if (got && typeof got === "object") {
    const pieces = Array.isArray(got.pieces) ? got.pieces.filter(p => Array.isArray(p?.segment) && p.segment.length >= 4 && carriesImage(p)) : [];
    // 0.15.10 (the user: a raised token saw the lintel vanish and flash while a door swung): a moving door's answer
    // without its doorway keeps the last doorway it had, so the wall above it (the lintel) doesn't drop out mid-swing.
    let raw = got.doorway ?? got.band ?? null;
    if (raw) lastDoorway.set(doc.id, raw);
    else if (got.live || got.state === "moving") { raw = lastDoorway.get(doc.id) ?? null; if (raw) stats.doorwayKept++; }
    return { pieces, doorway: bandOf(raw, heights), rawDoorway: raw };
  }
  const raised = heights ? coreDoorHeights(doc, heights.bottom, heights.top, OPEN_STATE()) : null;
  return { pieces: coreDoorLeaves(doc, OPEN_STATE()).filter(carriesImage).map(p => (raised ? { ...p, ...raised } : p)), doorway: null };
}

/**
 * An open door (0.32.0, the user: an open Ascend / Descend / Slide door said "No light casts it yet"): when nothing
 * casts, the sheet says the door's open instead. 0.33.0: any open door (core's open leaves are raised, lowered or slid
 * out of the wall and clipped away when drawn, so asking for pieces in the doorway missed them).
 */
function doorOpenClear(doc) {
  return isDoor(doc) && doc?.ds === OPEN_STATE();
}

/**
 * Is this door swinging, sliding or rising now (0.34.0, the user: "No light casts it" showed while a door closed)?
 * Slow Doors' doorPieces says so (live, or state "moving"); else for a short while after its state changed (core's
 * own animation), DOOR_MOVING_MS.
 */
const DOOR_MOVING_MS = 2500;
const doorChanged = new Map();
function doorMoving(doc) {
  if (!isDoor(doc)) return false;
  try {
    const sd = game.modules?.get?.("slow-doors");
    const got = sd?.active !== false && typeof sd?.api?.doorPieces === "function" ? sd.api.doorPieces(doc) : null;
    if (got && (got.live || got.state === "moving")) return true;
  } catch { /* as below */ }
  const t = doorChanged.get(doc.id);
  return t !== undefined && performance.now() - t < DOOR_MOVING_MS;
}

/** A doorway band { bottom, top } within the wall's heights, or null (none given, or the whole wall). */
function bandOf(b, heights) {
  const lo = num(b?.bottom), hi = num(b?.top);
  if (lo === null && hi === null) return null;
  const bottom = Math.max(heights.bottom, lo ?? heights.bottom), top = Math.min(heights.top, hi ?? heights.top);
  if (!(top > bottom)) return null;
  return bottom <= heights.bottom + 1e-6 && top >= heights.top - 1e-6 ? null : { bottom, top };
}

/** A mural's image: its own, or ("@door") the door's own image (core's door animation texture). */
export const DOOR_IMAGE = "@door";
export function imageSrc(doc, f = muralFlags(doc)) {
  // 0.36.0: a pattern stands in for the image (0.37.0: one tile, the same on any wall).
  const ps = patternOf(f);
  if (ps) return patternSrc(ps);
  const img = String(f?.image ?? "").trim();
  // 0.15.7: "@bars", Slow Doors' Bars Image for this door (doorPieces' barsImage).
  if (img === DOOR_IMAGE || img === "@bars") return doorImageOf(doc, img) || null;
  return img || null;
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
  const k = pxPerUnit(), base = lightFloor(source.level ?? canvas.level);
  const dir = source.object?._penumbraDir;
  if (dir && isDirectional(source)) return withBulb(source, directionalRig({ toLight: Number(dir.toLight) || 0, altitude: Number(dir.altitude) || 45, floor: base * k }));
  const r = sourceRadius(source);
  if (!(r > 0)) return null;
  const doc = source.object?.document;
  let floor = base, z;
  if (doc?.documentName === "Token") {
    floor = Number(doc.elevation) || 0;
    const th = Number(doc.flags?.["wall-height"]?.tokenHeight), dist = Number(canvas.scene?.grid?.distance ?? canvas.dimensions?.distance) || 5;
    z = floor + (th > 0 ? th : Math.max(Number(doc.width) || 1, Number(doc.height) || 1) * dist);
    // 0.16.2 (Penumbra 0.50.1): while Wall Height runs, a token's light sits at its eye (Token#losHeight), as
    // Penumbra's Soft Shadows puts it, so a mural's shadow and the walls' beside it fall from the same point.
    const los = Number(source.object?.losHeight);
    if (game.modules?.get?.("wall-height")?.active && Number.isFinite(los) && los > floor) z = los;
  } else {
    z = Number(doc?.elevation ?? d.elevation ?? 0) || 0;
    const target = source.object?._penumbraSpot?.target;   // a Penumbra spotlight: its floor is its target's
    if (target) floor = Number(target.elevation) || 0;
  }
  if (!(z > floor + 1e-6)) z = floor + (Number(setting("floorLampHeight")) || 10);
  return withBulb(source, pointRig({ x: d.x, y: d.y, z: z * k, floor: floor * k, radius: r }));
}

/**
 * The light's bulb as Penumbra's Soft Shadows has it (0.7.0), so a mural's shadow softens exactly as the walls'
 * do: its size (a radius in grid units; for a directional light an angle in degrees, its angular radius), capped
 * at 0.95 × the light's radius as Penumbra caps it. None without Penumbra, or with its soft shadows off for this
 * light: hard, as before.
 */
function withBulb(source, rig) {
  try {
    const cfg = game.modules.get("penumbra")?.api?.softShadows?.config?.(source);
    const size = Number(cfg?.size);
    if (!cfg?.on || !(size > 0)) return rig;
    if (rig.kind === "directional") return { ...rig, bulb: Math.tan(Math.min(30, size) * Math.PI / 180) };
    return { ...rig, bulb: Math.min(size * canvas.dimensions.size, 0.95 * rig.radius) };
  } catch { return rig; }
}

/**
 * From Penumbra, read live (0.18.0; Penumbra 0.50.13 / 0.50.15): how bright the light shows (api.lightAppears, for
 * glass glow) and how much of an image filter its background layer shows (api.filterLevel: none at Brightness 0, so
 * glass doesn't colour the map with no light to filter). 1 without Penumbra or without the name.
 */
function penumbraLevel(name, source) {
  try {
    const f = game.modules?.get?.("penumbra")?.api?.[name];
    const v = typeof f === "function" ? Number(f(source)) : NaN;
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
  } catch { return 1; }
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
/*
 * The cost guard (0.9.0; 0.8.0 drew cheaply while things changed, and the switch back to full quality showed as
 * a pop): a light's shadows are always drawn at full Quality, but while they keep changing (the light moving, a
 * door swinging, a mural swaying or being edited) at most once per Quality's motion pace (motionMs: 16–100 ms).
 * The last change is always drawn (a trailing draw), so they never stay behind.
 */
/*
 * Levels (0.8.1): a mural casts for a light only if core puts its wall on that light's level, the same rule core
 * uses for the walls a light sees. No level logic of its own: which floor, light from a balcony and the rest are
 * Penumbra's and core's (the user, 2026-10-31). The light's level: its own (source.level), else the level viewed.
 * No levels in the scene: every mural.
 */
function lightLevel(source) {
  return source?.level ?? canvas?.level ?? null;
}

/** Is this wall on this level, by core's own test (CanvasDocument#includedInLevel; no levels listed = every level)? */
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

/** This light's view of a mural: turned to face it when the mural asks (0.8.0). */
const muralFor = (e, rig) => (e.face ? faceLight(e.mural, rig) : e.mural);

/** Work out (and draw if it changed) this light's mask. */
function updateMask(source) {
  const st = (source[KEY] ??= {});
  const rig = rigFor(source);
  const level = lightLevel(source);
  // 0.67.0: a mural letting no light by stops light on its wall (mural-sight.js), so it casts nothing of its own: the
  // light's shadow is the plain wall's (the user: thicker and blurrier than its neighbours with both drawn).
  const list = rig ? currentMurals().filter(e => onLevel(e.doc, level) && !(Number(e.doc?.door) > 0 ? false : blocksLight(e.doc))).map(e => ({ e, m: muralFor(e, rig) })).filter(x => relevant(x.m, rig)) : [];
  if (!list.length) return setOff(source);
  const r = sourceRadius(source), sx = source.data.x - r, sy = source.data.y - r;
  let bound = [sx, sy, 2 * r, 2 * r];
  const q = quality();
  let maxSide = q.maxSide;
  // A directional light (0.17.1): one mask for every mural in the scene made it coarse on a big scene (4–8 px a
  // texel on the 48-square test scene, the lattice chunky: the user). It covers the view now (snapped: small
  // pans keep it), at its own size cap; panning draws it again (canvasPan).
  if (rig.kind === "directional") {
    const s = canvas.dimensions.sceneRect;
    bound = viewBound(viewRect(0.15), [s.x, s.y, s.width, s.height]);
    maxSide = q.viewSide ?? q.maxSide;
  }
  const items = list.map(({ e, m }) => ({ mural: m, texture: e.texture, footprint: footprint(m, rig), sig: e.sig, group: e.group ?? null }));
  const layout = bound && maskLayout(items.map(i => i.footprint), bound, { minTexel: q.minTexel, maxSide });
  if (!layout) return setOff(source);
  const rk = [...(rig.kind === "point" ? [rig.x, rig.y, rig.z, rig.floor, rig.radius] : [rig.dx, rig.dy, rig.dz, rig.floor]), rig.bulb ?? 0];
  const base = `${qualityLevel()}|${rk.map(v => v.toFixed(4)).join(",")}|${layout.rect.join(",")}|${items.map(i => i.sig).join(";")}`;
  // The cost guard: changed, and drawn less than motionMs ago → draw it a little later (a trailing draw).
  const key = base;
  const now = performance.now();
  if (pacing.on && st.key && st.key !== key && st.rt && !st.rt.destroyed && now - (st.drawnAt ?? -Infinity) < q.motionMs) {
    stats.paced++;
    drawLater(source, st, q.motionMs - (now - st.drawnAt));
    // Meanwhile the last mask stays where it was in the world (the light's square moves with it).
    if (st.layout) {
      const [rx, ry, rw, rh] = st.layout.rect;
      st.uvRect = new Float32Array([(rx - sx) / (2 * r), (ry - sy) / (2 * r), rw / (2 * r), rh / (2 * r)]);
      applyUniforms(source);
    }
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
  const [rx, ry, rw, rh] = layout.rect;
  st.uvRect = new Float32Array([(rx - sx) / (2 * r), (ry - sy) / (2 * r), rw / (2 * r), rh / (2 * r)]);
  st.layout = layout;
  st.murals = items.length;
  st.swaying = list.some(x => x.e.sway || x.e.anim);
  st.walls = new Set(list.map(x => x.e.wall));
  st.on = true;
  st.darkness = darknessOf(source);
  // Glass glow (0.18.0): one gain a light, so the strongest Glow of its murals (Glow lives on the mural).
  st.glow = Math.max(0, ...list.filter(x => !x.e.mural.solid).map(x => x.e.mural.look?.glow ?? 1));
  applyUniforms(source);
  if (st.changed) { st.changed = false; maskChanged(source); }
}

/**
 * The Penumbra hook (0.11.0): Penumbra's soft-shadow overlay darkens the canvas by the light each light is
 * missing, from its own wall masks. It doesn't see murals, so a mural's shadow came out lighter than a
 * wall's whenever the scene's darkness was below 1. shadowMaskFor(source) hands Penumbra this light's mask
 * (format "penumbra-mural-v1": premultiplied RGB = what passes × A, A = 1 − solid/2, over `rect` in world
 * px); the hook tells it to compose again.
 */
function shadowMaskFor(source) {
  const st = source?.[KEY];
  if (!st?.on || !st.rt || st.rt.destroyed || !st.layout) return null;
  return { texture: st.rt, rect: Float32Array.from(st.layout.rect), format: "penumbra-mural-v1" };
}
function maskChanged(source) {
  try { Hooks.callAll("penumbraWallMurals.maskChanged", source); } catch (err) { console.error(`${MODULE_ID} | maskChanged hook`, err); }
}

/** How many lights cast this wall's mural now (the sheet's status line). */
function castersOf(id) {
  let n = 0;
  for (const src of canvas?.effects?.lightSources?.values?.() ?? []) if (src?.[KEY]?.on && src[KEY].walls?.has(id)) n++;
  return n;
}

/** The cost guard's pacing (tests turn it off to see each change drawn at once). */
const pacing = { on: true };

/** Draw this light again in `ms` (once: a later change replaces the timer). */
function drawLater(source, st, ms) {
  if (st.later) return;
  st.later = setTimeout(() => { st.later = null; if (!source.destroyed) queue(source); }, Math.max(1, ms) + 1);
}

function setOff(source) {
  const st = (source[KEY] ??= {});
  const was = st.on;
  st.on = false;
  st.murals = 0;
  applyUniforms(source);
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

/** 0.65.0: whether Penumbra's soft shadows patched this light shader too (its fragment source holds penumbraVisibility). */
const softShadedCache = new WeakMap();
function softShaded(sh) {
  const prog = sh?.program;
  if (!prog) return false;
  if (!softShadedCache.has(prog)) softShadedCache.set(prog, String(prog.fragmentSrc ?? "").includes("penumbraVisibility("));
  return softShadedCache.get(prog);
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
    // 0.18.0: glass glow on the illumination and coloration layers; the background fades by Brightness instead.
    const layer = layerId ?? layerOf(source, sh), bg = layer === "background";
    if ("penumbraMuralGain" in u) u.penumbraMuralGain = on && !bg ? glassGain(penumbraLevel("lightAppears", source), st.glow ?? 1) : 1;
    if ("penumbraMuralLevel" in u) u.penumbraMuralLevel = on && bg ? penumbraLevel("filterLevel", source) : 1;
    // The illumination layer (blended MAX over the darkness): the shadow scales the light towards the darkness.
    // 0.65.0 (the user: Alpha Lift 1 still lit the floor past the window; found live): with Penumbra's soft shadows
    // in the same shader (penumbraVisibility), a shadow takes the light away (colour and alpha), as Penumbra does
    // for its own walls; shading towards the background colour drew that mid grey over the darkness.
    const illum = layer === "illumination" && !softShaded(sh);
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
const stats = { draws: 0, kept: 0, paced: 0, deferred: 0, swayTicks: 0, culled: 0, doorwayKept: 0 };
let tickerOn = false;

function queue(source) {
  pending.add(source);
  const ticker = canvas?.app?.ticker;
  // LOW + 2 (0.15.0): before Penumbra's soft shadows (LOW + 1), which compose our masks into their overlay; at the
  // same priority Penumbra could go first and use the last frame's mask (a moving light flickered: the user).
  if (!tickerOn && ticker) { ticker.add(flush, null, (PIXI.UPDATE_PRIORITY?.LOW ?? -25) + 2); tickerOn = true; }
}

function queueAll() {
  for (const src of canvas?.effects?.lightSources?.values?.() ?? []) queue(src);
  updateSway();
}

/* -------------------------------------------- */
/*  Sway: running (as Penumbra's motion.js)     */
/* -------------------------------------------- */

const run = { ticker: null, last: 0 };
let swayAgain = 0;

/** At Quality's motion pace: lean each swaying mural, and redraw only the lights that reach one. */
function swayTick() {
  const now = performance.now();
  if (now - run.last < (quality().motionMs ?? 33)) return;
  run.last = now;
  const moving = currentMurals().filter(e => e.sway || e.anim);
  if (!moving.length) { stopSway(); return; }
  const t = Date.now();
  for (const e of moving) lean(e, t);
  stats.swayTicks++;
  // Only lights whose mural shadows are on screen (0.11.0): one out of view keeps its last mask until it's back.
  const view = viewRect();
  for (const src of canvas?.effects?.lightSources?.values?.() ?? []) {
    const st = src?.[KEY];
    if (!st?.swaying) continue;
    if (view && st.layout && !overlaps(st.layout.rect, view)) { stats.culled++; continue; }
    queue(src);
  }
}

/** What's on screen, in world px ([x, y, w, h], a little margin round it); null when it can't be told. */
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
/** The sway ticker runs only while some mural sways. */
export function updateSway() {
  if (!canvas?.dimensions) return;
  if (currentMurals().some(e => e.sway || e.anim)) {
    if (!run.ticker && canvas?.app?.ticker) { run.ticker = swayTick; canvas.app.ticker.add(run.ticker); }
  } else stopSway();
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
    // Never trail: past the frame's budget the rest wait for the next frame (each keeps only its latest state).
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

/**
 * For Slow Doors (its See-through doors): does this wall's mural let light through somewhere? 0.19.0 (no Glass box):
 * true while the mural is on and its picture, after the alpha grade, has see-through parts (a texel at most
 * SEE_THROUGH dense), or Fill shows round it and isn't solid. Then Slow Doors treats the door as see-through and the
 * mural shades the light and the view. A fully solid picture (a painting): false, as before with the Glass box off.
 * False while the picture loads; `penumbraWallMurals.glassChanged` asks Slow Doors to read it again.
 */
const SEE_THROUGH = 0.95;
/**
 * 0.66.0 (the user: Alpha Lift 1 still showed the floor past the window; found live): whether nothing of the mural
 * lets light by (every texel fully dense, no glass, no see-through Fill round it). Then its wall stops light as a
 * plain wall does (mural-sight.js, this client), so a token doesn't see the floor beyond as inside the light either.
 * False while the image loads (onLoad is called once it has).
 */
/** 0.67.0: and nothing lets sight by either (Sight density 1 or more): the wall's own sight, no eye shadow. */
export const solidSight = doc => !(Number(doc?.door) > 0) && blocksLight(doc) && (Number(muralFlags(doc)?.sightDensity ?? 1) >= 1);
const blocksCache = new Map();
export function blocksLight(doc, onLoad) {
  const f = muralFlags(doc), src = f ? imageSrc(doc, f) : null;
  if (!src) return false;
  const look = lookFrom(f);
  if (look.glassParts === "bars" || look.glassParts === "gaps") return false;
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
export function tintsLight(wall) {
  // A WallDocument (what Slow Doors passes), its placeable or its id.
  const doc = typeof wall === "string" ? canvas?.scene?.walls?.get?.(wall) : wall?.document ?? wall;
  const f = muralFlags(doc), src = f ? imageSrc(doc, f) : null;
  if (!src) return false;
  const look = lookFrom(f);
  // 0.24.0: Bars are glass: every part lets light by (the bars as glass, the gaps clear).
  if (look.glassParts === "bars") return true;
  // Fill round the picture, not solid.
  const framed = !(look.tile ? look.tile !== "off" : look.repeat) && (look.fit !== "stretch" || Math.abs(look.scaleX) < 0.999 || Math.abs(look.scaleY) < 0.999 || Math.abs(look.offsetX) > 1e-3 || Math.abs(look.offsetY) > 1e-3 || Math.abs(look.rotation) > 1e-3);
  if (framed && look.fillOpacity < SEE_THROUGH) return true;
  const px = imageFor(src).pixels ?? [...images.values()].find(x => x.src === src && x.pixels)?.pixels;
  if (!px) return false;
  const key = `${src}|${look.alphaInvert}|${look.alphaLift}|${look.alphaGain}|${look.alphaGamma}|${look.glassParts}`;
  if (!seeThroughCache.has(key)) {
    let any = false;
    for (let i = 3; i < px.data.length && !any; i += 4) if (alphaGrade(px.data[i] / 255, look).d <= SEE_THROUGH) any = true;
    seeThroughCache.set(key, any);
  }
  return seeThroughCache.get(key);
}

/**
 * What the mural does to the light through it, as one glass (0.10.0; for Slow Doors' door glass): `{ color:
 * "#rrggbb", strength: 0–1, transmission: 0–1, mean: [r, g, b], diffusion, glass, tint, tintStrength, frost, ripple }`
 * (0.19.0: glass = tintsLight; tint the colour grade's Tint, tintStrength 1 when it isn't white), or null (no mural,
 * or its image still loading). `mean`: the light let through, averaged over the image (its look: the colour and alpha
 * grades). `color`: that light at full brightness (its brightest channel 1). `strength`: how coloured it is (0 grey,
 * 1 one colour only). `transmission`: how much gets through (its brightest channel). Redrawn with the wall: read it
 * again on updateWall.
 */
export function glassOf(wall) {
  const doc = typeof wall === "string" ? canvas?.scene?.walls?.get?.(wall) : wall?.document ?? wall;
  const f = muralFlags(doc), src = f ? imageSrc(doc, f) : null;
  if (!src) return null;
  const e = imageFor(src), px = e.pixels ?? [...images.values()].find(x => x.src === src && x.pixels)?.pixels;
  if (!px) return null;
  const look = lookFrom(f), N = 48, mean = [0, 0, 0];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = Math.min(px.w - 1, Math.floor((i + 0.5) / N * px.w)), y = Math.min(px.h - 1, Math.floor((j + 0.5) / N * px.h)), o = (y * px.w + x) * 4;
    const T = texelTransmission(gradeTexel([px.data[o] / 255, px.data[o + 1] / 255, px.data[o + 2] / 255, px.data[o + 3] / 255], look), look);
    for (let c = 0; c < 3; c++) mean[c] += T[c] / (N * N);
  }
  const hi = Math.max(...mean), lo = Math.min(...mean);
  const hex = hi > 1e-6 ? `#${mean.map(v => Math.round(v / hi * 255).toString(16).padStart(2, "0")).join("")}` : "#000000";
  // diffusion (0.12.0): Frost, as edge-conventions' lightFilter has it (frosted glass softens what lies beyond).
  // 0.19.0: glass = tintsLight (see-through somewhere); tint the colour grade's Tint (tintStrength 1 when it's set).
  const tint = f.tint || LOOK_DEFAULTS.tint;
  return { color: hex, strength: hi > 1e-6 ? 1 - lo / hi : 0, transmission: hi, mean, diffusion: look.frost,
    glass: tintsLight(doc), tint, tintStrength: /^#?f{6}$/i.test(tint) ? 0 : 1, frost: look.frost, ripple: look.ripple,
    glassParts: look.glassParts === "none" ? null : look.glassParts };
}

/**
 * For Slow Doors (1.47.31's ask, built 0.24.0): which part of this wall's mural is glass: "bars" (what the picture
 * draws is glass, the gaps clear), "gaps" (the picture solid, the gaps glass), or null (no mural, or Glass None: the
 * picture as it is). Read it live, as tintsLight.
 */
export function glassParts(wall) {
  const doc = typeof wall === "string" ? canvas?.scene?.walls?.get?.(wall) : wall?.document ?? wall;
  const f = muralFlags(doc);
  if (!f) return null;
  const g = glassPartsOf(f);
  return g === "none" ? null : g;
}

/**
 * For Slow Doors' image bars (0.15.5): does murals cast this door's shadow now? True only while its mural is on, its
 * image is loaded and its pieces are being cast (they stand where Slow Doors put them): then Slow Doors' image bars
 * let light by, and the mural shades it. Otherwise false, and Slow Doors' flat bars block light as before. Read it
 * when the door's pieces are placed; `penumbraWallMurals.doorLightChanged`(wallDoc) says it may have changed.
 */
export function castsDoorLight(wall) {
  const doc = typeof wall === "string" ? canvas?.scene?.walls?.get?.(wall) : wall?.document ?? wall;
  if (!isDoor(doc) || !muralFlags(doc)) return false;
  return currentMurals().some(e => e.wall === doc.id && !e.mural.solid);
}

/**
 * For Slow Doors (1.47.24's ask): does murals draw this door's sight? True while the door's mural is on with Sight
 * from the image. Slow Doors then hands the door's glass to murals (its tint follows its own pieces, and can't see the
 * eye shadow's shape): with a Tint, Frost or Ripple, murals draws the view through it; without, plain see-through
 * glass, tinted by neither. Read it live each time, as tintsLight.
 */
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
    firstDraw: { warm: { ...warm }, firstPaintMs: firstPaint.ms },   // 0.75.0: the shader's warm-up, the first draw
    light: source ? { id: source.sourceId, rig: rigFor(source), on: !!st?.on, murals: st?.murals ?? 0, mask: st?.rt ? `${st.rt.width}x${st.rt.height}` : "none", texel: st?.layout?.texel ?? null, darkness: st?.darkness ?? null } : null,
    quality: { level: qualityLevel(), from: penumbraQuality() ? "penumbra" : "this module", ...quality() },
    swaying: currentMurals().filter(e => e.sway).map(e => e.id),
    stats: { ...stats }, failures: { ...failures }, sight: { eye: eyeLevel(), ...sightStats }, glassView: { ...glassStats }, eyeShadow: { on: eyeTest.state.on, ...eyeStats, doors: doorReport() }
  };
  console.log(`${MODULE_ID} | diagnose ${JSON.stringify(out)}`);
  return out;
}

// 0.66.0 (the user: a line at the top of the console, as Penumbra and EWH have): which version is running, and the
// settings that change what's drawn. 0.70.0: at init, beside theirs (at ready it came far down, after Foundry's own).
function logVersion() {
  try {
    const v = game.modules?.get?.(MODULE_ID)?.version ?? "?";
    const get = k => { try { return setting(k); } catch { return undefined; } };
    console.log(`penumbra-wall-murals ${v} | sight shadow ${get("eyeBuild") ?? "?"} | eye shadows ${get("eyeShadow") === false ? "off" : "on"} | penumbra ${game.modules?.get?.("penumbra")?.active ? "on" : "off"} | ewh ${game.modules?.get?.("enhanced-wall-height")?.active ? "on" : "off"}`);
  } catch { /* never in the way */ }
}

Hooks.once("init", () => {
  registerSettings();
  logVersion();
  patch();
  // The panel kit's look (prefix pwm), once.
  try { kit.installStyles(); } catch (err) { console.error(`${MODULE_ID} | panel kit styles`, err); }
  // The scene's images start loading as soon as it's drawn (each light is drawn again once they're in).
  Hooks.on("canvasReady", () => { deletedWalls.clear(); murals.dirty = true; currentMurals(); queueAll(); warmUp(canvas.app?.renderer); });
  // 0.75.0 (the user: a 3 second wait the first time a wall becomes a mural): when a wall sheet opens on a wall
  // with no mural yet, the default image (what ticking Mural puts in) is got ready while the sheet is read, at both
  // sizes (the light's and sight's), in idle time.
  Hooks.on("renderWallConfig", app => {
    const doc = app?.document ?? app?.object;
    if (muralFlags(doc)) return;
    const go = () => { try { imageFor(DEFAULT_IMAGE); imageFor(DEFAULT_IMAGE, EYE_IMAGE); } catch { /* not yet */ } };
    if (typeof requestIdleCallback === "function") requestIdleCallback(go, { timeout: 1500 }); else setTimeout(go, 200);
  });
  // Swaying lights skipped while off screen (0.11.0) catch up as soon as the view comes to them.
  // A directional light's mask covers the view (0.17.1): look again (drawn only if its snapped rect moved).
  Hooks.on("canvasPan", () => {
    if (run.ticker) run.last = 0;
    for (const src of canvas?.effects?.lightSources?.values?.() ?? []) if (src?.[KEY] && isDirectional(src)) queue(src);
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
  // 0.13.1: a deleted wall is gone at once (Foundry may still list its placeable while the hook runs, so the redraw
  // kept it: a ghost until the view was refreshed), and everything is looked at again a moment later.
  for (const h of ["createWall", "deleteWall"]) Hooks.on(h, doc => {
    if (h === "deleteWall") deletedWalls.add(doc.id);
    if (!muralFlags(doc)) return;
    murals.dirty = true; queueAll();
    setTimeout(() => { murals.dirty = true; queueAll(); }, 60);
  });
  Hooks.on("updateWall", (doc, changes) => {
    if (touchesMural(doc, changes) || murals.list.some(e => e.wall === doc.id)) { murals.dirty = true; queueAll(); }
    if (changes && "ds" in changes) { doorChanged.set(doc.id, performance.now()); setTimeout(() => { murals.dirty = true; updateSway(); }, DOOR_MOVING_MS + 100); }
    // 0.26.0: its length, bottom, image or Fit changed: Wall Top follows the image (dragging an end on the canvas too).
    if (changes?.c || changes?.flags?.[MODULE_ID] || changes?.flags?.["wall-height"]) syncImageTop(doc);
  });
  Hooks.on("createWall", doc => syncImageTop(doc));
  Hooks.on("canvasReady", () => { for (const w of canvas?.walls?.placeables ?? []) syncImageTop(w.document); });
  // A door moving (Slow Doors): its pieces again, and only the lights near it (or casting it) redrawn.
  Hooks.on("slowDoors.edgesChanged", door => {
    const doc = door?.document ?? door ?? null;
    if (!doc || !muralFlags(doc)) return;
    murals.dirty = true;
    for (const src of canvas?.effects?.lightSources?.values?.() ?? []) if (nearDoor(src, doc)) queue(src);
    // 0.39.0 (the user: after a door opened or closed its mural's motions froze till a knob was touched): the motion
    // ticker stops while no mural moves (an open door casts nothing); start it again once the door has pieces.
    updateSway();
    clearTimeout(swayAgain); swayAgain = setTimeout(updateSway, 150);
  });
  Hooks.on("renderWallConfig", (app, element) => addWallSection(app, element, { preview: setPreview, sizeOf: cardSizeOf, castersOf, sightOf: sightPreview, imageTopOf, doorOpenClear, doorMoving, srcOf: (doc, values) => imageSrc(doc, { ...(doc.flags?.[MODULE_ID]?.[FLAG] ?? {}), ...values, enabled: true }) }));
  // Panel kit 1.6: this module's rows in Game Settings, one compact line each (description behind a (?), the
  // `.Short` description after the title).
  Hooks.on("renderSettingsConfig", (app, element) => {
    try { kit.settings.compact(element instanceof HTMLElement ? element : element?.[0] ?? app?.element, { module: MODULE_ID }); }
    catch (err) { console.error(`${MODULE_ID} | settings layout`, err); }
  });
  // Sight from the image (0.12.0): mural-sight.js.
  installSight({ muralFlags, imageSrc, wallHeights, pxPerUnit, levelBottom: () => levelBottom(), wrap, eyeCovers, blocksLight, solidSight });
  // The view through glass (0.13.0): mural-glass-view.js.
  installGlassView({ currentMurals, pxPerUnit, sightOf, eyeLevel, eyeCovers, eyeTints, eyeGlassMask, eyeSeenMask, eyeOverlayMask });
  // The eye shadow (0.14.0): mural-eye-shadow.js.
  installEyeShadow({ frostHides: () => { try { return Number(setting("frostHides")); } catch { return 0.3; } }, solidSight, currentMurals, muralFlags, imageSrc, imageFor, doorImageOf, wallFloor, pxPerUnit, wrap, onActiveChange: () => sightAll(), doorsCovered: docs => { const ids = new Set(docs.map(d => d.id)); glassChangedFor(w => ids.has(w.id)); }, enabled: () => { try { return setting("eyeShadow") !== false; } catch { return true; } }, build: () => { try { return setting("eyeBuild"); } catch { return "new"; } } });
  // Quality: Penumbra's setting changing (its hook), or Foundry's Performance Mode (Auto follows it).
  const requality = () => { murals.dirty = true; queueAll(); };
  Hooks.on("penumbraQuality", requality);
  // 0.18.0: Penumbra's Lighting Multiplier (general.brightnessAt) changes how bright lights show: glow and level again.
  const reglow = key => { if (/general\.brightnessAt$/.test(String(key ?? "")) || key === null) for (const src of canvas?.effects?.lightSources?.values?.() ?? []) if (src?.[KEY]?.on) applyUniforms(src); };
  Hooks.on("updateSetting", st => reglow(st?.key));
  Hooks.on("clientSettingChanged", reglow);
  Hooks.on("penumbraSettingsPreview", reglow);
  Hooks.on("clientSettingChanged", key => { if (key === "core.performanceMode" || key === "penumbra.general.quality") requality(); });
  // Closed (saved or not): the wall's own flags again (a save has already written them).
  Hooks.on("closeWallConfig", app => setPreview(app?.document?.id, null));
  // The scene's darkness changing (its colour is the illumination layer's floor): uniforms again, nothing redrawn.
  Hooks.on("lightingRefresh", () => {
    // The level viewed changed: lights on every level now see that level's murals.
    const lv = canvas?.level?.id ?? null;
    if (lv !== murals.level) { murals.level = lv; queueAll(); }
    for (const src of canvas?.effects?.lightSources?.values?.() ?? []) if (src?.[KEY]?.on) applyUniforms(src);
  });
  const mod = game.modules.get(MODULE_ID);
  if (mod) mod.api = { refresh: () => { murals.dirty = true; queueAll(); flush(); }, diagnose, tintsLight, glassOf, glassParts, maskFor: s => s?.[KEY]?.rt ?? null, shadowMaskFor, motion: motionApi(MODULE_ID), sightOf, eyeLevel, timeEyeShadow, eyeDebug, saveEyeMask, coversDoorSight, castsDoorLight, drawsDoorSight, probeDoor, quality: () => ({ level: qualityLevel(), ...quality(), from: penumbraQuality() ? "penumbra" : "this module" }) };
});

/** For tests. */
export const _test = { wallFloor, eyeTest, glassRegions, sightPreview, sightOf, doorPieces, nearDoor, swayTick, run, viewRect, castersOf, shadowMaskFor, QUALITY_LEVELS, currentMurals, updateMask, muralShaderFor, stateOf: s => s?.[KEY] ?? null, images, murals, stats, previews, onLevel, pacing, cardSizeOf, imageTopOf, syncImageTop, doorOpenClear, doorMoving };
