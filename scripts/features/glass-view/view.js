import { MAX_REGIONS, REGION_FRAG } from "../../core/shader/glass-view.js";
import { frostViewPx } from "../../core/sight/through-glass.js";
import { errorOnce } from "../../core/report.js";
import { gridSize, viewTransform } from "../../host/canvas.js";
import { dropTarget, sizedTarget } from "../../host/gpu.js";
import { eyeNow, regions } from "./panes.js";

export const stats = { frames: 0, regions: 0, blurs: 0 };

/** PIXI's 5 samples lie so far apart that bars behind frosted glass show as fine ribs. 15 at this spacing blur as far, smoothly. */
const BLUR_SPACING = 0.65;

/** The soft edge's width in screen px, close to Foundry's own vision blur. */
const softPx = () => Math.max(3, 2.5 * canvas.blur.strength);

/** Copies what the renderer has drawn so far, on the screen or in a texture, into `rt`. */
function copyDrawn(renderer, rt) {
  renderer.batch.flush();
  const gl = renderer.gl, rts = renderer.renderTexture, { CONTEXT_UID } = renderer.framebuffer;
  const target = rts.current;   // null: the screen
  const srcFb = target ? target.framebuffer : null;
  const srcGL = srcFb ? srcFb.glFramebuffers[CONTEXT_UID]?.framebuffer ?? null : null;
  const srcW = srcFb ? srcFb.width : gl.drawingBufferWidth, srcH = srcFb ? srcFb.height : gl.drawingBufferHeight;
  rts.bind(rt);   // gives it a GL framebuffer
  const dst = rt.framebuffer.glFramebuffers[CONTEXT_UID]?.framebuffer;
  if (dst) {
    const w = rt.framebuffer.width, h = rt.framebuffer.height;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, srcGL);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
    // The screen's rows run bottom up and a render texture's top down, so a copy of the screen is flipped.
    if (target) gl.blitFramebuffer(0, 0, srcW, srcH, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    else gl.blitFramebuffer(0, 0, srcW, srcH, 0, h, w, 0, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  }
  rts.bind(target ?? null);
}

class Grab extends PIXI.Container {
  constructor(view) {
    super();
    this.view = view;
  }

  render(renderer) {
    try { copyDrawn(renderer, this.view.rt); }
    catch (err) { errorOnce("glass-view.grab", "glass shows no Tint or Frost: the picture behind it could not be copied", err); }
  }
}

const regionFilter = mode => new PIXI.Filter(undefined, REGION_FRAG, {
  uView: new Float32Array(4), uQ: new Float32Array(MAX_REGIONS * 8), uTint: new Float32Array(MAX_REGIONS * 3), uCount: 0, uSoft: 1, uMode: mode,
  uSeen: PIXI.Texture.WHITE, uSeenRect: new Float32Array(4), uSeenCut: 0, uOv: PIXI.Texture.WHITE, uOvRect: new Float32Array(4), uOvBlur: 0, uPa: PIXI.Texture.EMPTY
});

/** `regions` in groups of one Frost value, at most MAX_REGIONS each. */
function groupsOf(regions) {
  const byFrost = new Map();
  for (const region of regions) {
    const key = Math.round(region.frost * 20);
    byFrost.set(key, [...(byFrost.get(key) ?? []), region]);
  }
  return [...byFrost.values()].flatMap(same => Array.from({ length: Math.ceil(same.length / MAX_REGIONS) }, (_, i) => same.slice(i * MAX_REGIONS, (i + 1) * MAX_REGIONS)));
}

/** One Frost value's sprite of the copy, shown through its filters. */
class Slot {
  constructor() {
    this.sprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
    // PIXI runs a filter stack at its lowest resolution, and Frost blurs at half. The holder cuts the edge at full
    // resolution, where the sprite's own stack would leave it jagged.
    this.holder = new PIXI.Container();
    this.region = regionFilter(0);
    this.renorm = regionFilter(1);
    this.blur = null;
    this.holder.addChild(this.sprite);
    this.holder.filters = [this.renorm];
  }

  show(rt, group, eyeShadow) {
    const t = viewTransform(), { sprite } = this, frostPx = frostViewPx(group[0].frost, gridSize());
    sprite.visible = true;
    sprite.texture = rt;
    // PIXI has already worked out this frame's transforms: without its own update the sprite lags a frame behind.
    sprite.position.set(-t.tx / t.a, -t.ty / t.d);
    sprite.scale.set(1 / t.a, 1 / t.d);
    sprite.updateTransform();
    // Both passes take the same regions. Without Frost the holder's leaves the view as the first drew it.
    const uniforms = this.uniformsFor(t, group, frostPx, eyeShadow);
    for (const { uniforms: own } of [this.region, this.renorm]) Object.assign(own, uniforms);
    this.filterWith(this.filtersFor(frostPx * Math.abs(t.a)));
  }

  uniformsFor(t, group, frostPx, eyeShadow) {
    const seen = eyeShadow.seenMask();
    // Only Frost needs the overlay: an unblurred copy keeps the panes sharp.
    const overlay = frostPx > 0 ? eyeShadow.overlayMask() : null;
    const corners = new Float32Array(MAX_REGIONS * 8), tints = new Float32Array(MAX_REGIONS * 3).fill(1);
    group.forEach(({ points, tint }, i) => {
      corners.set(points, i * 8);
      tints.set(tint.slice(0, 3), i * 3);
    });
    return {
      uView: new Float32Array([t.a, t.d, t.tx, t.ty]), uQ: corners, uTint: tints, uCount: group.length, uSoft: softPx() / Math.abs(t.a),
      uSeen: seen?.texture ?? PIXI.Texture.WHITE, uSeenRect: new Float32Array(seen?.rect ?? 4), uSeenCut: seen?.cut ?? 0,
      uOv: overlay?.texture ?? PIXI.Texture.WHITE, uPa: overlay?.paint ?? PIXI.Texture.EMPTY, uOvRect: new Float32Array(overlay?.rect ?? 4), uOvBlur: overlay ? frostPx : 0
    };
  }

  /** `px`: Frost's blur in screen px. */
  filtersFor(px) {
    if (px < 0.5) return [this.region];
    this.blur ??= new PIXI.BlurFilter(px * BLUR_SPACING, 2, 1, 15);
    this.blur.blur = px * BLUR_SPACING;
    this.blur.resolution = px > 8 ? 0.5 : 1;   // a big blur looks the same at half resolution and costs less
    return [this.region, this.blur];
  }

  /** A new array rebuilds PIXI's filter state, so the old one stays while its filters are the same. */
  filterWith(filters) {
    const now = this.sprite.filters;
    if (now?.length !== filters.length || now.some((filter, i) => filter !== filters[i])) this.sprite.filters = filters;
  }

  get blurs() { return this.sprite.visible && !!this.blur && this.sprite.filters.includes(this.blur); }

  destroy() {
    for (const filter of [this.region, this.renorm, this.blur]) filter?.destroy();
  }
}

/**
 * The grab copies what Foundry has drawn so far, then each slot shows a screen-sized sprite of the copy, all in the same
 * pass. Slots are kept and reused: a new sprite and mask for each new value draw a broken first frame.
 */
export class GlassView extends PIXI.Container {
  /** `eyeShadow`: { covers, tintsView, seenMask, overlayMask }. */
  constructor(eyeShadow) {
    super();
    this.eventMode = "none";
    this.eyeShadow = eyeShadow;
    this.slots = [];
    this.rt = null;
    this.addChild(new Grab(this));
  }

  render(renderer) {
    if (!(renderer.context.webGLVersion >= 2)) return;
    let shown = false;
    try { shown = this.update(renderer); }
    catch (err) { errorOnce("glass-view.update", "glass shows no Tint or Frost: its view failed", err); }
    if (!shown) return;
    super.render(renderer);
    stats.frames++;
  }

  /** Sets the slots for this frame's regions, and returns whether there are any. */
  update(renderer) {
    const eye = eyeNow(), { width, height } = canvas.dimensions;
    const found = eye ? regions(this.eyeShadow, eye, Math.max(width, height)) : [], groups = groupsOf(found);
    stats.regions = found.length;
    if (groups.length) this.rt = sizedTarget(this.rt, renderer.screen.width, renderer.screen.height, { resolution: renderer.resolution });
    while (this.slots.length < groups.length) this.addSlot();
    this.slots.forEach((slot, i) => {
      if (groups[i]) slot.show(this.rt, groups[i], this.eyeShadow);
      else slot.sprite.visible = false;
    });
    stats.blurs = this.slots.filter(slot => slot.blurs).length;
    return groups.length > 0;
  }

  addSlot() {
    const slot = new Slot();
    this.addChild(slot.holder);
    this.slots.push(slot);
  }

  destroy(options) {
    this.rt = dropTarget(this.rt);
    for (const slot of this.slots) slot.destroy();
    this.slots = [];
    super.destroy({ children: true, ...options });
  }
}
