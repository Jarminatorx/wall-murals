// Draws what a mural hides from the viewing token as a shadow cast from its eyes, for this client only.
// While it runs it is a mural's only sight: flat-sight.js puts no flat pieces on the wall, since they would hide a second wedge.

import { errorOnce } from "../../core/report.js";
import { SIGHT } from "../../core/sight/runs.js";
import { wallDocOf } from "../../host/canvas.js";
import { alive } from "../../host/gpu.js";
import { beforeScreenRender, eachFrame } from "../../host/ticker.js";
import { isDoor } from "../../murals/doors/pieces.js";
import { sightFromImage } from "../../murals/list.js";
import { attach, detach, freeSprites, hookMask, isAttached } from "./attach.js";
import { eyeDebug, saveEyeMask } from "./debug.js";
import { coversDoor, coversDoorSight, doorReport, drawsDoorSight, forgetDoors, tellDoors } from "./doors.js";
import { draw, drawing, forgetDrawing, freeDrawing } from "./drawing.js";
import { active, drawFailed, runs, visionMask } from "./eyes.js";
import { freeFog, installFog } from "./fog.js";
import { installHiding } from "./hiding.js";
import { stats, switches, timed } from "./instruments.js";
import { freePaint } from "./paint.js";
import { plan } from "./plan.js";
import { probeDoor, sampleDoor } from "./probe.js";
import { timeEyeShadow } from "./timing.js";

export { EYE_IMAGE, hasPicture } from "./casters.js";

let onActiveChange = () => {};
let wasActive = false;
let stops = [];

/** Runs each frame; it redraws only when the plan's key changes. */
export function update() {
  try { timed("update", step); }
  catch (err) {
    drawFailed(true);
    errorOnce("eye-shadow.update", "murals hide nothing from tokens here: the eye shadow failed", err);
    tellDoors(false);
    rest();
  }
}

function step() {
  const running = active();
  if (running !== wasActive) {
    wasActive = running;
    onActiveChange();
  }
  const p = running ? timed("plan", plan) : null;
  if (!p?.items) {
    tellDoors(running);
    rest();
    return;
  }
  if (draw(p)) visionMask().renderDirty = true;
  attach();
  drawFailed(false);
  tellDoors(true);
}

function rest() {
  detach();
  forgetDrawing();
}

/** Redraws before the sight sweep and vision redraw that follow a door's step, or a moving door shows its old pieces. */
export function redrawForDoors() {
  stats.edgeRedraws++;
  update();
}

/** Whether the eye shadow is the wall's sight, so that it needs no flat pieces. */
export const covers = doc => !isDoor(doc) && active();

/**
 * For Wall Profile, which leans the eye over such a wall as over a plain one. A door is Slow Doors' to answer for. True while
 * the image loads: Wall Profile keeps the answer until the next sight sweep.
 */
export function castsEyeShadow(wall) {
  const doc = wallDocOf(wall);
  return !!doc && !isDoor(doc) && runs() && sightFromImage(doc);
}

/** Whether the overlay already tints the view through the wall. */
export const tintsView = doc => (isDoor(doc) ? coversDoor(doc) : castsEyeShadow(doc));

/** For the glass view, which frosts only what is seen, so that Frost leaves the shadow's edge sharp. `rect` is world px. */
export function seenMask() {
  if (!alive(drawing.rt) || !runs()) return null;
  return { texture: drawing.rt, rect: drawing.layout.rect, cut: SIGHT.limited };
}

/** For the glass view, which blurs the view without the overlay and lays the overlay back sharp. `rect` is world px. */
export function overlayMask() {
  if (!alive(drawing.ort) || !switches.overlay || !runs()) return null;
  return { texture: drawing.ort, rect: drawing.layout.rect, paint: drawing.prt };
}

function start() {
  if (stops.length) return;
  stops = [
    eachFrame("eyeShadow", update),
    // Once more after the frame's edge changes and Foundry's vision rebuild.
    beforeScreenRender(() => {
      stats.prerender++;
      update();
      sampleDoor();
    })
  ];
}

function tearDown() {
  for (const stop of stops) stop();
  stops = [];
  freeSprites();
  freeDrawing();
  freeFog();
  freePaint();
  forgetDoors();
  drawFailed(false);
  wasActive = false;
}

/** `activeChanged` runs as the eye shadow starts and stops being the murals' sight. */
export function feature({ activeChanged }) {
  onActiveChange = activeChanged;
  return {
    id: "eyeShadow",
    init() {
      installHiding();
      installFog();
    },
    hooks: {
      canvasReady() {
        start();
        hookMask();
      },
      canvasTearDown: tearDown
    },
    // Slow Doors and Wall Profile ask coversDoorSight, and Wall Profile castsEyeShadow, in every sight sweep.
    api: { castsEyeShadow, coversDoorSight, drawsDoorSight },
    debug: { eyeDebug, probeDoor, saveEyeMask, timeEyeShadow },
    report: () => ({ eyeShadow: { on: isAttached(), ...stats, doors: doorReport() } })
  };
}
