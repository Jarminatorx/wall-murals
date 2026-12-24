/**
 * Each light with a mural in reach gets a small mask of what its murals let by, which Penumbra draws into it.
 * The wall's own Light restriction still applies: it must be None for the image's shadow to show.
 */

import { errorOnce } from "../../core/report.js";
import { segDist } from "../../core/segment.js";
import { lightSources, viewRect } from "../../host/canvas.js";
import { restoreTargetAfter } from "../../host/gpu.js";
import { readLight } from "../../host/penumbra.js";
import { eachFrame } from "../../host/ticker.js";
import { wrapPath } from "../../host/wrap.js";
import { warmUp } from "../../murals/painter.js";
import { dropPainter, release, setOff, stateOf, stats, updateMask } from "./mask.js";
import { rigFor } from "./rig.js";

export { shadowMaskFor, stateOf, stats } from "./mask.js";

/** Mask drawing per frame (ms); the lights left over draw next frame, from their latest state. */
const DRAW_BUDGET_MS = 4;

const pending = new Set();
const waiting = new Map();   // light source → the timer of a mask held back
let stopDrawing = null;
let viewedLevel = null;

function queue(source) {
  pending.add(source);
  stopDrawing ??= eachFrame("masks", flush);
}

/** Without a canvas nothing is queued; canvasReady queues every light. */
export function queueAll() {
  if (!canvas.ready) return;
  for (const source of lightSources()) queue(source);
}

/** A timer already set stays: its draw reads the latest state. */
function queueAfter(source, ms) {
  if (waiting.has(source)) return;
  waiting.set(source, setTimeout(() => {
    waiting.delete(source);
    if (!source.destroyed) queue(source);
  }, Math.max(1, ms) + 1));
}

/** Runs on the ticker, because render textures must be drawn outside Foundry's own render. */
export function flush() {
  if (!pending.size) return;
  restoreTargetAfter(canvas.app.renderer, () => {
    const start = performance.now();
    let drawn = 0;
    for (const source of [...pending]) {
      if (drawn++ && performance.now() - start > DRAW_BUDGET_MS) break;
      pending.delete(source);
      if (!source.destroyed) draw(source);
    }
    stats.deferred += pending.size;
  });
}

function draw(source) {
  try {
    const wait = updateMask(source);
    if (wait) queueAfter(source, wait);
  } catch (err) {
    errorOnce(`mask.${source.sourceId}`, `the light ${source.sourceId} has no mural shadows: its mask failed`, err);
    setOff(source);
  }
}

/** A swung leaf stands up to a door's length off the wall line, so the light's radius grows by that much. */
export function nearDoor(source, doc) {
  if (stateOf(source)?.walls?.has(doc.id)) return true;
  const light = source.data ? readLight(source) : null;
  if (!light || light.direction) return !!light;
  const [ax, ay, bx, by] = doc.c;
  return segDist(light.x, light.y, ax, ay, bx, by) <= light.radius + Math.hypot(bx - ax, by - ay);
}

export function queueNear(doors) {
  for (const source of lightSources()) if (doors.some(doc => nearDoor(source, doc))) queue(source);
}

const overlaps = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

/** A light whose mural shadows are off screen keeps its last mask until the view reaches it. */
export function queueMoving() {
  const view = viewRect(0.1);
  for (const source of lightSources()) {
    const st = stateOf(source);
    if (!st?.swaying) continue;
    if (overlaps(st.layout.rect, view)) queue(source);
    else stats.culled++;
  }
}

/** How many lights cast the wall's mural now. */
export function castersOf(id) {
  return [...lightSources()].filter(source => stateOf(source)?.on && stateOf(source).walls.has(id)).length;
}

/** For diagnose. */
export function lightReport(source) {
  const st = stateOf(source);
  return { id: source.sourceId, rig: rigFor(source), on: !!st?.on, murals: st?.murals ?? 0, mask: st?.rt ? `${st.rt.width}x${st.rt.height}` : "none", texel: st?.layout?.texel ?? null };
}

function drop(source) {
  release(source);
  clearTimeout(waiting.get(source));
  waiting.delete(source);
  pending.delete(source);
}

function tearDown() {
  for (const source of lightSources()) drop(source);
  pending.clear();
  stopDrawing?.();
  stopDrawing = null;
  dropPainter();
}

export function installLightMasks() {
  const light = "foundry.canvas.sources.PointLightSource.prototype";
  wrapPath(`${light}.initialize`, function (wrapped, ...args) {
    const out = wrapped(...args);
    queue(this);
    return out;
  }, "a light's mural shadows stay as they were when the light changes");
  wrapPath(`${light}.destroy`, function (wrapped, ...args) {
    drop(this);
    return wrapped(...args);
  }, "the masks of deleted lights stay in memory");
  Hooks.on("canvasReady", () => {
    queueAll();
    warmUp(canvas.app.renderer);
  });
  Hooks.on("canvasTearDown", tearDown);
  // A directional light's mask follows the view.
  Hooks.on("canvasPan", () => {
    for (const source of lightSources()) if (stateOf(source)?.directional) queue(source);
  });
  Hooks.on("lightingRefresh", () => {
    // A light with no level of its own sees the viewed level's murals.
    if (canvas.level.id === viewedLevel) return;
    viewedLevel = canvas.level.id;
    queueAll();
  });
}
