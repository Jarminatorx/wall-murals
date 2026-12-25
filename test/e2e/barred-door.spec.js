import { test, expect } from "foundry-test";
import { openScene, deleteScenes, plainPicture, lightAt, visibleTokens, controlToken } from "../support/scene.js";

const LAMP = { x: 700, y: 600 }, VIEWER = { x: 700, y: 800 };
const DOOR_LINE = 500;
const BASE = { baseColor: "#ff0000", baseTransparency: 0.5 };

const middle = ({ segment: [ax, , bx] }) => (ax + bx) / 2;

/** Where the line from `from` through `x` on the shut door's line meets the height `y` beyond it. */
const beyond = (from, x, y) => ({ x: from.x + (x - from.x) * (from.y - y) / (from.y - DOOR_LINE), y });

const barsOf = page => page.evaluate(() => game.modules.get("slow-doors").api.doorPieces(canvas.walls.placeables[0].document).bars);

const doorState = page => page.evaluate(() => game.modules.get("slow-doors").api.doorPieces(canvas.walls.placeables[0].document).state);

async function openBarredDoor(page, moduleId, mural, { strength = 1, duration = 200 } = {}) {
  await openScene(page, {
    tokenVision: true,
    environment: { globalLight: { enabled: true } },
    walls: [{
      c: [400, DOOR_LINE, 1000, DOOR_LINE], door: 1, light: 0, animation: { type: "slide", duration, strength },
      flags: { [moduleId]: { mural: { enabled: true, ...mural } }, "slow-doors": { enabled: true, bars: 3, barRatio: 0.5, barRandomness: 0 } }
    }],
    tokens: [{ name: "viewer", x: VIEWER.x - 50, y: VIEWER.y - 50, sight: { enabled: true, range: 1000 } }],
    lights: [{ ...LAMP, elevation: 10, config: { dim: 60, bright: 30 } }]
  });
  await expect.poll(async () => (await barsOf(page)).length).toBe(3);
  const bars = (await barsOf(page)).map(middle).sort((a, b) => a - b), gap = (bars[0] + bars[1]) / 2;
  const at = (name, x) => { const p = beyond(VIEWER, x, 440); return { name, x: Math.round(p.x) - 50, y: p.y - 50 }; };
  await page.evaluate(tokens => canvas.scene.createEmbeddedDocuments("Token", tokens), [at("behind bar", bars[0]), at("behind gap", gap)]);
  await controlToken(page, "viewer");
  return { behindBar: beyond(LAMP, bars[0], 485), behindGap: beyond(LAMP, gap, 485) };
}

const roundedLight = async (page, moduleId, points) => (await lightAt(page, moduleId, points))?.map(share => Math.round(share * 10) / 10);
const isRed = (page, moduleId, point) => page.evaluate(({ id, point: { x, y } }) => {
  const { texture, rect: [x0, y0, w, h] } = game.modules.get(id).api.shadowMaskFor(canvas.lighting.placeables[0].lightSource);
  const pixels = canvas.app.renderer.extract.pixels(texture), at = 4 * (Math.floor((y - y0) / h * texture.height) * texture.width + Math.floor((x - x0) / w * texture.width));
  return pixels[at + 1] < pixels[at];
}, { id: moduleId, point });

test.afterEach(({ gmPage }) => deleteScenes(gmPage));

for (const sight of ["image", "wall"]) {
  test(`a base alone fills the gaps between a door's bars, sight from the ${sight}`, async ({ gmPage, moduleId }) => {
    const { behindBar, behindGap } = await openBarredDoor(gmPage, moduleId, { ...BASE, sight });
    await expect.poll(() => roundedLight(gmPage, moduleId, [behindBar, behindGap])).toEqual([0, 0.5]);
    expect(await isRed(gmPage, moduleId, behindGap)).toBe(true);
    await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind gap", "viewer"]);
  });
}

test("a solid base closes the gaps", async ({ gmPage, moduleId }) => {
  const { behindBar, behindGap } = await openBarredDoor(gmPage, moduleId, { ...BASE, baseTransparency: 0 });
  await expect.poll(() => roundedLight(gmPage, moduleId, [behindBar, behindGap])).toEqual([0, 0]);
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["viewer"]);
});

test("a clear picture shows between the bars, and the bars stay solid", async ({ gmPage, moduleId }) => {
  const image = await plainPicture(gmPage, "#00000000");
  const { behindBar, behindGap } = await openBarredDoor(gmPage, moduleId, { image });
  await expect.poll(() => roundedLight(gmPage, moduleId, [behindBar, behindGap])).toEqual([0, 1]);
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind gap", "viewer"]);
});

test("the bars' shadow follows the door as it slides, and leaves the open part clear", async ({ gmPage, moduleId }) => {
  await openBarredDoor(gmPage, moduleId, BASE, { strength: 0.5, duration: 1500 });
  const frames = await gmPage.evaluate(async id => {
    const { current, refresh } = await import(`/modules/${id}/scripts/murals/list.js`);
    const { doorPieces, isDoorMoving } = game.modules.get("slow-doors").api, wall = canvas.walls.placeables[0].document, seen = [];
    await wall.update({ ds: 1 });
    while (doorPieces(wall).state !== "moving") await new Promise(requestAnimationFrame);
    while (isDoorMoving(wall.id)) {
      refresh();
      const ends = ([ax, ay, bx, by]) => [ax, ay, bx, by].map(Math.round);
      seen.push({
        laid: doorPieces(wall).bars.map(bar => ends(bar.segment)),
        drawn: current().filter(entry => entry.id.includes("#bar")).map(({ mural }) => ends([mural.ax, mural.ay, mural.bx, mural.by]))
      });
      await new Promise(requestAnimationFrame);
    }
    return seen;
  }, moduleId);
  expect(frames.length).toBeGreaterThan(3);
  for (const { laid, drawn } of frames) expect(drawn).toEqual(laid);

  await expect.poll(() => doorState(gmPage)).toBe("open");
  const bars = await barsOf(gmPage), leaf = await gmPage.evaluate(() => game.modules.get("slow-doors").api.doorPieces(canvas.walls.placeables[0].document).pieces[0].segment);
  const open = leaf[0] > 400 ? 450 : 950;
  await expect.poll(() => roundedLight(gmPage, moduleId, [beyond(LAMP, middle(bars[0]), 485), beyond(LAMP, open, 485)])).toEqual([0, 1]);
});

test("a base alone covers a plain wall, whatever Fit and Scale say", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, {
    walls: [{ c: [400, DOOR_LINE, 1000, DOOR_LINE], light: 0, flags: { [moduleId]: { mural: { ...BASE, fit: "height", scaleX: 0.5 } }, "wall-profile": { bottom: 0, top: 20 } } }],
    lights: [{ ...LAMP, elevation: 10, config: { dim: 60, bright: 30 } }]
  });
  await expect.poll(() => roundedLight(gmPage, moduleId, [beyond(LAMP, 450, 485), beyond(LAMP, 700, 485)])).toEqual([0.5, 0.5]);
  expect(await gmPage.evaluate(() => canvas.walls.placeables[0].document.flags["wall-profile"].top)).toBe(20);
});
