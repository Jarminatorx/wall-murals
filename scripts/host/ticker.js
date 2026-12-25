// Foundry renders at LOW, and Slow Doors moves its doors at NORMAL. The masks draw before the eye shadow and Penumbra, which both draw at LOW + 1.
const SLOTS = {
  // Ahead of Foundry's own sight and light sweeps, which read the murals.
  list: () => PIXI.UPDATE_PRIORITY.HIGH,
  motion: () => PIXI.UPDATE_PRIORITY.NORMAL,
  doors: () => PIXI.UPDATE_PRIORITY.LOW + 3,
  masks: () => PIXI.UPDATE_PRIORITY.LOW + 2,
  eyeShadow: () => PIXI.UPDATE_PRIORITY.LOW + 1
};

/** Runs `draw` each frame. Returns the function that stops it. */
export function eachFrame(slot, draw) {
  const { ticker } = canvas.app;
  ticker.add(draw, null, SLOTS[slot]());
  return () => { ticker.remove(draw, null); };
}

/** Runs `draw` before each render to the screen, which comes after Foundry's own ticker work. Returns the function that stops it. */
export function beforeScreenRender(draw) {
  const { renderer } = canvas.app;
  let busy = false;   // `draw` renders to textures, which raises the event again
  const listener = () => {
    if (busy || !renderer.objectRenderer.renderingToScreen) return;
    busy = true;
    try { draw(); } finally { busy = false; }
  };
  renderer.on("prerender", listener);
  return () => { renderer.off("prerender", listener); };
}
