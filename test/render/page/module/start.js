import { eyeShadowParts } from "./eye-shadow-parts.js";

// As WallDocument has them: one edge for the wall, which each of its levels' collections holds under the edge's id, and the level test.
export function wallDocument(data) {
  const [x0, y0, x1, y1] = data.c, open = data.door > 0 && data.ds === 1;
  const edge = { id: `wall.${data.id}`, a: { x: x0, y: y0 }, b: { x: x1, y: y1 }, sight: open ? 0 : 20, light: open ? 0 : data.light ?? 20, move: 20, sound: 20, direction: 0 };
  return Object.assign(data, { edge, includedInLevel(level) { return !this.levels?.size || this.levels.has(level.id); } });
}
export function addWall(walls, doc) {
  if (!doc.edge) wallDocument(doc);
  walls.push({ document: doc });
  for (const level of canvas.scene.levels) if (doc.includedInLevel(level)) level.edges?.set(doc.edge.id, doc.edge);
}

// The module started on a scene with one mural (w1) and one lamp, its first mask drawn.
export async function start() {
  const out = { checks: [], shots: {} };
  const check = (name, ok, detail = "") => out.checks.push({ name, ok: !!ok, detail: String(detail) });
  // The screen shows the whole scene and its padding at zoom 1.
  const renderer = new PIXI.Renderer({ width: 2400, height: 1900 });
  // An image: opaque except a transparent left quarter.
  const c = document.createElement("canvas"); c.width = 64; c.height = 32;
  const g2 = c.getContext("2d"); g2.fillStyle = "#402010"; g2.fillRect(16, 0, 48, 32);
  const image = c.toDataURL("image/png");

  const walls = [];
  const stage = new PIXI.Container(), environment = new PIXI.Container(), ui = new PIXI.Container();
  stage.pivot.set(1000, 750);
  stage.position.set(1200, 950);
  stage.addChild(environment, ui);
  window.canvas = {
    ready: true, stage, environment, interface: ui, masks: {}, visibility: { tokenVision: true }, blur: { enabled: false, strength: 0 },
    lighting: { controlled: [] }, fog: { sprite: null }, tokens: { controlled: [], placeables: [] }, perception: { update: () => {} },
    dimensions: { width: 2400, height: 1900, size: 100, distance: 5, distancePixels: 20, sceneRect: { x: 0, y: 0, width: 2000, height: 1500 }, rect: { x: -200, y: -200, width: 2400, height: 1900 } },
    app: { renderer, ticker: new PIXI.Ticker() },
    effects: { lightSources: new Map() },
    walls: { placeables: walls },
    level: { id: "viewed", elevation: { bottom: 0, top: 20 }, edges: new Map() },
    get edges() { return this.level.edges; },
    colors: { background: { rgb: [0.447, 0.447, 0.447] }, ambientDarkness: { rgb: [0.188, 0.188, 0.188] }, ambientDaylight: { rgb: [0.933, 0.933, 0.933] } },
    scene: {
      grid: { distance: 5, units: "ft" },
      walls: { get: id => walls.find(w => w.document.id === id)?.document, *[Symbol.iterator]() { yield* walls.map(w => w.document); } }
    }
  };
  canvas.scene.levels = [canvas.level];
  await import("/scripts/murals.js");
  const load = path => import(`/scripts/${path}.js`);
  const [list, { wallHeights }, { tintsLight, solidSight }, { copies: images }, { refreshList }] = await Promise.all(["murals/list", "murals/heights", "murals/see-through", "murals/images/copies", "features/mural-list"].map(load));
  const [{ flush, nearDoor }, { pacing, stateOf, stats }, { tick, run }, { syncImageTop }, { regions }, { rigFor }] = await Promise.all(["features/light-masks/index", "features/light-masks/mask", "features/motion", "features/wall-top", "features/glass-view/panes", "features/light-masks/rig"].map(load));
  const eyeShadow = await eyeShadowParts();
  // The sections step the module by hand. Each step here starts as a frame does, with the list of murals brought up to date.
  const inFrame = step => (...args) => { refreshList(); return step(...args); };
  const M = {
    imageSrc: list.imageSrc, previewMural: list.previewMural, wallHeights, tintsLight, solidSight, rigFor, images, nearDoor, pacing, stateOf, stats, tick, run, syncImageTop,
    flush: inFrame(flush), currentMurals: inFrame(list.current), glassRegions: inFrame(() => regions(eyeShadow)),
    eyeShadow: { ...eyeShadow, update: inFrame(eyeShadow.update) }
  };
  const G = await import("/test/support/core.js");
  Hooks.callAll("init");
  Hooks.callAll("setup");
  // Each change drawn at once (the cost guard's pacing is tested on its own below).
  M.pacing.on = false;

  const wallDoc = (id, c, flags) => wallDocument({ id, c, light: 20, flags });
  const mural = wallDoc("w1", [300, 500, 700, 500], { "penumbra-wall-murals": { mural: { image, sight: "wall", thickness: 0 } }, "wall-profile": { bottom: 0, top: 10 } });
  addWall(walls, mural);
  Hooks.callAll("canvasReady");

  const P = window.__PointLightSource;
  const lights = canvas.effects.lightSources;
  const make = (id, data, object = null, Cls = P) => {
    const s = new Cls({ sourceId: id });
    s.object = object;
    s.initialize({ x: 0, y: 0, bright: 0, dim: 0, elevation: 0, ...data });
    s.draw();
    lights.set(id, s);
    return s;
  };
  const lamp = make("lamp", { x: 500, y: 300, dim: 800, elevation: 15 }, { document: { documentName: "AmbientLight", elevation: 15 } });
  // Wait for the image, then draw what's queued.
  await Promise.all([...M.images.values()].map(e => e.promise));
  M.flush();
  // Read the mask where the shadow is and isn't.
  const at = (s, x, y) => {
    const t = M.stateOf(s), L = t.layout, px = renderer.extract.pixels(t.rt);
    const i = Math.floor((x - L.rect[0]) / L.texel), j = Math.floor((y - L.rect[1]) / L.texel);
    if (i < 0 || j < 0 || i >= L.tw || j >= L.th) return [255, 255, 255];
    return [...px.slice((j * L.tw + i) * 4, (j * L.tw + i) * 4 + 3)];
  };
  // Each flush draws within a 4 ms budget: flush until every light is drawn.
  const flushAll = () => { for (let i = 0; i < 12; i++) M.flush(); };
  return { M, G, out, check, renderer, image, walls, wallDoc, mural, P, lights, make, lamp, at, flushAll };
}

// Records what the module asks of perception, for the sections about sight.
export function startSight() {
  const perceived = [];
  foundry.canvas.geometry = { edges: { Edge: class { constructor(a, b, o = {}) { Object.assign(this, { a, b, ...o }); } } } };
  canvas.perception = { update: o => perceived.push(o) };
  return { edges: canvas.edges, perceived };
}
