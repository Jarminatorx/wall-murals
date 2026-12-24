import { test, expect } from "foundry-test";
import { openScene, deleteScenes, diagnose, halfPicture, isExplored, muralEdges, plainPicture, setMural, setSetting, visibleTokens, controlToken } from "../support/scene.js";

test.beforeEach(async ({ gmPage, moduleId }) => {
  const image = await halfPicture(gmPage);
  await openScene(gmPage, {
    tokenVision: true,
    environment: { globalLight: { enabled: true } },
    walls: [{ c: [400, 500, 1000, 500], flags: { [moduleId]: { mural: { image, sight: "image" } } } }],
    tokens: [
      { name: "viewer", x: 650, y: 750, sight: { enabled: true, range: 1000 } },
      { name: "behind solid", x: 500, y: 250 },
      { name: "behind clear", x: 800, y: 250 }
    ]
  });
});

test.afterEach(({ gmPage }) => deleteScenes(gmPage));

test("a token behind the solid part is hidden until the viewer sees it through the clear part", async ({ gmPage }) => {
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind clear", "behind solid", "viewer"]);
  await controlToken(gmPage, "viewer");
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind clear", "viewer"]);

  await gmPage.evaluate(() => canvas.tokens.controlled[0].document.update({ x: 800, y: 550 }));
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind clear", "behind solid", "viewer"]);
});

test("fog of war records the floor seen through the clear part and none behind the solid part", async ({ gmPage }) => {
  await controlToken(gmPage, "viewer");
  await expect.poll(() => isExplored(gmPage, 850, 300)).toBe(true);
  expect(await isExplored(gmPage, 550, 300)).toBe(false);
});

const SOLID_SIDE = { token: "behind solid", x: 550 }, CLEAR_SIDE = { token: "behind clear", x: 850 };
for (const [title, side, mural, tokenSeen, floorSeen] of [
  ["a part that lets 3% by hides the token and the floor beyond it", SOLID_SIDE, { alphaGain: 0.97 }, false, false],
  ["a part that lets 10% by shows both", SOLID_SIDE, { alphaGain: 0.9 }, true, true],
  ["light Frost shows both", CLEAR_SIDE, { alphaLift: 0.5, frost: 0.2 }, true, true],
  ["Frost past the threshold hides the token, and half-dense glass still shows the floor", CLEAR_SIDE, { alphaLift: 0.5, frost: 0.5 }, false, true],
  ["Frost that is past the threshold for its density hides both", CLEAR_SIDE, { alphaLift: 0.5, frost: 0.8 }, false, false]
]) {
  test(title, async ({ gmPage, moduleId }) => {
    await setMural(gmPage, moduleId, mural);
    await controlToken(gmPage, "viewer");
    await expect.poll(() => isExplored(gmPage, 700, 700)).toBe(true);
    await gmPage.waitForTimeout(500);
    expect([(await visibleTokens(gmPage)).includes(side.token), await isExplored(gmPage, side.x, 300)]).toEqual([tokenSeen, floorSeen]);
  });
}

test("two selected tokens see what either sees, and what neither sees stays hidden", async ({ gmPage }) => {
  await gmPage.evaluate(() => canvas.scene.createEmbeddedDocuments("Token", [{ name: "second", x: 600, y: 750, sight: { enabled: true, range: 1000 } }]));
  const controlBoth = () => gmPage.evaluate(() => {
    const named = name => canvas.tokens.placeables.find(token => token.name === name);
    named("viewer").control();
    named("second").control({ releaseOthers: false });
  });
  await controlBoth();
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind clear", "second", "viewer"]);
  await gmPage.evaluate(() => canvas.tokens.placeables.find(token => token.name === "second").document.update({ x: 800, y: 550 }));
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind clear", "behind solid", "second", "viewer"]);
});

test("a mural that lets nothing by leaves its wall to stop sight and light itself", async ({ gmPage, moduleId }) => {
  const own = async () => { const { sight, light, added } = await muralEdges(gmPage, moduleId); return [sight, light, added.length]; };
  await gmPage.evaluate(() => canvas.walls.placeables[0].document.update({ light: 0 }));
  await controlToken(gmPage, "viewer");
  await expect.poll(own).toEqual([0, 0, 0]);
  await setMural(gmPage, moduleId, { image: await plainPicture(gmPage, "#000000") });
  await expect.poll(own).toEqual([20, 20, 0]);
  await setMural(gmPage, moduleId, { alphaGain: 0.5 });
  await expect.poll(own).toEqual([0, 0, 0]);
});

/** Runs `check(release)` with slow-picture.png, the half picture, held at its second request: a mural is read at several sizes, each with a request of its own. */
async function withSlowPicture(page, check) {
  const body = Buffer.from((await halfPicture(page)).split(",")[1], "base64");
  let release, asked = 0;
  const held = new Promise(resolve => { release = resolve; });
  await page.route("**/slow-picture.png", async route => {
    if (asked++) await held;
    await route.fulfill({ body, contentType: "image/png", headers: { "cache-control": "no-store" } });
  });
  try { await check(release); }
  finally {
    release();
    await page.unrouteAll({ behavior: "wait" });
  }
}

test("fog of war waits for a mural's picture, then records what it shows with no move of the token", async ({ gmPage, moduleId }) => {
  await withSlowPicture(gmPage, async release => {
    await setMural(gmPage, moduleId, { image: "slow-picture.png" });
    await gmPage.evaluate(() => canvas.fog.reset());
    await controlToken(gmPage, "viewer");
    await gmPage.waitForTimeout(700);
    expect(await isExplored(gmPage, 550, 300)).toBe(false);
    release();
    await expect.poll(() => isExplored(gmPage, 850, 300)).toBe(true);
    expect(await isExplored(gmPage, 550, 300)).toBe(false);
  });
});

test("a new picture on a mural in view shows no floor behind it while it loads", async ({ gmPage, moduleId }) => {
  await controlToken(gmPage, "viewer");
  await withSlowPicture(gmPage, async release => {
    // Vision refreshes every frame, as while a token walks: the floor would show for two frames at most.
    await gmPage.evaluate(async id => {
      canvas.walls.placeables[0].document.update({ [`flags.${id}.mural.image`]: "slow-picture.png" });
      for (let i = 0; i < 40; i++) {
        canvas.perception.update({ initializeVision: true, refreshVision: true });
        await new Promise(requestAnimationFrame);
      }
    }, moduleId);
    await gmPage.waitForTimeout(500);
    expect(await isExplored(gmPage, 550, 300)).toBe(false);
    release();
    await gmPage.waitForTimeout(500);
    expect(await isExplored(gmPage, 550, 300)).toBe(false);
  });
});

test("with Eye shadows off, frosted glass gives Limited sight, and a mural switched off or deleted leaves no edges", async ({ gmPage, moduleId }) => {
  const added = async () => (await muralEdges(gmPage, moduleId)).added.sort((a, b) => a - b);
  await setSetting(gmPage, moduleId, "eyeShadow", false);
  try {
    await setMural(gmPage, moduleId, { frost: 0.7 });
    await expect.poll(added).toEqual([10, 20]);
    expect(await gmPage.evaluate(id => game.modules.get(id).api.sightOf(canvas.walls.placeables[0]).runs.map(({ kind }) => kind), moduleId)).toEqual(["block", "limited"]);
    await setMural(gmPage, moduleId, { enabled: false });
    await expect.poll(() => muralEdges(gmPage, moduleId)).toMatchObject({ sight: 20, added: [] });
    await setMural(gmPage, moduleId, { enabled: true });
    await expect.poll(added).toEqual([10, 20]);
    await gmPage.evaluate(() => canvas.walls.placeables[0].document.delete());
    await expect.poll(() => gmPage.evaluate(id => [...canvas.level.edges.keys()].filter(key => key.startsWith(`${id}.`)), moduleId)).toEqual([]);
    await expect.poll(async () => (await diagnose(gmPage, moduleId)).murals).toEqual([]);
  } finally {
    await setSetting(gmPage, moduleId, "eyeShadow", true);
  }
});

test("with Eye shadows off, a short sight edge stands where the picture is solid, and As the wall takes it away", async ({ gmPage, moduleId }) => {
  await gmPage.evaluate(id => game.settings.set(id, "eyeShadow", false), moduleId);
  try {
    await controlToken(gmPage, "viewer");
    await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind clear", "viewer"]);

    const edges = () => gmPage.evaluate(id => {
      const wall = canvas.scene.walls.contents[0];
      return { own: wall.edge.sight, pieces: canvas.scene.levels.map(level => [...level.edges.values()].filter(edge => edge.id.startsWith(`${id}.`)).map(edge => edge.sight)) };
    }, moduleId);
    await expect.poll(edges).toEqual({ own: 0, pieces: [[20]] });

    await gmPage.evaluate(id => canvas.scene.walls.contents[0].update({ [`flags.${id}.mural.sight`]: "wall" }), moduleId);
    await expect.poll(edges).toEqual({ own: 20, pieces: [[]] });
    await expect.poll(() => visibleTokens(gmPage)).toEqual(["viewer"]);
  } finally {
    await gmPage.evaluate(id => game.settings.set(id, "eyeShadow", true), moduleId);
  }
});
