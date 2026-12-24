export const alive = texture => !!texture && !texture.destroyed && !!texture.baseTexture && !texture.baseTexture.destroyed;

/** `rt` itself, resized where its size differs. PIXI fixes a texture's resolution at creation, so another resolution gets a new texture. */
export function sizedTarget(rt, width, height, { resolution = 1, scaleMode } = {}) {
  if (alive(rt) && rt.resolution === resolution) {
    if (rt.width !== width || rt.height !== height) rt.resize(width, height);
    return rt;
  }
  dropTarget(rt);
  return PIXI.RenderTexture.create({ width, height, resolution, ...(scaleMode === undefined ? {} : { scaleMode }) });
}

/** Returns null, for the field that held it. */
export function dropTarget(rt) {
  if (alive(rt)) rt.destroy(true);
  return null;
}

/** A texture of a canvas, read smoothly and held at its edges. */
export const textureOf = picture => PIXI.Texture.from(picture, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF, wrapMode: PIXI.WRAP_MODES.CLAMP });

/** Rebinds the render target bound before `draw`, or the screen when that target was destroyed meanwhile. */
export function restoreTargetAfter(renderer, draw) {
  const system = renderer.renderTexture;
  const was = system.current, source = system.sourceFrame.clone(), destination = system.destinationFrame.clone();
  try { return draw(); }
  finally {
    if (alive(was)) system.bind(was, source, destination);
    else system.bind(null);
  }
}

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

// Foundry empties and sorts its containers, so callers place their parts again each time. Each function moves only a misplaced
// child, and returns whether it moved it.

function moveTo(box, child, index) {
  if (child.parent) child.parent.removeChild(child);
  box.addChildAt(child, index(box.children));
  return true;
}

export const keepLast = (box, child) => box.children.at(-1) !== child && moveTo(box, child, children => children.length);

export const keepBefore = (box, child, sibling) =>
  box.children[box.getChildIndex(sibling) - 1] !== child && moveTo(box, child, children => children.indexOf(sibling));

export const keepAfter = (box, child, sibling) =>
  box.children[box.getChildIndex(sibling) + 1] !== child && moveTo(box, child, children => children.indexOf(sibling) + 1);
