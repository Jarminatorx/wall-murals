import { test, expect } from "foundry-test";
import { carriesImage } from "../../scripts/core/door-leaves.js";
import { openScene, deleteScenes, halfPicture, plainPicture, lightAt, visibleTokens, controlToken } from "../support/scene.js";

const BEHIND_SOLID = { x: 550, y: 300 }, BEHIND_CLEAR = { x: 850, y: 300 };
const CLOSED = 0, OPEN = 1;

async function openDoorScene(page, moduleId, ds) {
  const image = await halfPicture(page);
  await openScene(page, {
    tokenVision: true,
    environment: { globalLight: { enabled: true } },
    walls: [{ c: [400, 500, 1000, 500], door: 1, ds, animation: { type: "slide", duration: 200 }, flags: { [moduleId]: { mural: { image, sight: "image" } } } }],
    tokens: [
      { name: "viewer", x: 650, y: 750, sight: { enabled: true, range: 1000 } },
      { name: "behind solid", x: 500, y: 250 },
      { name: "behind clear", x: 800, y: 250 }
    ],
    lights: [{ x: 700, y: 600, elevation: 10, config: { dim: 60, bright: 30 } }]
  });
  await controlToken(page, "viewer");
}

test.afterEach(({ gmPage }) => deleteScenes(gmPage));

test("a closed door's picture shades light and hides tokens by its solid part alone", async ({ gmPage, moduleId }) => {
  await openDoorScene(gmPage, moduleId, CLOSED);
  await expect.poll(() => lightAt(gmPage, moduleId, [BEHIND_SOLID, BEHIND_CLEAR])).toEqual([0, 1]);
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind clear", "viewer"]);
});

test("a door that stands open lets light and sight through its doorway", async ({ gmPage, moduleId }) => {
  await openDoorScene(gmPage, moduleId, OPEN);
  await expect.poll(() => lightAt(gmPage, moduleId, [BEHIND_SOLID, BEHIND_CLEAR])).toEqual([1, 1]);
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind clear", "behind solid", "viewer"]);
});

test("Slow Doors reads a solid picture smaller than its door as solid, as the shadow draws it", async ({ gmPage, moduleId }) => {
  const image = await plainPicture(gmPage, "#000000");
  const door = mural => ({ c: [400, 500, 1000, 500], door: 1, flags: { [moduleId]: { mural: { image, scaleX: 0.5, ...mural } } } });
  await openScene(gmPage, { walls: [door({})], lights: [{ x: 700, y: 600, elevation: 10, config: { dim: 60, bright: 30 } }] });
  const seeThrough = () => gmPage.evaluate(id => game.modules.get(id).api.tintsLight(canvas.walls.placeables[0]), moduleId);
  const besidePicture = { x: 450, y: 480 };
  await expect.poll(() => lightAt(gmPage, moduleId, [besidePicture])).toEqual([0]);
  expect(await seeThrough()).toBe(false);

  await gmPage.evaluate(id => canvas.walls.placeables[0].document.update({ [`flags.${id}.mural.fillTransparency`]: 1 }), moduleId);
  await expect.poll(() => lightAt(gmPage, moduleId, [besidePicture])).toEqual([1]);
  expect(await seeThrough()).toBe(true);
});

test("a base makes a door's clear part tinted glass, and at transparency 0 solid", async ({ gmPage, moduleId }) => {
  await openDoorScene(gmPage, moduleId, CLOSED);
  await expect.poll(() => lightAt(gmPage, moduleId, [BEHIND_SOLID, BEHIND_CLEAR])).toEqual([0, 1]);
  const setBase = mural => gmPage.evaluate(([id, mural]) => canvas.walls.placeables[0].document.update({ [`flags.${id}.mural`]: mural }), [moduleId, mural]);
  const seeThrough = () => gmPage.evaluate(id => game.modules.get(id).api.tintsLight(canvas.walls.placeables[0]), moduleId);

  await setBase({ baseColor: "#ff0000", baseTransparency: 0.5 });
  await expect.poll(async () => (await lightAt(gmPage, moduleId, [BEHIND_CLEAR]))[0]).toBeCloseTo(0.5, 1);
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind clear", "viewer"]);
  expect(await seeThrough()).toBe(true);

  await setBase({ baseTransparency: 0 });
  await expect.poll(() => lightAt(gmPage, moduleId, [BEHIND_CLEAR])).toEqual([0]);
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["viewer"]);
  expect(await seeThrough()).toBe(false);
});

test("light and sight follow a door as it opens", async ({ gmPage, moduleId }) => {
  await openDoorScene(gmPage, moduleId, CLOSED);
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind clear", "viewer"]);
  await gmPage.evaluate(() => canvas.walls.placeables[0].document.update({ ds: 1 }));
  await gmPage.waitForFunction(() => game.modules.get("slow-doors").api.doorPieces(canvas.walls.placeables[0].document).state === "open");
  await expect.poll(() => lightAt(gmPage, moduleId, [BEHIND_SOLID, BEHIND_CLEAR]), { timeout: 3000 }).toEqual([1, 1]);
  await expect.poll(() => visibleTokens(gmPage), { timeout: 3000 }).toEqual(["behind clear", "behind solid", "viewer"]);
});

test("each frame of a moving door draws its picture's shadow where the door stands in that frame", async ({ gmPage, moduleId }) => {
  await openDoorScene(gmPage, moduleId, CLOSED);
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind clear", "viewer"]);
  const rows = await gmPage.evaluate(async id => {
    const wall = canvas.walls.placeables[0].document;
    const probe = game.modules.get(id).api.debug.probeDoor(wall.id, { seconds: 1 });
    await wall.update({ ds: 1 });
    return (await probe).rows;
  }, moduleId);
  const moving = rows.filter(({ sd }) => sd.state === "moving");
  expect(moving.length).toBeGreaterThan(3);
  const endsOf = ([ax, ay, bx, by]) => [ax, ay, bx, by];
  for (const { sd, drawn, current } of moving) {
    // At the end of its slide a leaf is too thin a sliver to carry the picture, and nothing is drawn.
    const leaves = sd.pieces.filter(([, , , , ...u]) => carriesImage({ u: u.slice(0, 2) }));
    expect(current).toBe(leaves.length > 0);
    expect(drawn.map(endsOf)).toEqual(leaves.map(endsOf));
  }
});

test("the wall window's sight line takes the wall beside a door's picture as solid, as the shadow does", async ({ gmPage, moduleId }) => {
  const image = await plainPicture(gmPage, "#00000000");
  const door = { c: [400, 500, 1000, 500], door: 1, flags: { [moduleId]: { mural: { image, scaleX: 0.5, sight: "image" } } } };
  await openScene(gmPage, { walls: [door] });
  const kinds = () => gmPage.evaluate(async id => {
    const module = path => import(`/modules/${id}/scripts/${path}.js`);
    const [{ sightFor }, { pixelsFor }, { wallHeights }] = await Promise.all(["murals/sight-line", "murals/images/copies", "murals/heights"].map(module));
    const wall = canvas.walls.placeables[0].document, { mural } = wall.flags[id];
    return sightFor(wall, mural, pixelsFor(mural.image), wallHeights(wall))?.runs.map(run => run.kind);
  }, moduleId);
  await expect.poll(kinds).toEqual(["block", "open", "block"]);
});

test("the eye shadow covers a door with a pattern and no Image", async ({ gmPage, moduleId }) => {
  const mural = { enabled: true, image: "", source: "pattern", pattern: "bars", sight: "image" };
  await openScene(gmPage, {
    tokenVision: true,
    walls: [{ c: [400, 500, 1000, 500], door: 1, flags: { [moduleId]: { mural } } }],
    tokens: [{ name: "viewer", x: 650, y: 750, sight: { enabled: true, range: 1000 } }]
  });
  await controlToken(gmPage, "viewer");
  const covered = () => gmPage.evaluate(id => game.modules.get(id).api.coversDoorSight(canvas.walls.placeables[0], canvas.tokens.controlled[0]), moduleId);
  await expect.poll(covered).toBe(true);
});
