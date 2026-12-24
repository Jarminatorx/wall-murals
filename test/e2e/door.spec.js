import { test, expect } from "foundry-test";
import { carriesImage } from "../../scripts/core/door-leaves.js";
import { openScene, deleteScenes, diagnose, halfPicture, plainPicture, solidPicture, lightAt, setSetting, visibleTokens, controlToken } from "../support/scene.js";
import { openWallWindow } from "../support/wall-window.js";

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

test("the wall above a doorway stays solid as the door opens", async ({ gmPage, moduleId }) => {
  const image = await plainPicture(gmPage, "#00000000");
  await openScene(gmPage, {
    walls: [{
      c: [400, 500, 1000, 500], door: 1, light: 0, animation: { type: "swing", duration: 600 },
      flags: { [moduleId]: { mural: { image } }, "wall-profile": { bottom: 0, top: 20 }, "slow-doors": { enabled: true, doorTop: 8 } }
    }],
    lights: [{ x: 700, y: 600, elevation: 16, config: { dim: 60, bright: 30 } }]
  });
  const throughDoorway = { x: 700, y: 450 }, pastLintel = { x: 700, y: 300 };
  await expect.poll(() => lightAt(gmPage, moduleId, [throughDoorway, pastLintel])).toEqual([1, 0]);
  const lintels = await gmPage.evaluate(async id => {
    const { current, refresh } = await import(`/modules/${id}/scripts/murals/list.js`);
    const { doorPieces, isDoorMoving } = game.modules.get("slow-doors").api, wall = canvas.walls.placeables[0].document, seen = [];
    await wall.update({ ds: 1 });
    while (doorPieces(wall).state !== "moving") await new Promise(requestAnimationFrame);
    while (isDoorMoving(wall.id)) {
      refresh();
      seen.push(current().filter(entry => entry.id.endsWith("#above")).map(({ mural }) => [mural.bottom, mural.top]));
      await new Promise(requestAnimationFrame);
    }
    return seen;
  }, moduleId);
  expect(lintels.length).toBeGreaterThan(3);
  for (const lintel of lintels) expect(lintel).toEqual([[160, 400]]);
  await expect.poll(() => lightAt(gmPage, moduleId, [pastLintel])).toEqual([0]);
});

test("without Slow Doors, an open door's picture casts from where its leaf swung to", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await setSetting(gmPage, "slow-doors", "globalDisable", true);
  try {
    await openScene(gmPage, {
      walls: [{ c: [400, 500, 1000, 500], door: 1, ds: OPEN, animation: { type: "swing" }, flags: { [moduleId]: { mural: { image } } } }],
      lights: [{ x: 700, y: 600, elevation: 10, config: { dim: 60, bright: 30 } }]
    });
    await expect.poll(() => lightAt(gmPage, moduleId, [{ x: 350, y: 650 }, { x: 700, y: 400 }])).toEqual([0, 1]);
  } finally {
    await setSetting(gmPage, "slow-doors", "globalDisable", false);
  }
});

test("a door's own picture stands in for the mural's, and the wall window's button asks for it", async ({ gmPage, moduleId }) => {
  const texture = `modules/${moduleId}/assets/test/glass-lab.webp`;
  await openScene(gmPage, { walls: [{ c: [400, 500, 1000, 500], door: 1, animation: { type: "swing", texture } }] });
  const { sheet, mural } = await openWallWindow(gmPage, moduleId);
  await sheet.locator(".wm-door-image").evaluate(el => el.click());
  expect(await mural("image").evaluate(el => el.value)).toBe("@door");
  await expect(sheet.locator(".wm-mural .wm-legend-toggle")).toBeChecked();
  await expect.poll(async () => (await diagnose(gmPage, moduleId)).images.filter(({ loaded }) => loaded).map(({ src }) => src.split("|")[0])).toContain(texture);
  await sheet.evaluate(() => canvas.walls.placeables[0].document.sheet.close());
});

test("Slow Doors is told which pictures let light through", async ({ gmPage, moduleId }) => {
  const [painting, window] = [await plainPicture(gmPage, "#402010"), await halfPicture(gmPage)];
  await openScene(gmPage, { walls: [{ c: [400, 500, 1000, 500], door: 1, flags: { [moduleId]: { mural: { image: painting } } } }] });
  const seeThrough = murals => gmPage.evaluate(([id, murals]) => {
    const { tintsLight } = game.modules.get(id).api, wall = canvas.walls.placeables[0].document;
    return murals.map(mural => tintsLight(wall.clone({ [`flags.${id}.mural`]: mural })));
  }, [moduleId, murals]);
  await expect.poll(() => seeThrough([{ image: window }])).toEqual([true]);
  expect(await seeThrough([
    { image: painting }, { image: painting, alphaGain: 0.5 }, { image: painting, alphaInvert: true },
    { image: painting, scaleX: 0.5, fillTransparency: 1 }, { image: painting, scaleX: 0.5, fillTransparency: 0 },
    { image: window, alphaLift: 1 }, { image: window, enabled: false }, { image: "" }
  ])).toEqual([false, true, true, true, false, false, false, false]);
});

test("Slow Doors hears of an edit in the wall window at most ten times a second", async ({ gmPage, moduleId }) => {
  await openDoorScene(gmPage, moduleId, CLOSED);
  const { setMural, close } = await openWallWindow(gmPage, moduleId);
  await gmPage.evaluate(() => { window.told = 0; window.onGlass = Hooks.on("wallMurals.glassChanged", () => window.told++); });
  const start = Date.now();
  for (let i = 1; i <= 8; i++) await setMural("alphaGain", String(1 - i / 10));
  await gmPage.waitForTimeout(150);
  const told = await gmPage.evaluate(() => { Hooks.off("wallMurals.glassChanged", window.onGlass); return window.told; });
  expect(told).toBeGreaterThan(0);
  expect(told).toBeLessThanOrEqual(Math.ceil((Date.now() - start) / 100));
  await close();
});

test("the eye shadow answers for a door to the token it draws for, and says when that changes", async ({ gmPage, moduleId }) => {
  await gmPage.evaluate(() => { window.changed = 0; window.onSight = Hooks.on("wallMurals.doorSightChanged", () => window.changed++); });
  const changed = () => gmPage.evaluate(() => window.changed);
  try {
    await openDoorScene(gmPage, moduleId, CLOSED);
    const answers = () => gmPage.evaluate(id => {
      const { coversDoorSight, drawsDoorSight } = game.modules.get(id).api, [wall] = canvas.walls.placeables, named = name => canvas.tokens.placeables.find(token => token.name === name);
      return [coversDoorSight(wall, named("viewer")), coversDoorSight(wall.id, named("viewer").document), coversDoorSight(wall, named("behind clear")), coversDoorSight(wall), drawsDoorSight(wall)];
    }, moduleId);
    await expect.poll(answers).toEqual([true, true, false, false, true]);
    await expect.poll(changed).toBe(1);
    await setSetting(gmPage, moduleId, "eyeShadow", false);
    await expect.poll(answers).toEqual([false, false, false, false, true]);
    await expect.poll(changed).toBe(2);
  } finally {
    await gmPage.evaluate(() => Hooks.off("wallMurals.doorSightChanged", window.onSight));
    await setSetting(gmPage, moduleId, "eyeShadow", true);
  }
});
