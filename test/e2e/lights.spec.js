import { test, expect } from "foundry-test";
import { openScene, deleteScenes, diagnose, halfPicture, lightAt, redAt, setMural, solidPicture } from "../support/scene.js";

const DARK = { tokenVision: false, environment: { darknessLevel: 1 } };
const BEHIND_SOLID = { x: 600, y: 450 }, BEHIND_CLEAR = { x: 800, y: 450 }, BEHIND_WALL = { x: 700, y: 800 };

const muralWall = async (page, moduleId) => ({ c: [500, 500, 900, 500], light: 0, flags: { [moduleId]: { mural: { image: await halfPicture(page) } } } });
const readLamp = page => page.evaluate(() => game.modules.get("penumbra").api.readLight(canvas.lighting.placeables[0].lightSource));

test.afterEach(({ gmPage }) => deleteScenes(gmPage));

test("Penumbra draws a mural's shadow and a plain wall's in the same light", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, {
    ...DARK,
    walls: [await muralWall(gmPage, moduleId), { c: [500, 720, 900, 720] }],
    lights: [{ x: 700, y: 600, elevation: 10, config: { dim: 40, bright: 40, luminosity: 0.5 } }]
  });
  await expect.poll(async () => (await redAt(gmPage, [BEHIND_CLEAR]))[0]).toBeGreaterThan(0.2);
  const lit = (await redAt(gmPage, [BEHIND_CLEAR]))[0];
  await expect.poll(async () => (await redAt(gmPage, [BEHIND_SOLID]))[0]).toBeLessThan(lit / 2);
  expect((await redAt(gmPage, [BEHIND_WALL]))[0]).toBeLessThan(lit / 2);
  expect(await gmPage.evaluate(() => game.modules.get("penumbra").api.status().failures)).toEqual([]);
});

test("a mural casts in parallel for a directional light", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { ...DARK, walls: [await muralWall(gmPage, moduleId)], lights: [{ x: 700, y: 900, config: { dim: 40, bright: 20 } }] });
  await gmPage.evaluate(() => game.modules.get("penumbra").api.directional.makeDirectional(canvas.scene.lights.contents[0], { altitude: 40 }));
  await expect.poll(async () => (await readLamp(gmPage))?.type).toBe("directional");
  const rig = () => gmPage.evaluate(id => game.modules.get(id).api.debug.diagnose(canvas.lighting.placeables[0].lightSource).light?.rig.kind, moduleId);
  await expect.poll(rig).toBe("directional");
  await expect.poll(async () => {
    const { toLight } = (await readLamp(gmPage)).direction, turn = toLight * Math.PI / 180;
    const behind = x => ({ x: x - 40 * Math.cos(turn), y: 500 - 40 * Math.sin(turn) });
    const shares = await lightAt(gmPage, moduleId, [behind(600), behind(800)]);
    return shares?.map(share => Math.round(share));
  }).toEqual([0, 1]);
});

test("a mural stands on the floor its spotlight shines on", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { ...DARK, walls: [await muralWall(gmPage, moduleId)], lights: [{ x: 700, y: 700, elevation: 20, config: { dim: 40, bright: 20 } }] });
  await gmPage.evaluate(() => game.modules.get("penumbra").api.spot.makeSpotlight(canvas.scene.lights.contents[0]));
  await expect.poll(async () => (await readLamp(gmPage))?.type).toBe("spot");
  const { z, floor } = await readLamp(gmPage);
  const rig = () => gmPage.evaluate(id => {
    const { z, floor } = game.modules.get(id).api.debug.diagnose(canvas.lighting.placeables[0].lightSource).light.rig;
    return [z / canvas.dimensions.distancePixels, floor / canvas.dimensions.distancePixels];
  }, moduleId);
  await expect.poll(rig).toEqual([z, floor]);
});

test("only a light whose walls stop it, with a mural in reach, gets a mask", async ({ gmPage, moduleId }) => {
  const c = [500, 500, 900, 500];
  await openScene(gmPage, {
    ...DARK, walls: [await muralWall(gmPage, moduleId)],
    lights: [{ x: 700, y: 600, config: { dim: 20 } }, { x: 1350, y: 950, config: { dim: 5 } }, { x: 700, y: 650, walls: false, config: { dim: 20 } }]
  });
  const masked = () => gmPage.evaluate(id => canvas.lighting.placeables.map(light => !!game.modules.get(id).api.shadowMaskFor(light.lightSource)), moduleId);
  const moveWall = c => gmPage.evaluate(c => canvas.walls.placeables[0].document.update({ c }), c);
  await expect.poll(masked).toEqual([true, false, false]);
  await moveWall([50, 50, 150, 50]);
  await expect.poll(masked).toEqual([false, false, false]);
  await moveWall(c);
  await expect.poll(masked).toEqual([true, false, false]);
});

test("Penumbra's bulb softens the edge of a mural's shadow", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, {
    ...DARK,
    walls: [{ c: [400, 500, 1000, 500], light: 0, flags: { [moduleId]: { mural: { image } }, "wall-profile": { bottom: 0, top: 10 } } }],
    lights: [{ x: 700, y: 700, elevation: 20, config: { dim: 40, bright: 20 }, flags: { penumbra: { shadows: { bulb: 0 } } } }]
  });
  const across = Array.from({ length: 50 }, (_, i) => ({ x: 700, y: 400 - 4 * i }));
  const halfLit = async () => (await lightAt(gmPage, moduleId, across))?.filter(share => share > 0.1 && share < 0.9).length;
  await expect.poll(async () => (await lightAt(gmPage, moduleId, [across[0]]))?.[0]).toBe(0);
  const sharp = await halfLit();
  await gmPage.evaluate(() => canvas.lighting.placeables[0].document.update({ "flags.penumbra.shadows.bulb": 1 }));
  await expect.poll(halfLit).toBeGreaterThan(sharp + 5);
});

test("a mural set to face each light turns to a lamp that stands in line with its wall", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, {
    ...DARK,
    walls: [{ c: [700, 400, 700, 600], light: 0, flags: { [moduleId]: { mural: { image } }, "wall-profile": { bottom: 0, top: 10 } } }],
    lights: [{ x: 700, y: 750, elevation: 20, config: { dim: 40, bright: 20 } }]
  });
  const beside = () => lightAt(gmPage, moduleId, [{ x: 660, y: 400 }]);
  await expect.poll(beside).toEqual([1]);
  await setMural(gmPage, moduleId, { face: true });
  await expect.poll(beside).toEqual([0]);
});

test.describe("a missing picture", () => {
  test.use({ ignoreErrors: [/no-such-picture/] });

  test("casts nothing, and the report names it", async ({ gmPage, moduleId }) => {
    await openScene(gmPage, { ...DARK, walls: [{ c: [500, 500, 900, 500], light: 0, flags: { [moduleId]: { mural: { image: "no-such-picture.webp" } } } }], lights: [{ x: 700, y: 600, config: { dim: 20 } }] });
    await expect.poll(async () => (await diagnose(gmPage, moduleId)).images.filter(({ error }) => error).map(({ src }) => src.split("|")[0])).toContain("no-such-picture.webp");
    expect((await diagnose(gmPage, moduleId)).murals).toEqual([]);
    expect(await lightAt(gmPage, moduleId, [BEHIND_SOLID])).toBeNull();
  });
});

test("a light that moves every frame redraws its mask at Quality's pace, and ends with its shadow in the right place", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { ...DARK, walls: [await muralWall(gmPage, moduleId)], lights: [{ x: 500, y: 600, elevation: 10, config: { dim: 40, bright: 20 } }] });
  await expect.poll(() => lightAt(gmPage, moduleId, [BEHIND_SOLID])).not.toBeNull();
  const { most, draws } = await gmPage.evaluate(async id => {
    const [light] = canvas.lighting.placeables, drawn = () => game.modules.get(id).api.debug.diagnose().stats.draws, before = drawn();
    const start = performance.now(), sinceStart = () => performance.now() - start;
    while (sinceStart() < 600) {
      light.document.updateSource({ x: 500 + sinceStart() / 10 });
      light.initializeLightSource();
      await new Promise(requestAnimationFrame);
    }
    light.document.updateSource({ x: 700 });
    light.initializeLightSource();
    return { most: sinceStart() / game.modules.get(id).api.quality().motionMs + 1, draws: drawn() - before };
  }, moduleId);
  expect(draws).toBeGreaterThan(2);
  expect(draws).toBeLessThanOrEqual(most);
  await expect.poll(() => lightAt(gmPage, moduleId, [BEHIND_SOLID, BEHIND_CLEAR])).toEqual([0, 1]);
});

test("a directional light's mask covers the view, and follows it", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { ...DARK, width: 8000, height: 6000, walls: [await muralWall(gmPage, moduleId)], lights: [{ x: 700, y: 900, config: { dim: 40, bright: 20 } }] });
  await gmPage.evaluate(() => game.modules.get("penumbra").api.directional.makeDirectional(canvas.scene.lights.contents[0], { altitude: 40 }));
  const pan = (x, y) => gmPage.evaluate(([x, y]) => canvas.pan({ x, y, scale: 1 }), [x, y]);
  const rect = () => gmPage.evaluate(id => { const mask = game.modules.get(id).api.shadowMaskFor(canvas.lighting.placeables[0].lightSource); return mask && [...mask.rect]; }, moduleId);
  await pan(700, 500);
  await expect.poll(async () => (await rect())?.[2] ?? Infinity).toBeLessThan(4000);
  const near = await rect();
  await pan(705, 495);
  await expect.poll(rect).toEqual(near);
  await pan(7000, 5000);
  await expect.poll(rect).toBeNull();
  await pan(700, 500);
  await expect.poll(rect).toEqual(near);
});

test("Penumbra is handed each new mask with the mural's Glow", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { ...DARK, walls: [await muralWall(gmPage, moduleId)], lights: [{ x: 700, y: 600, elevation: 10, config: { dim: 40, bright: 20 } }] });
  const handed = () => gmPage.evaluate(id => { const { format, glow } = game.modules.get(id).api.shadowMaskFor(canvas.lighting.placeables[0].lightSource) ?? {}; return { format, glow }; }, moduleId);
  await expect.poll(handed).toEqual({ format: "penumbra-mural-v1", glow: 1 });
  await gmPage.evaluate(() => { window.maskChanges = 0; window.onMask = Hooks.on("wallMurals.maskChanged", () => window.maskChanges++); });
  await setMural(gmPage, moduleId, { glow: 2 });
  await expect.poll(handed).toEqual({ format: "penumbra-mural-v1", glow: 2 });
  expect(await gmPage.evaluate(() => { Hooks.off("wallMurals.maskChanged", window.onMask); return window.maskChanges; })).toBeGreaterThan(0);
});

test.describe("Penumbra's Quality", () => {
  const setQuality = (page, level) => page.evaluate(level => game.settings.set("penumbra", "general.quality", level), level);
  let was;
  test.beforeEach(async ({ gmPage }) => { was = await gmPage.evaluate(() => game.settings.get("penumbra", "general.quality")); });
  test.afterEach(({ gmPage }) => setQuality(gmPage, was));

  test("sets how fine a mural's shadow is", async ({ gmPage, moduleId }) => {
    await openScene(gmPage, { ...DARK, walls: [await muralWall(gmPage, moduleId)], lights: [{ x: 700, y: 600, elevation: 10, config: { dim: 40, bright: 20 } }] });
    const texel = () => gmPage.evaluate(id => game.modules.get(id).api.debug.diagnose(canvas.lighting.placeables[0].lightSource).light?.texel, moduleId);
    await setQuality(gmPage, "1");
    await expect.poll(texel).toBeGreaterThanOrEqual(4);
    await setQuality(gmPage, "5");
    await expect.poll(texel).toBeLessThanOrEqual(2);
  });
});
