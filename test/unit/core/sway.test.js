import { describe } from "vitest";
import { motionsOf } from "../../../scripts/murals/motion.js";
import { check } from "../../support/checks.js";
import * as G from "../../support/core.js";
import { mural, near } from "../../support/shapes.js";

describe("sway", () => {
  let worst = 0, seen = new Set();
  for (let t = 0; t < 20000; t += 37) { const o = G.swayOffset({ amount: 2, period: 3, gust: 1 }, t); worst = Math.max(worst, Math.abs(o)); seen.add(o.toFixed(2)); }
  check("sway: never past its amount", worst <= 2 + 1e-9 && worst > 1, worst);
  check("sway: moves", seen.size > 50);
  check("sway: amount 0 is still", G.swayOffset({ amount: 0, period: 3 }, 1234) === 0 && !G.swaying({ amount: 0 }) && !G.swaying(null) && G.swaying({ amount: 0.5 }));
  check("sway: steady swing at gust 0 is a sine of its period", near(G.swayOffset({ amount: 1, period: 4, gust: 0, epoch: 0 }, 1000), 1, 1e-9));
  check("sway: phase puts neighbours out of step", G.phaseOf("a") !== G.phaseOf("b") && G.phaseOf("a") === G.phaseOf("a"));
  check("sway: motionsOf as Penumbra's (defaults filled)", JSON.stringify(motionsOf({ flags: { "penumbra-wall-murals": { motion: { sway: { amount: 3 } } } } })) === JSON.stringify({ sway: { amount: 3, speed: 0.25, gust: 0.5 } }));
  check("sway: Speed (higher is faster); an older Period still read", near(G.withSpeed({ amount: 1, period: 4 }).speed, 0.25) && G.withSpeed({ speed: 2 }).speed === 2 && near(G.swayOffset({ amount: 1, speed: 0.25, gust: 0, epoch: 0 }, 1000), G.swayOffset({ amount: 1, period: 4, gust: 0, epoch: 0 }, 1000), 1e-12));
  check("sway: faster with a higher speed (a quarter swing in 0.5 s at speed 0.5)", near(G.swayOffset({ amount: 1, speed: 0.5, gust: 0, epoch: 0 }, 500), 1, 1e-9));
  const L = G.lookFrom({});
  check("sway: the foot stays, the top leans", JSON.stringify(G.imageUv(L, 0.5, 1, 0.1)) === "[0.5,1]" && near(G.imageUv(L, 0.5, 0, 0.1)[0], 0.4));
  const m1 = mural({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 300, thickness: 20 });
  check("steps: capped by Quality", G.steps(m1, L, 1, 400, 4000, 512, 512, 6) === 6);
});
