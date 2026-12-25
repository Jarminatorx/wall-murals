export { alive, dropTarget, keepAfter, keepBefore, keepLast, restoreTargetAfter, sizedTarget } from "../../node_modules/panel-kit/foundry/render.js";

/** A texture of a canvas, read smoothly and held at its edges. */
export const textureOf = picture => PIXI.Texture.from(picture, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF, wrapMode: PIXI.WRAP_MODES.CLAMP });

/** The unit square drawn by `vertex` and `fragment`, with its corners in aVertexPosition and aUvs. Scale it to the size wanted. */
export function unitQuad(vertex, fragment, uniforms) {
  const corners = [0, 0, 1, 0, 1, 1, 0, 1];
  const geometry = new PIXI.Geometry().addAttribute("aVertexPosition", corners, 2).addAttribute("aUvs", corners, 2).addIndex([0, 1, 2, 0, 2, 3]);
  return new PIXI.Mesh(geometry, PIXI.Shader.from(vertex, fragment, uniforms), PIXI.State.for2d());
}

/** What `rt` clears to: [r, g, b, a], 0 to 1. */
export function clearsTo(rt, colour) {
  rt.baseTexture.clear.setValue(colour);
}
