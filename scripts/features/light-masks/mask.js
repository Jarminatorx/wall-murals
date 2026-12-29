import { MODULE_ID } from "../../core/ids.js";
import { relevant, footprint } from "../../core/shadow/footprint.js";
import { maskLayout, viewBound } from "../../core/shadow/mask-layout.js";
import { faceLight } from "../../core/shadow/mural.js";
import { sceneRect, viewRect } from "../../host/canvas.js";
import { alive, dropTarget, sizedTarget } from "../../host/gpu.js";
import { provideShade, qualityLevel } from "../../host/penumbra.js";
import { isDoor } from "../../murals/doors/pieces.js";
import { current } from "../../murals/list.js";
import { moves } from "../../murals/motion.js";
import { MuralPainter } from "../../murals/painter/index.js";
import { quality } from "../../murals/quality.js";
import { blocksLight } from "../../murals/see-through.js";
import { rigFor } from "./rig.js";

const states = new WeakMap();   // light source → { rt, key, layout, on, walls, … }
let painter = null;

export const stats = { draws: 0, kept: 0, paced: 0, deferred: 0, culled: 0 };

export const stateOf = source => states.get(source) ?? null;

function ownState(source) {
  if (!states.has(source)) states.set(source, { on: false, murals: 0 });
  return states.get(source);
}

/** Core's rule: a light sees the walls on its own level, else on the viewed one. */
const lightLevel = source => source.level ?? canvas.level;

/** The murals the light reaches, each as it casts from there. */
function castersFor(source, rig) {
  const level = lightLevel(source);
  const casters = current()
    // A wall whose mural blocks all light stops it itself (flat-sight.js); a mask too makes the shadow thicker and blurrier.
    .filter(e => e.doc.includedInLevel(level) && (isDoor(e.doc) || !blocksLight(e.doc)))
    .map(e => ({ e, mural: e.face ? faceLight(e.mural, rig) : e.mural }))
    .filter(({ mural }) => relevant(mural, rig))
    .map(({ e, mural }) => ({ e, item: { mural, texture: e.texture, footprint: footprint(mural, rig), group: e.group ?? null } }));
  // Jambs only join a door to its neighbours, whose own shadow Penumbra draws.
  return casters.some(({ e }) => !e.jamb) ? casters : [];
}

/** One mask over a big scene is coarse, so a directional light's covers the view, snapped so small pans keep it. */
function layoutFor(casters, rig) {
  const { minTexel, maxSide, viewSide } = quality(), directional = rig.kind === "directional";
  const bound = directional ? viewBound(viewRect(0.15), sceneRect()) : [rig.x - rig.radius, rig.y - rig.radius, 2 * rig.radius, 2 * rig.radius];
  return bound && maskLayout(casters.map(({ item }) => item.footprint), bound, { minTexel, maxSide: directional ? viewSide : maxSide });
}

function keyOf(casters, rig, layout) {
  const place = rig.kind === "point" ? [rig.x, rig.y, rig.z, rig.floor, rig.radius] : [rig.dx, rig.dy, rig.dz, rig.floor];
  return `${qualityLevel()}|${[...place, rig.bulb].map(v => v.toFixed(4)).join(",")}|${layout.rect.join(",")}|${casters.map(({ e }) => e.sig).join(";")}`;
}

/** Brings the light's mask up to date. A mask redraws at most once per motionMs: returns how long (ms) one held back must wait, else 0. */
export function updateMask(source) {
  const st = ownState(source), rig = rigFor(source), q = quality();
  st.directional = rig?.kind === "directional";
  const casters = rig ? castersFor(source, rig) : [];
  const layout = casters.length ? layoutFor(casters, rig) : null;
  if (!layout) { setOff(source); return 0; }
  const key = keyOf(casters, rig, layout), now = performance.now(), redraw = st.key !== key || !alive(st.rt);
  if (redraw && alive(st.rt) && now - st.drawnAt < q.motionMs) {
    stats.paced++;
    return q.motionMs - (now - st.drawnAt);
  }
  if (redraw) {
    st.rt = sizedTarget(st.rt, layout.tw, layout.th);
    painter ??= new MuralPainter(canvas.app.renderer);
    painter.paint(st.rt, { layout, rig, items: casters.map(({ item }) => item), maxSteps: q.maxSteps, lightSamples: q.lightSamples });
    Object.assign(st, { key, drawnAt: now });
    stats.draws++;
  } else stats.kept++;
  Object.assign(st, {
    on: true, layout, murals: casters.length,
    swaying: casters.some(({ e }) => moves(e)),
    walls: new Set(casters.filter(({ e }) => !e.jamb).map(({ e }) => e.wall)),
    // A light has one glow gain: the strongest Glow of its murals.
    glow: Math.max(0, ...casters.filter(({ e }) => !e.mural.solid).map(({ e }) => e.mural.look.glow ?? 1))
  });
  shadeChanged(source);
  if (redraw) maskChanged(source);
  return 0;
}

export function setOff(source) {
  const st = ownState(source), was = st.on;
  Object.assign(st, { on: false, murals: 0 });
  shadeChanged(source);
  if (was) maskChanged(source);
}

/** Frees the light's mask. */
export function release(source) {
  const st = stateOf(source);
  if (st) Object.assign(st, { rt: dropTarget(st.rt), on: false, key: null });
}

export function dropPainter() {
  painter?.destroy();
  painter = null;
}

/**
 * The light's mask as Penumbra draws it, null for none. Format "penumbra-mural-v1": premultiplied RGB = what passes × A,
 * A = 1 − solid / 2, over `rect` in world px.
 */
export function shadowMaskFor(source) {
  const st = stateOf(source);
  if (!st?.on || !alive(st.rt)) return null;
  return { texture: st.rt, rect: Float32Array.from(st.layout.rect), format: "penumbra-mural-v1", glow: st.glow };
}

let shade = null;

export function shadeLights() {
  shade = provideShade(MODULE_ID, shadowMaskFor);
}

const shadeChanged = source => shade.changed(source);
const maskChanged = source => Hooks.callAll("wallMurals.maskChanged", source);
