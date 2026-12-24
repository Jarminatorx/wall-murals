const NAME = "__e2e_wall_murals";

export async function openScene(page, data = {}) {
  // Foundry refuses a scene switch while the first canvas loads, and that load may not have begun yet.
  await page.waitForFunction(() => !canvas.loading && (canvas.ready || !game.scenes.viewed));
  await page.evaluate(async ({ name, data }) => {
    await (await Scene.create({ name, width: 1400, height: 1000, padding: 0, grid: { size: 100, distance: 5, units: "ft" }, ...data })).view();
  }, { name: NAME, data });
  await page.waitForFunction(name => canvas.ready && canvas.scene?.name === name, NAME);
}

export async function deleteScenes(page) {
  await page.evaluate(async name => {
    await Scene.deleteDocuments(game.scenes.filter(s => s.name === name).map(s => s.id));
  }, NAME);
}

/** A picture solid on its left half and clear on its right, so one mural both hides and shows. */
export const halfPicture = page => page.evaluate(() => {
  const picture = document.createElement("canvas");
  picture.width = picture.height = 64;
  picture.getContext("2d").fillRect(0, 0, 32, 64);
  return picture.toDataURL("image/png");
});

/** A picture solid over the lowest `share` of its height and clear above. One column stays clear: Murals leaves a wholly solid picture to the wall. */
export const solidPicture = (page, share = 1) => page.evaluate(share => {
  const picture = document.createElement("canvas");
  picture.width = picture.height = 64;
  picture.getContext("2d").fillRect(1, 64 * (1 - share), 63, 64 * share);
  return picture.toDataURL("image/png");
}, share);

/** One flat colour, "#rrggbb" or "#rrggbbaa". */
export const plainPicture = (page, colour) => page.evaluate(colour => {
  const picture = document.createElement("canvas");
  picture.width = picture.height = 64;
  const context = picture.getContext("2d");
  context.fillStyle = colour;
  context.fillRect(0, 0, 64, 64);
  return picture.toDataURL("image/png");
}, colour);

/** The share of a light's red, 0 to 1, that its mural mask lets reach each floor point, 1 beyond the mask; null while it has no mask. */
export const lightAt = (page, moduleId, points) => page.evaluate(({ id, points }) => {
  const mask = game.modules.get(id).api.shadowMaskFor(canvas.lighting.placeables[0].lightSource);
  if (!mask) return null;
  const { width, height } = mask.texture, [x0, y0, w, h] = mask.rect;
  const pixels = canvas.app.renderer.extract.pixels(mask.texture);
  return points.map(({ x, y }) => {
    const column = Math.floor((x - x0) / w * width), row = Math.floor((y - y0) / h * height);
    const inside = column >= 0 && column < width && row >= 0 && row < height;
    return inside ? pixels[4 * (row * width + column)] / 255 : 1;
  });
}, { id: moduleId, points });

export const visibleTokens = page => page.evaluate(() => canvas.tokens.placeables.filter(t => t.visible).map(t => t.name).sort());

export const controlToken = (page, name) => page.evaluate(name => { canvas.tokens.placeables.find(t => t.name === name).control(); }, name);

/** The red the canvas shows at scene points, 0 to 1. */
export const redAt = (page, points) => page.evaluate(points => {
  const { renderer, stage } = canvas.app, { gl } = renderer;
  renderer.render(stage);
  renderer.framebuffer.bind(null);
  return points.map(point => {
    const { x, y } = stage.worldTransform.apply(point), pixel = new Uint8Array(4);
    gl.readPixels(Math.round(x * renderer.resolution), gl.drawingBufferHeight - 1 - Math.round(y * renderer.resolution), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return pixel[0] / 255;
  });
}, points);

/** Clear, but for a solid strip up its middle, `share` of its width. */
export const stripPicture = (page, share) => page.evaluate(share => {
  const picture = document.createElement("canvas");
  picture.width = picture.height = 64;
  picture.getContext("2d").fillRect(32 * (1 - share), 0, 64 * share, 64);
  return picture.toDataURL("image/png");
}, share);

export const setSetting = (page, module, key, value) => page.evaluate(([module, key, value]) => game.settings.set(module, key, value), [module, key, value]);
