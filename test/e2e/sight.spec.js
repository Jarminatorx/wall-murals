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

/** Runs `check(release)` with slow-picture.png, the half picture, held after its first `loaded` requests: a mural is read at several sizes, each with a request of its own. */
async function withSlowPicture(page, check, { loaded = 1 } = {}) {
  const body = Buffer.from((await halfPicture(page)).split(",")[1], "base64");
  let release, asked = 0;
  const held = new Promise(resolve => { release = resolve; });
  await page.route("**/slow-picture.png", async route => {
    if (asked++ >= loaded) await held;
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

const BEHIND_SOLID = [550, 300], BEHIND_CLEAR = [850, 300], VIEWER_SIDE = [700, 700];
const updateWall = (page, changes) => page.evaluate(changes => canvas.walls.placeables[0].document.update(changes), changes);

/** Refreshes vision every frame, as while a token walks. Without `sweep`, the lines of sight stay as they were. */
const refreshVision = (page, { sweep = true } = {}) => page.evaluate(async sweep => {
  for (let i = 0; i < 40; i++) {
    canvas.perception.update({ initializeVision: sweep, refreshVision: true });
    await new Promise(requestAnimationFrame);
  }
}, sweep);

for (const loaded of [0, 1]) {
  test(`a wall with Sight None shows nothing behind its mural while the picture loads, ${loaded} of its sizes there`, async ({ gmPage, moduleId }) => {
    await withSlowPicture(gmPage, async release => {
      await updateWall(gmPage, { sight: 0, [`flags.${moduleId}.mural.image`]: "slow-picture.png" });
      await controlToken(gmPage, "viewer");
      await refreshVision(gmPage);
      await expect.poll(() => isExplored(gmPage, ...VIEWER_SIDE)).toBe(true);
      expect(await visibleTokens(gmPage)).toEqual(["viewer"]);
      expect(await isExplored(gmPage, ...BEHIND_SOLID)).toBe(false);
      release();
      await expect.poll(() => isExplored(gmPage, ...BEHIND_CLEAR)).toBe(true);
      await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind clear", "viewer"]);
      expect(await isExplored(gmPage, ...BEHIND_SOLID)).toBe(false);
    }, { loaded });
  });
}

test("a mural that has loaded does not let fog record the floor behind one that has not", async ({ gmPage, moduleId }) => {
  const glass = await plainPicture(gmPage, "#ff000040");
  await withSlowPicture(gmPage, async release => {
    await updateWall(gmPage, { sight: 0, [`flags.${moduleId}.mural.image`]: "slow-picture.png" });
    await gmPage.evaluate(([id, image]) => canvas.scene.createEmbeddedDocuments("Wall", [{ c: [400, 600, 1000, 600], sight: 0, flags: { [id]: { mural: { image, sight: "image" } } } }]), [moduleId, glass]);
    await controlToken(gmPage, "viewer");
    await expect.poll(async () => (await diagnose(gmPage, moduleId)).eyeShadow.on).toBe(true);
    await refreshVision(gmPage);
    await gmPage.waitForTimeout(500);
    expect(await isExplored(gmPage, ...BEHIND_SOLID)).toBe(false);
    release();
    await expect.poll(() => isExplored(gmPage, ...BEHIND_CLEAR)).toBe(true);
    expect(await isExplored(gmPage, ...BEHIND_SOLID)).toBe(false);
  });
});

for (const door of [0, 1]) {
  for (const sight of [0, 20]) {
    test(`fog keeps to the lines of sight of a ${door ? "door" : "wall"} with Sight ${sight ? "Normal" : "None"} whose picture has just changed`, async ({ gmPage, moduleId }) => {
      await updateWall(gmPage, { door, sight });
      await controlToken(gmPage, "viewer");
      await expect.poll(() => isExplored(gmPage, ...BEHIND_CLEAR)).toBe(true);
      await withSlowPicture(gmPage, async () => {
        await Promise.all([updateWall(gmPage, { [`flags.${moduleId}.mural.image`]: "slow-picture.png" }), refreshVision(gmPage, { sweep: false })]);
        await gmPage.waitForTimeout(500);
        expect(await isExplored(gmPage, ...BEHIND_SOLID)).toBe(false);
      }, { loaded: 0 });
    });
  }
}

test("a wall with Sight None and a picture that lets nothing by hides what is behind it", async ({ gmPage, moduleId }) => {
  await updateWall(gmPage, { sight: 0, [`flags.${moduleId}.mural.image`]: await plainPicture(gmPage, "#000000") });
  await controlToken(gmPage, "viewer");
  await expect.poll(() => isExplored(gmPage, ...VIEWER_SIDE)).toBe(true);
  await refreshVision(gmPage);
  await gmPage.waitForTimeout(500);
  expect(await visibleTokens(gmPage)).toEqual(["viewer"]);
  expect(await isExplored(gmPage, ...BEHIND_SOLID)).toBe(false);
});

for (const door of [0, 1]) {
  test(`a picture that fails to load leaves a ${door ? "door" : "wall"} its own Sight None, and fog records`, async ({ gmPage, moduleId }) => {
    await updateWall(gmPage, { door, sight: 0, [`flags.${moduleId}.mural.image`]: "no-such-picture.png" });
    await controlToken(gmPage, "viewer");
    await expect.poll(() => isExplored(gmPage, ...BEHIND_SOLID)).toBe(true);
    const built = async () => (await diagnose(gmPage, moduleId)).sight.built;
    const before = await built();
    await gmPage.waitForTimeout(300);
    expect(await built()).toBe(before);
  });
}

test("fog waits for the picture of a door with Sight None, then records with no move of the token", async ({ gmPage, moduleId }) => {
  await withSlowPicture(gmPage, async release => {
    await updateWall(gmPage, { door: 1, sight: 0, [`flags.${moduleId}.mural.image`]: "slow-picture.png" });
    await controlToken(gmPage, "viewer");
    await refreshVision(gmPage);
    await gmPage.waitForTimeout(500);
    expect(await isExplored(gmPage, ...VIEWER_SIDE)).toBe(false);
    release();
    await expect.poll(() => isExplored(gmPage, ...BEHIND_CLEAR)).toBe(true);
    expect(await isExplored(gmPage, ...BEHIND_SOLID)).toBe(false);
  }, { loaded: 0 });
});

for (const [title, mural] of [["is switched off", { enabled: false }], ["has Sight as the wall", { sight: "wall" }]]) {
  test(`fog does not wait for the picture of a door's mural that ${title}`, async ({ gmPage, moduleId }) => {
    await withSlowPicture(gmPage, async () => {
      await updateWall(gmPage, { door: 1, sight: 0, [`flags.${moduleId}.mural`]: { image: "slow-picture.png", ...mural } });
      await controlToken(gmPage, "viewer");
      await expect.poll(() => isExplored(gmPage, ...BEHIND_SOLID)).toBe(true);
    }, { loaded: 0 });
  });
}

/** Turns Slow Doors on or off in the world, and loads the page again. */
async function setSlowDoors(page, on) {
  await page.evaluate(on => game.settings.set("core", "moduleConfiguration", { ...game.settings.get("core", "moduleConfiguration"), "slow-doors": on }), on);
  await page.reload();
  await page.waitForFunction(on => globalThis.game?.ready && canvas.ready && game.modules.get("slow-doors").active === on, on);
}

test("without Slow Doors, fog does not wait for the picture of a door, which keeps its own sight", async ({ gmPage, moduleId }) => {
  await withSlowPicture(gmPage, async () => {
    await setSlowDoors(gmPage, false);
    try {
      await gmPage.evaluate(() => game.scenes.getName("__e2e_wall_murals").view());
      await updateWall(gmPage, { door: 1, sight: 0, [`flags.${moduleId}.mural.image`]: "slow-picture.png" });
      await controlToken(gmPage, "viewer");
      await expect.poll(() => isExplored(gmPage, ...BEHIND_SOLID)).toBe(true);
    } finally { await setSlowDoors(gmPage, true); }
  }, { loaded: 0 });
});

test("fog does not wait for the picture of a door on another level", async ({ gmPage, moduleId }) => {
  await deleteScenes(gmPage);
  await withSlowPicture(gmPage, async () => {
    const ground = "levelground00000", upper = "levelupper000000";
    await openScene(gmPage, {
      tokenVision: true,
      environment: { globalLight: { enabled: true } },
      levels: [{ _id: ground, name: "Ground", elevation: { bottom: 0, top: 20 } }, { _id: upper, name: "Upper", elevation: { bottom: 20, top: 40 } }],
      walls: [{ c: [400, 500, 1000, 500], door: 1, sight: 0, levels: [upper], flags: { [moduleId]: { mural: { image: "slow-picture.png", sight: "image" } } } }],
      tokens: [{ name: "viewer", x: 650, y: 750, level: ground, sight: { enabled: true, range: 1000 } }]
    });
    await controlToken(gmPage, "viewer");
    await expect.poll(() => isExplored(gmPage, ...BEHIND_SOLID)).toBe(true);
  }, { loaded: 0 });
});

for (const door of [0, 1]) {
  test(`a player who loads the page sees and records no floor behind a mural ${door ? "door" : "wall"} with Sight None while its picture loads`, async ({ gmPage, playerPage, moduleId }) => {
    await deleteScenes(gmPage);
    await withSlowPicture(playerPage, async release => {
      await openScene(gmPage, {
        active: true, ownership: { default: 2 }, tokenVision: true, environment: { globalLight: { enabled: true } },
        walls: [{ c: [400, 500, 1000, 500], door, sight: 0, flags: { [moduleId]: { mural: { image: "slow-picture.png", sight: "image" } } } }]
      });
      await gmPage.evaluate(async () => {
        const type = game.documentTypes.Actor.find(name => name !== "base");
        const actor = await Actor.create({ name: "__e2e_viewer", type, ownership: { default: 3 } });
        await canvas.scene.createEmbeddedDocuments("Token", [{ name: "viewer", actorId: actor.id, x: 650, y: 750, sight: { enabled: true, range: 1000 } }]);
      });
      await playerPage.reload();
      await playerPage.waitForFunction(() => globalThis.canvas?.ready && canvas.tokens.placeables.some(token => token.isOwner && token.vision));
      await refreshVision(playerPage);
      await playerPage.waitForTimeout(500);
      expect(await isExplored(playerPage, ...VIEWER_SIDE)).toBe(!door);
      expect(await isExplored(playerPage, ...BEHIND_SOLID)).toBe(false);
      release();
      await expect.poll(() => isExplored(playerPage, ...BEHIND_CLEAR)).toBe(true);
      expect(await isExplored(playerPage, ...BEHIND_SOLID)).toBe(false);
    }, { loaded: 0 }).finally(() => gmPage.evaluate(() => Actor.deleteDocuments(game.actors.filter(actor => actor.name === "__e2e_viewer").map(actor => actor.id))));
  });
}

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

test("a token that moves in another scene after the viewed one is deleted raises no error", async ({ gmPage }) => {
  await gmPage.evaluate(async () => {
    const viewed = canvas.scene;
    await Scene.create({ name: viewed.name, width: 1400, height: 1000, padding: 0, tokens: [{ name: "elsewhere", x: 100, y: 100 }] });
    await viewed.delete();
  });
  await gmPage.waitForFunction(() => !canvas.loading && !canvas.ready && canvas.dimensions === null);
  await gmPage.evaluate(() => game.scenes.find(scene => scene.tokens.getName("elsewhere")).tokens.getName("elsewhere").update({ x: 300 }));
  await gmPage.waitForTimeout(300);
});
