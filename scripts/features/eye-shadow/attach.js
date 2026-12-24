import { MODULE_ID } from "../../core/ids.js";
import { errorOnce } from "../../core/report.js";
import { PINK_FRAG } from "../../core/shader/eye-shadow.js";
import { multiplyBlend } from "../../host/blend-modes.js";
import { keepAfter, keepLast, restoreTargetAfter } from "../../host/gpu.js";
import { drawing } from "./drawing.js";
import { visionMask } from "./eyes.js";
import { stats, switches } from "./instruments.js";
import { freeOldBuild, oldFilters, usesOldBuild } from "./old-build.js";

/** The parts on the canvas: `mask` in Foundry's vision mask, the others over the picture. */
export const sprites = { mask: null, overlay: null, paint: null, pink: null };
let attached = false;

export const isAttached = () => attached;

const isUp = sprite => !!sprite && !sprite.destroyed;

/** The sprite `part`, showing `texture` where the mask was drawn. */
function place(part, texture) {
  if (!isUp(sprites[part])) {
    sprites[part] = new PIXI.Sprite(texture);
    sprites[part].name = `${MODULE_ID}.eyeShadow.${part}`;
    sprites[part].eventMode = "none";
  }
  const sprite = sprites[part], [x, y, w, h] = drawing.layout.rect;
  if (sprite.texture !== texture) sprite.texture = texture;
  sprite.position.set(x, y);
  sprite.width = w;
  sprite.height = h;
  return sprite;
}

function hide(part) {
  if (isUp(sprites[part])) sprites[part].visible = false;
}

export function attach() {
  const { renderer } = canvas.app, mask = visionMask();
  hookMask();
  const sprite = place("mask", drawing.rt), filters = drawing.softDone ? null : oldFilters(renderer);
  sprite.filters = filters;
  sprite.blendMode = filters ? PIXI.BLEND_MODES.NORMAL : multiplyBlend(renderer);
  sprite.visible = switches.mask;
  if (keepLast(mask, sprite)) {
    stats.attached++;
    mask.renderDirty = true;
  }
  attachOverlay(renderer);
  attachPaint();
  attachPink();
  attached = true;
}

// The overlay multiplies the finished picture. Foundry's lighting and fog also read its vision mask, so a grey there would
// darken more than its share; the mask gets only seen or hidden.
function attachOverlay(renderer) {
  const overlay = place("overlay", drawing.ort), { environment } = canvas;
  overlay.blendMode = multiplyBlend(renderer);
  overlay.visible = switches.overlay;
  // Last in the environment group: under Foundry's fog and interface, so walls, doors and drawings stay untinted and Foundry's
  // sight hides whatever the overlay holds behind plain walls. The paint sprite may follow it.
  overlay.zIndex = 1e9;
  const { children } = environment, inPlace = isUp(sprites.paint) && children.at(-1) === sprites.paint && children.at(-2) === overlay;
  if (!inPlace && keepLast(environment, overlay)) stats.overlayAttached++;
}

/** Added right after the overlay: view × overlay + paint. */
function attachPaint() {
  if (!drawing.hasPaint || !switches.overlay) { hide("paint"); return; }
  const { overlay } = sprites, paint = place("paint", drawing.prt);
  paint.blendMode = PIXI.BLEND_MODES.ADD;
  paint.visible = true;
  paint.zIndex = overlay.zIndex;
  if (keepAfter(overlay.parent, paint, overlay)) stats.paintAttached++;
}

/** api.eyeDebug({ pink: true }) lays what our mask hides in pink over everything; dark without pink is Foundry's. */
function attachPink() {
  if (!switches.pink) { hide("pink"); return; }
  const pink = place("pink", drawing.rt);
  pink.filters ??= [new PIXI.Filter(undefined, PINK_FRAG)];
  pink.visible = true;
  if (pink.parent !== canvas.interface) canvas.interface.addChildAt(pink, 0);
}

const ownRenders = new WeakMap();   // Foundry's vision mask → its render, which ours stands in for

/** Foundry can rebuild the mask's children at any render, so the hook puts our sprite back as the last child. */
export function hookMask() {
  const mask = visionMask();
  if (!mask || ownRenders.has(mask)) return;
  const { render } = mask;
  ownRenders.set(mask, render);
  mask.render = function (renderer, ...rest) {
    let after = null;
    try { after = joinRender(this); }
    catch (err) { errorOnce("eye-shadow.mask", "Foundry's vision mask may lack what murals hide", err); }
    // Off for the filtered pass alone, which keeps the sprite's transform current.
    if (after) after.renderable = false;
    let out;
    try { out = render.call(this, renderer, ...rest); }
    finally { if (after) after.renderable = true; }
    if (after) {
      try { drawAfter(renderer, this.renderTexture, after); }
      catch (err) { errorOnce("eye-shadow.mask-draw", "Foundry's vision mask lacks what murals hide", err); }
    }
    return out;
  };
}

/**
 * Puts the sprite in place for the mask's render, and returns it where it must be drawn after instead: Foundry's
 * AlphaBlurFilter covers the whole vision mask and would blur our sharp edges.
 */
function joinRender(mask) {
  stats.maskRenders++;
  const sprite = sprites.mask;
  if (!attached || !isUp(sprite)) return null;
  if (keepLast(mask, sprite)) stats.reattached++;
  sprite.visible = switches.mask;
  stats.maskWithSprite++;
  const redraws = mask.renderable && (mask.autoRender || mask.renderDirty) && mask.renderTexture;
  return !usesOldBuild() && sprite.visible && redraws ? sprite : null;
}

/** Bound by hand: renderer.render inside the mask's own render leaves the frame drawing to the wrong target. */
function drawAfter(renderer, target, sprite) {
  renderer.batch.flush();
  restoreTargetAfter(renderer, () => {
    renderer.renderTexture.bind(target);
    sprite.render(renderer);
    renderer.batch.flush();
  });
  stats.drawnAfter++;
}

export function detach() {
  for (const part of ["overlay", "paint", "pink"]) hide(part);
  if (isUp(sprites.mask) && sprites.mask.visible) {
    sprites.mask.visible = false;
    if (sprites.mask.parent) sprites.mask.parent.renderDirty = true;
  }
  attached = false;
}

export function freeSprites() {
  detach();
  for (const part of Object.keys(sprites)) {
    sprites[part]?.parent?.removeChild(sprites[part]);
    sprites[part]?.destroy();
    sprites[part] = null;
  }
  freeOldBuild();
  const mask = visionMask();
  if (!ownRenders.has(mask)) return;
  mask.render = ownRenders.get(mask);
  ownRenders.delete(mask);
}
