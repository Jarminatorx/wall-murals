import { MODULE_ID } from "../../core/ids.js";
import { viewRect, zoom } from "../../host/canvas.js";
import { eyeShadowOn } from "../../host/settings.js";
import { forgetDrawing } from "./drawing.js";
import { active } from "./eyes.js";
import { hidesToken } from "./hiding.js";
import { clock } from "./instruments.js";
import { plan } from "./plan.js";

const rounded = v => Math.round(v * 1000) / 1000;

/** In ms. */
function summary(list) {
  if (!list.length) return null;
  const sorted = [...list].sort((a, b) => a - b), n = sorted.length;
  return { n, mean: rounded(sorted.reduce((a, b) => a + b, 0) / n), p95: rounded(sorted[Math.min(n - 1, Math.floor(n * 0.95))]), max: rounded(sorted[n - 1]) };
}

function onScreenTokens() {
  const [x, y, w, h] = viewRect();
  return canvas.tokens.placeables.filter(({ center: c }) => c.x >= x && c.x <= x + w && c.y >= y && c.y <= y + h);
}

async function runPhase(name, seconds, { force = false, every = 0, sync = false }) {
  const { ticker } = canvas.app, frames = [], visibility = { calls: 0, tokenCalls: 0, foundry: 0, ours: 0 };
  Object.assign(clock, { on: true, force, every, sync, last: 0, update: [], plan: [], paint: [], visibility });
  const start = performance.now();
  let last = start;
  const tick = () => {
    const now = performance.now();
    frames.push(now - last);
    last = now;
  };
  ticker.add(tick);
  await new Promise(resolve => setTimeout(resolve, seconds * 1000));
  ticker.remove(tick);
  clock.on = false;
  const elapsed = performance.now() - start, perFrame = v => rounded(v / Math.max(1, frames.length));
  return {
    name, fps: Math.round(frames.length / elapsed * 10000) / 10, frameMs: summary(frames), updateMs: summary(clock.update), planMs: summary(clock.plan),
    redraws: clock.paint.length, paintMs: summary(clock.paint),
    testVisibility: { perFrame: perFrame(visibility.calls), tokenCallsPerFrame: perFrame(visibility.tokenCalls), foundryMsPerFrame: perFrame(visibility.foundry), oursMsPerFrame: perFrame(visibility.ours) }
  };
}

function averageMs(times, work) {
  const start = performance.now();
  for (let i = 0; i < times; i++) work();
  return (performance.now() - start) / times;
}

function benchTokens(times) {
  const tokens = onScreenTokens();
  return {
    tokens: tokens.length,
    testVisibilityMsPerToken: summary(tokens.map(token => averageMs(times, () => canvas.visibility.testVisibility(token.center, { tolerance: 0, object: token })))),
    hidesTokenMsPerToken: summary(tokens.map(token => averageMs(times, () => hidesToken(token)))),
    note: "testVisibility includes hidesToken (wrapped) for tokens Foundry sees"
  };
}

function machine() {
  const { renderer } = canvas.app, { gl, screen, resolution, view } = renderer, info = gl.getExtension("WEBGL_debug_renderer_info");
  return {
    version: game.modules.get(MODULE_ID).version, at: new Date().toISOString(), gpu: gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
    screen: { width: screen.width, height: screen.height, resolution, canvasPx: [view.width, view.height], zoom: zoom() },
    settings: { maxFPS: game.settings.get("core", "maxFPS"), performanceMode: game.settings.get("core", "performanceMode"), eyeShadow: eyeShadowOn() }
  };
}

/**
 * Times the eye shadow in ms over four phases of `seconds` each: asNow redraws on change, everyFrame each frame, paced each
 * `every` ms, and gpu each frame with gl.finish() round the paint, which counts GPU time and lowers that phase's fps.
 * Then a bench runs Foundry's testVisibility and hidesToken `bench` times on each token on screen.
 */
export async function timeEyeShadow({ seconds = 5, every = 1000 / 30, bench = 50, onPhase } = {}) {
  if (!canvas.ready) return null;
  const drawn = plan(), running = active();
  const mask = drawn?.items ? { murals: drawn.items.length, texels: [drawn.layout.tw, drawn.layout.th], rect: drawn.layout.rect.map(Math.round) } : null;
  if (!running || !mask) console.warn(`${MODULE_ID} | eye shadow timing: not drawing (${!running ? "no viewer, vision mask or setting" : "no mural with Sight from the image in view"}); the numbers are of nothing`);
  const out = { ...machine(), active: running, mask, tokensOnScreen: onScreenTokens().length, phases: [] };
  for (const [name, options] of [["asNow", {}], ["everyFrame", { force: true }], ["paced", { force: true, every }], ["gpu", { force: true, sync: true }]]) {
    onPhase?.(name);
    out.phases.push(await runPhase(name, seconds, options));
  }
  onPhase?.("bench");
  out.bench = benchTokens(bench);
  forgetDrawing();
  console.log(`${MODULE_ID} | eye shadow timing ${JSON.stringify(out)}`);
  return out;
}
