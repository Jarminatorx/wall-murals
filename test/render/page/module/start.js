// The module started on a scene with one mural (w1) and one lamp, its first mask drawn.
export async function start() {
  const out = { checks: [], shots: {} };
  const check = (name, ok, detail = "") => out.checks.push({ name, ok: !!ok, detail: String(detail) });
  const renderer = new PIXI.Renderer({ width: 64, height: 64 });
  // An image: opaque except a transparent left quarter.
  const c = document.createElement("canvas"); c.width = 64; c.height = 32;
  const g2 = c.getContext("2d"); g2.fillStyle = "#402010"; g2.fillRect(16, 0, 48, 32);
  const image = c.toDataURL("image/png");

  const walls = [];
  window.canvas = {
    dimensions: { size: 100, distance: 5, distancePixels: 20, sceneRect: { x: 0, y: 0, width: 2000, height: 1500 }, rect: { x: -200, y: -200, width: 2400, height: 1900 } },
    app: { renderer, ticker: new PIXI.Ticker() },
    effects: { lightSources: new Map() },
    walls: { placeables: walls },
    level: null,
    colors: { background: { rgb: [0.447, 0.447, 0.447] }, ambientDarkness: { rgb: [0.188, 0.188, 0.188] }, ambientDaylight: { rgb: [0.933, 0.933, 0.933] } },
    scene: { grid: { distance: 5, units: "ft" } }
  };
  const M = await import("/scripts/murals.js");
  const G = await import("/scripts/mural-geometry.js");
  Hooks.callAll("init");
  Hooks.callAll("setup");
  // Each change drawn at once (the cost guard's pacing is tested on its own below).
  M._test.pacing.on = false;

  const wallDoc = (id, c, flags) => ({ id, c, light: 20, flags });
  const mural = wallDoc("w1", [300, 500, 700, 500], { "penumbra-wall-murals": { mural: { image, thickness: 0 } }, "wall-profile": { bottom: 0, top: 10 } });
  walls.push({ document: mural });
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
  await Promise.all([...M._test.images.values()].map(e => e.promise));
  M.flush();
  // Read the mask where the shadow is and isn't.
  const at = (s, x, y) => {
    const t = M._test.stateOf(s), L = t.layout, px = renderer.extract.pixels(t.rt);
    const i = Math.floor((x - L.rect[0]) / L.texel), j = Math.floor((y - L.rect[1]) / L.texel);
    if (i < 0 || j < 0 || i >= L.tw || j >= L.th) return [255, 255, 255];
    return [...px.slice((j * L.tw + i) * 4, (j * L.tw + i) * 4 + 3)];
  };
  // Each flush draws within a 4 ms budget: flush until every light is drawn.
  const flushAll = () => { for (let i = 0; i < 12; i++) M.flush(); };
  return { M, G, out, check, renderer, image, walls, wallDoc, mural, P, lights, make, lamp, at, flushAll };
}

// v14-like edges, perception and tokens, for the sections about sight.
export function startSight(walls) {
  const edges = new Map(), perceived = [];
  foundry.canvas.geometry = { edges: { Edge: class { constructor(a, b, o = {}) { Object.assign(this, { a, b, ...o }); } } } };
  canvas.edges = edges;
  canvas.perception = { update: o => perceived.push(o) };
  canvas.tokens = { controlled: [], placeables: [] };
  canvas.scene.walls = { get: id => walls.find(w => w.document.id === id)?.document, *[Symbol.iterator]() { yield* walls.map(w => w.document); } };
  return { edges, perceived };
}
