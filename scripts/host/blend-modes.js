/** A function that gives the mode's id, and adds it to a renderer's blend modes the first time. The ids are Murals' own. */
function blendMode(id, factors) {
  return renderer => {
    const modes = renderer.state.blendModes;
    if (!modes[id]) {
      modes[id] = factors(renderer.gl);
      // PIXI swaps a blend mode for its premultiplied twin by this table, and these are premultiplied already.
      for (const twins of PIXI.utils.premultiplyBlendMode) twins[id] = id;
    }
    return id;
  };
}

/** dst × src, for colour and alpha. */
export const multiplyBlend = blendMode(7272, gl => [gl.DST_COLOR, gl.ZERO, gl.DST_ALPHA, gl.ZERO]);
/** dst + src, for colour and alpha. */
export const addBlend = blendMode(7273, gl => [gl.ONE, gl.ONE, gl.ONE, gl.ONE]);
/** dst × src alpha, for colour and alpha. */
export const scaleBlend = blendMode(7274, gl => [gl.ZERO, gl.SRC_ALPHA, gl.ZERO, gl.SRC_ALPHA]);
/** dst × (1 − src), for colour and alpha. */
export const hiddenBlend = blendMode(7275, gl => [gl.ZERO, gl.ONE_MINUS_SRC_COLOR, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA]);
