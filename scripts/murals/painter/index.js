import { DRAW_VERT, DRAW_FRAG, GROUP_FRAG } from "../../core/shader/mask.js";
import { MAX_SAMPLES } from "../../core/shadow/steps.js";
import { addBlend, multiplyBlend } from "../../host/blend-modes.js";
import { alive, clearsTo, dropTarget, sizedTarget } from "../../host/gpu.js";
import { layoutUniforms, muralUniforms } from "./uniforms.js";

/** The first paint's time in ms, PIXI's shader compile included. */
export const firstPaint = { ms: null };

const PASS = Object.freeze({ maxSteps: MAX_SAMPLES, lightSamples: 1, supersample: false, eye: false, paint: false });

const cornersOf = ([x, y, w, h]) => [x, y, x + w, y, x + w, y + h, x, y + h];

/** The items that draw alone, and the line groups of two or more pieces. Jambs with no piece beside them have nothing to join. */
function byLine(items) {
  const lines = new Map();
  for (const item of items) {
    const line = item.group ?? item;
    lines.set(line, [...(lines.get(line) ?? []), item]);
  }
  const pieces = [...lines.values()].filter(line => line.some(({ mural }) => !mural.jamb));
  return { alone: pieces.filter(line => line.length === 1).flat(), groups: pieces.filter(line => line.length > 1) };
}

/** Triangles that fan out from the first of `count` corners. */
const fan = count => Array.from({ length: count - 2 }, (_, i) => [0, i + 1, i + 2]).flat();

export class MuralPainter {
  constructor(renderer) {
    this.renderer = renderer;
    this.program = PIXI.Program.from(DRAW_VERT, DRAW_FRAG);
    this.groupProgram = PIXI.Program.from(DRAW_VERT, GROUP_FRAG);
    this.empty = new PIXI.Container();
    this.sum = null;
    this.jambs = null;
  }

  clear(target, colour) {
    clearsTo(target, colour);
    this.renderer.render(this.empty, { renderTexture: target, clear: true });
  }

  /** Adds up what `pieces` stop in a scratch texture: `name` is "sum" or "jambs". */
  addUp(name, pieces, pass) {
    const { tw, th } = pass.layout;
    this[name] = sizedTarget(this[name], tw, th);
    this.clear(this[name], [0, 0, 0, 0]);
    for (const item of pieces) this.drawMural(this[name], item, { ...pass, blendMode: addBlend(this.renderer), add: true });
    return this[name];
  }

  /**
   * Draws the mask `rt` over layout.rect (world px) for `rig`. items: [{ mural, texture, footprint, group?, rig? }];
   * footprint is a flat convex polygon, or null for the whole rect. The eye shadow gives each item its own rig, for the
   * floor at its wall. `eye`: the eye shadow's pass; `paint`: its colour alone.
   */
  paint(rt, { layout, rig, items, ...options }) {
    const start = performance.now(), pass = { ...PASS, ...options, layout, rig };
    this.clear(rt, [1, 1, 1, 1]);
    const { alone, groups } = byLine(items), multiply = multiplyBlend(this.renderer);
    for (const item of alone) this.drawMural(rt, item, { ...pass, blendMode: multiply });
    for (const group of groups) this.drawGroup(rt, group, { ...pass, blendMode: multiply });
    if (items.length) firstPaint.ms ??= Math.round(performance.now() - start);
  }

  /** Pieces on one wall line add up, then multiply in as one mural. */
  drawGroup(rt, group, pass) {
    const jambs = group.filter(({ mural }) => mural.jamb);
    const uSum = this.addUp("sum", group, pass), uJambs = jambs.length ? this.addUp("jambs", jambs, pass) : PIXI.Texture.EMPTY;
    const shader = new PIXI.Shader(this.groupProgram, { ...layoutUniforms(pass.layout), uSum, uJambs });
    this.drawPolygon(rt, cornersOf(pass.layout.rect), shader, pass.blendMode);
  }

  drawMural(target, item, pass) {
    if (!alive(item.texture)) return;
    const shader = new PIXI.Shader(this.program, muralUniforms(item, item.rig ?? pass.rig, pass));
    this.drawPolygon(target, item.footprint ?? cornersOf(pass.layout.rect), shader, pass.blendMode);
  }

  /** `corners`: a flat convex polygon. */
  drawPolygon(target, corners, shader, blendMode) {
    const count = corners.length / 2;
    if (count < 3) return;
    const geometry = new PIXI.Geometry().addAttribute("aPos", new Float32Array(corners), 2).addIndex(new Uint16Array(fan(count)));
    const state = PIXI.State.for2d();
    state.blendMode = blendMode;
    const mesh = new PIXI.Mesh(geometry, shader, state, PIXI.DRAW_MODES.TRIANGLES);
    this.renderer.render(mesh, { renderTexture: target, clear: false });
    mesh.destroy();
    geometry.destroy();
  }

  destroy() {
    this.sum = dropTarget(this.sum);
    this.jambs = dropTarget(this.jambs);
  }
}
