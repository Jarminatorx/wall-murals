import { describe } from "vitest";
import { motionsOf } from "../../../scripts/murals/motion.js";
import { check } from "../../support/checks.js";
import * as G from "../../support/core.js";
import { mural, near } from "../../support/shapes.js";

/** The lean at `now` ms since the sway's own start. */
const swayOffset = (m, now) => G.swayAt(m, new G.MotionClock({}).swings(G.swayPace(m), now));

describe("sway", () => {
  let worst = 0, seen = new Set();
  for (let t = 0; t < 20000; t += 37) { const o = swayOffset({ amount: 2, speed: 1 / 3, gust: 1 }, t); worst = Math.max(worst, Math.abs(o)); seen.add(o.toFixed(2)); }
  check("sway: never past its amount", worst <= 2 + 1e-9 && worst > 1, worst);
  check("sway: moves", seen.size > 50);
  check("sway: amount 0 is still", swayOffset({ amount: 0, speed: 1 / 3 }, 1234) === 0 && !G.swaying({ amount: 0 }) && !G.swaying(null) && G.swaying({ amount: 0.5 }));
  check("sway: steady swing at gust 0 is a sine of its speed", near(swayOffset({ amount: 1, speed: 0.25, gust: 0, epoch: 0 }, 1000), 1, 1e-9));
  check("sway: phase puts neighbours out of step", G.phaseOf("a") !== G.phaseOf("b") && G.phaseOf("a") === G.phaseOf("a"));
  check("sway: motionsOf as Penumbra's (defaults filled)", JSON.stringify(motionsOf({ flags: { "wall-murals": { motion: { sway: { amount: 3 } } } } })) === JSON.stringify({ sway: { amount: 3, speed: 0.25, gust: 0.5 } }));
  check("sway: a speed saved with no amount stays still", !G.swaying(motionsOf({ flags: { "wall-murals": { motion: { sway: { speed: 2 } } } } }).sway));
  const clock = new G.MotionClock({}), at = (speed, now) => clock.swings({ speed, epoch: 0 }, now), before = at(0.25, 1e12);
  check("sway: a new speed carries on from where it is", near(at(3, 1e12), before) && near(at(3, 1e12 + 500), before + 1.5) && near(at(1, 1e12 + 1000), before + 3) && near(at(1, 1e12 + 2000), before + 4));
  check("sway: faster with a higher speed (a quarter swing in 0.5 s at speed 0.5)", near(swayOffset({ amount: 1, speed: 0.5, gust: 0, epoch: 0 }, 500), 1, 1e-9));
  const L = G.lookFrom({});
  check("sway: the foot stays, the top leans", JSON.stringify(G.imageUv(L, 0.5, 1, 0.1)) === "[0.5,1]" && near(G.imageUv(L, 0.5, 0, 0.1)[0], 0.4));
  const m1 = mural({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 300, thickness: 20 });
  check("steps: capped by Quality", G.steps(m1, L, 1, 400, 4000, 512, 512, 6) === 6);
});
