import { test, expect } from "foundry-test";
import { openScene, deleteScenes, diagnose, halfPicture, lightAt, setMural } from "../support/scene.js";

const LAMP = { x: 700, y: 600, elevation: 10, config: { dim: 60, bright: 30 } };
const ACROSS = Array.from({ length: 41 }, (_, i) => ({ x: 600 + 5 * i, y: 420 }));

const muralWall = async (page, moduleId, mural, data) => ({ c: [400, 500, 1000, 500], light: 0, flags: { [moduleId]: { mural: { image: await halfPicture(page), ...mural } }, "wall-profile": { bottom: 0, top: 20 } }, ...data });
const drawsDuring = async (page, moduleId, ms) => {
  const draws = async () => (await diagnose(page, moduleId)).stats.draws, before = await draws();
  await page.waitForTimeout(ms);
  return await draws() - before;
};
const isRunning = async (page, moduleId) => (await diagnose(page, moduleId)).motion.running;

test.afterEach(({ gmPage }) => deleteScenes(gmPage));

test("a macro sways a mural's shadow and stops it", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { walls: [await muralWall(gmPage, moduleId)], lights: [LAMP] });
  await expect.poll(() => lightAt(gmPage, moduleId, ACROSS)).not.toBeNull();
  await gmPage.evaluate(id => game.modules.get(id).api.motion.start(canvas.walls.placeables[0], "sway", { amount: 5, speed: 1, gust: 0 }), moduleId);
  const shadows = new Set();
  await expect.poll(async () => shadows.add((await lightAt(gmPage, moduleId, ACROSS)).join()).size).toBeGreaterThan(3);
  await gmPage.evaluate(id => game.modules.get(id).api.motion.stop(canvas.walls.placeables[0], "sway"), moduleId);
  await expect.poll(() => isRunning(gmPage, moduleId)).toBe(false);
  await gmPage.waitForTimeout(200);
  expect(await drawsDuring(gmPage, moduleId, 300)).toBe(0);
});

test("a mural that spins redraws its light only while its shadow is in view", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { width: 8000, height: 6000, walls: [await muralWall(gmPage, moduleId, { spin: 30 })], lights: [{ ...LAMP, config: { dim: 30, bright: 15 } }] });
  const pan = (x, y) => gmPage.evaluate(([x, y]) => canvas.pan({ x, y, scale: 1 }), [x, y]);
  await pan(700, 500);
  await expect.poll(() => drawsDuring(gmPage, moduleId, 200)).toBeGreaterThan(1);
  await pan(7000, 5000);
  await expect.poll(() => drawsDuring(gmPage, moduleId, 300)).toBe(0);
  await pan(700, 500);
  await expect.poll(() => drawsDuring(gmPage, moduleId, 200)).toBeGreaterThan(1);
});

test("a door's motion rests while its leaf is in the wall, and starts again as it shuts", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { walls: [await muralWall(gmPage, moduleId, { spin: 30 }, { door: 1, animation: { type: "slide", duration: 200 } })], lights: [LAMP] });
  const setDoor = ds => gmPage.evaluate(ds => canvas.walls.placeables[0].document.update({ ds }), ds);
  await expect.poll(() => isRunning(gmPage, moduleId)).toBe(true);
  await setDoor(1);
  await expect.poll(() => isRunning(gmPage, moduleId)).toBe(false);
  await setDoor(0);
  await expect.poll(() => isRunning(gmPage, moduleId)).toBe(true);
});

test("a still mural redraws nothing", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { walls: [await muralWall(gmPage, moduleId, { spin: 30 })], lights: [LAMP] });
  await expect.poll(() => isRunning(gmPage, moduleId)).toBe(true);
  await setMural(gmPage, moduleId, { spin: 0 });
  await expect.poll(() => isRunning(gmPage, moduleId)).toBe(false);
  await gmPage.waitForTimeout(200);
  expect(await drawsDuring(gmPage, moduleId, 300)).toBe(0);
});
