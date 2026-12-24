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

/** The share of a light's red, 0 to 1, that its mural mask lets reach each floor point; null while it has no mask. */
export const lightAt = (page, moduleId, points) => page.evaluate(({ id, points }) => {
  const mask = game.modules.get(id).api.shadowMaskFor(canvas.lighting.placeables[0].lightSource);
  if (!mask) return null;
  const { width, height } = mask.texture, [x0, y0, w, h] = mask.rect;
  const pixels = canvas.app.renderer.extract.pixels(mask.texture);
  return points.map(({ x, y }) => pixels[4 * (Math.floor((y - y0) / h * height) * width + Math.floor((x - x0) / w * width))] / 255);
}, { id: moduleId, points });

export const visibleTokens = page => page.evaluate(() => canvas.tokens.placeables.filter(t => t.visible).map(t => t.name).sort());

export const controlToken = (page, name) => page.evaluate(name => { canvas.tokens.placeables.find(t => t.name === name).control(); }, name);
