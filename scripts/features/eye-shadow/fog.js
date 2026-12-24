import { MODULE_ID } from "../../core/ids.js";
import { errorOnce } from "../../core/report.js";
import { FOG_FRAG, QUAD_VERT } from "../../core/shader/eye-shadow.js";
import { scaleBlend } from "../../host/blend-modes.js";
import { sceneRect } from "../../host/canvas.js";
import { alive, dropTarget, sizedTarget, unitQuad } from "../../host/gpu.js";
import { frostHides } from "../../host/settings.js";
import { wrapPath } from "../../host/wrap.js";
import { loadingDoors } from "./casters.js";
import { active } from "./eyes.js";
import { stats, switches } from "./instruments.js";
import { paintEyes } from "./paint.js";
import { plan } from "./plan.js";

// Foundry commits fog from its own vision container, where a mural wall has no flat pieces. For each commit the eye mask joins
// that container as its last child, and a filter isolates the container so the mask scales only the vision being committed.
export const fog = { rt: null, layout: null, key: null };
const parts = { node: null, isolate: null, hold: null };
let drawn = false, waiting = false;

/** For the fog only: where Frost × density is above the threshold, the shader counts the texel as solid (uFogCut). */
function fogLook(mural, threshold) {
  if (threshold >= 1 || !(mural.frostSeen > threshold)) return mural;
  return { ...mural, look: { ...mural.look, fogFrost: mural.frostSeen, fogThr: threshold } };
}

/** Draws the mask for the eyes as they are now, over the whole vision, and returns its plan. */
function fogMask() {
  const { x, y, width, height } = canvas.visibility.vision.getLocalBounds();
  const p = plan({ bound: width > 0 && height > 0 ? [x, y, width, height] : sceneRect() });
  if (!p) return null;
  const threshold = frostHides(), key = `${p.key}|fz${threshold}`;
  if (key === fog.key && alive(fog.rt)) return p;
  const eyes = p.eyes.map(({ er, items }) => ({ er, items: items.map(item => ({ ...item, mural: fogLook(item.mural, threshold) })) }));
  fog.rt = sizedTarget(fog.rt, p.layout.tw, p.layout.th);
  // Sharp: Foundry softens what it records.
  paintEyes({ eyes, layout: p.layout }, { rt: fog.rt }, { supersample: true, sharp: true });
  Object.assign(fog, { key, layout: p.layout });
  stats.fogDraws++;
  return p;
}

function makeNode() {
  const node = unitQuad(QUAD_VERT, FOG_FRAG, { uMask: fog.rt });
  node.name = `${MODULE_ID}.eyeShadowFog`;
  node.blendMode = scaleBlend(canvas.app.renderer);
  const render = node._render.bind(node);
  node._render = renderer => {
    drawn = true;
    render(renderer);
  };
  return node;
}

function fogNode() {
  if (!parts.node || parts.node.destroyed) parts.node = makeNode();
  const [x, y, w, h] = fog.layout.rect;
  parts.node.shader.uniforms.uMask = fog.rt;
  parts.node.position.set(x, y);
  parts.node.scale.set(w, h);
  return parts.node;
}

/** Fades the vision out so that this commit records nothing, and asks for another once the pictures have loaded or failed. */
function holdCommit(vision, loads) {
  parts.hold ??= new PIXI.AlphaFilter(0);
  vision.filters = [...(vision.filters ?? []), parts.hold];
  stats.fogHeld++;
  if (waiting) return;
  waiting = true;
  Promise.all(loads).then(() => {
    waiting = false;
    if (canvas.ready) canvas.perception.update({ refreshVision: true });
  });
}

/** Fits the vision out for one commit. */
function joinCommit(vision) {
  if (!switches.fog || !active()) return;
  const loads = loadingDoors();
  if (loads.length) {
    holdCommit(vision, loads);
    return;
  }
  if (!fogMask()) return;
  const node = fogNode();
  parts.isolate ??= new PIXI.AlphaFilter(1);
  vision.filters = [...(vision.filters ?? []), parts.isolate];
  vision.addChild(node);
  stats.fogCommits++;
}

/** Calls Foundry's commit exactly once on every path: libWrapper unregisters a wrapper that skips it. */
function commitWithEye(wrapped, ...args) {
  const { vision } = canvas.visibility, { filters } = vision;
  const restore = () => {
    if (parts.node?.parent === vision) vision.removeChild(parts.node);
    vision.filters = filters;
  };
  drawn = false;
  try { joinCommit(vision); }
  catch (err) {
    errorOnce("eye-shadow.fog", "fog of war records floor a mural hides", err);
    restore();
  }
  try { return wrapped(...args); }
  finally {
    restore();
    if (drawn) stats.fogApplied++;
  }
}

export function installFog() {
  wrapPath("CONFIG.Canvas.fogManager.prototype.commit", commitWithEye, "fog of war records floor a mural hides");
}

export function freeFog() {
  parts.node?.destroy();
  Object.assign(parts, { node: null, isolate: null, hold: null });
  waiting = false;
  Object.assign(fog, { rt: dropTarget(fog.rt), layout: null, key: null });
}
