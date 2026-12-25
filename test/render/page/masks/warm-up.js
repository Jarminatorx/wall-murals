import { warmUp } from "../../../../scripts/murals/painter/warm-up.js";
import { check, renderer } from "./lab.js";

const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
const pending = warm => warm.ms === null && !warm.error;

export async function checkWarmUp() {
  const start = performance.now(), warm = warmUp(renderer), took = performance.now() - start;
  check("warmUp: starts without error, returns at once (no compile waited on)", warm.started && !warm.error && took < 500, JSON.stringify({ ...warm, took }));
  if (warm.how === "parallel") {
    for (let i = 0; i < 300 && pending(warm); i++) await nextFrame();
    check("warmUp: the browser finishes it in the background", warm.ms !== null && !warm.error, JSON.stringify(warm));
  }
  check("warmUp: once only", warmUp(renderer) === warm);
}
