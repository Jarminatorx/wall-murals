import { describe } from "vitest";
import * as FX from "../../../../node_modules/panel-kit/fx.js";
import { check } from "../../../support/checks.js";
import * as G from "../../../support/core.js";
import { mural, near } from "../../../support/shapes.js";

describe("Tint and Ripple", () => {
  const clear = () => [0, 0, 0, 0], whitePane = () => [1, 1, 1, 0.5];
  const on = G.lookFrom({ tint: "#ff8000" });
  const T = (L, read = whitePane) => G.wallTexel(L, 0.5, 0.5, 0, 0, 0, read);
  check("tint: white (the default) none", T(G.lookFrom({})).every(v => near(v, 0.5)));
  check("tint: the pane's light × the tint", near(T(on)[0], 0.5) && near(T(on)[1], 0.5 * 128 / 255, 1e-3) && near(T(on)[2], 0), T(on).map(v => v.toFixed(3)).join());
  check("tint: not a clear hole", JSON.stringify(T(on, clear)) === "[1,1,1]");
  check("tint: not the solid wall round a doorway", JSON.stringify(G.wallTexel({ ...on, fillOpacity: 1 }, 0.5, 0.5, 0, 0, 0, clear, { solid: true })) === "[0,0,0]");
  // Thick glass deepens at a slant (Beer–Lambert through Thickness): a pale green pane, 1 ft thick, a lamp straight
  // in front vs. one far along the wall.
  const paleRead = () => [0.25, 1, 0.25, 0.3];
  const thick = mural({ ax: 0, ay: 0, bx: 2000, by: 0, bottom: 0, top: 400, thickness: 20 });
  const front = G.transmissionAt(thick, G.pointRig({ x: 1000, y: -200, z: 300, floor: 0, radius: 9000 }), 1000, 100, paleRead);
  const slant = G.transmissionAt(thick, G.pointRig({ x: 100, y: -30, z: 300, floor: 0, radius: 9000 }), 1500, 30, paleRead);
  check("glass: thick glass is deeper at a slant (light crossing more glass)", slant[0] < front[0] - 0.02 && slant[1] < front[1] && near(front[1], 0.7, 0.01), `${front.map(v => v.toFixed(2))} ${slant.map(v => v.toFixed(2))}`);
  // Ripple: moves with time; shimmer between 1 − 0.25·r and 1.
  const args = { lenPx: 300, heightPx: 300, grid: 100 };
  const r1 = G.lookFrom({ ripple: 1, rippleSize: 1, blend: 5 });
  check("ripple: none at 0", G.animatedLook(G.lookFrom({}), 5, args).fx === undefined);
  const at = (L, t, u, v) => G.imageRead(G.animatedLook(L, t, args), u, v, 0, G.animatedLook(L, t, args).fx);
  check("ripple: it moves with time", Math.abs(at(r1, 0, 0.3, 0.4).uv[0] - at(r1, 2, 0.3, 0.4).uv[0]) > 1e-3);
  let lo = 1, hi = 0;
  for (let i = 0; i < 200; i++) { const k = at(r1, 1, i / 200, (i * 7 % 200) / 200).k; lo = Math.min(lo, k); hi = Math.max(hi, k); }
  // At Ripple tint 1, the crests up to 12% lighter, the troughs as much darker.
  check("ripple: shimmer between 0.88 and 1.12", lo >= 0.88 - 1e-9 && hi <= 1.12 + 1e-9 && hi > 1 && lo < 1 && hi - lo > 0.15, `${lo} ${hi}`);
  // Murals saved before Ripple had a size keep their old waves, a third of the wall high. On a square wall, exactly the
  // old formula (0.02 of the wall, 3 waves up it and 4 along it, 0.12 cycles a second).
  const old = G.lookFrom({ ripple: 0.8 });
  check("ripple: an old mural's waves are a third of the wall high", old.rippleOld && near(G.animatedLook(old, 0, args).fx.A[3], 1) && !G.lookFrom({ ripple: 0.8, blend: 5 }).rippleOld);
  let worst = 0;
  for (const t of [0, 1.7, 5]) for (let i = 0; i < 40; i++) {
    const u = 0.05 + 0.9 * (i * 37 % 40) / 40, v = 0.05 + 0.9 * (i * 13 % 40) / 40, ph = 2 * Math.PI * 0.12 * t, T2 = 2 * Math.PI;
    const du = 0.02 * 0.8 * Math.sin(T2 * 3 * v + ph), dv = 0.02 * 0.8 * Math.sin(T2 * 4 * u - 0.7 * ph);
    const r = at(old, t, u, v);
    worst = Math.max(worst, Math.abs(r.uv[0] - (u + du)), Math.abs(r.uv[1] - (v + dv)));
  }
  check("ripple: an old mural on a square wall bends the image exactly as before Ripple had a size", worst < 1e-6, worst);
  // A stripe image under Ripple: the light pattern bends (a texel near a stripe's edge reads the other side).
  const stripes = (u, v) => (Math.floor(u * 10) % 2 ? [0, 0, 0, 1] : [0, 0, 0, 0]);
  const sl = G.animatedLook(G.lookFrom({ ripple: 1, rippleSize: 1, blend: 5 }), 0, args), flat = G.lookFrom({});
  let differ = 0;
  for (let i = 0; i < 100; i++) if (Math.abs(G.wallTexel(sl, i / 100 + 0.005, 0.37, 0, 0, 0, stripes)[0] - G.wallTexel(flat, i / 100 + 0.005, 0.37, 0, 0, 0, stripes)[0]) > 0.5) differ++;
  check("ripple: it bends the light pattern", differ > 3 && differ < 40, differ);
  check("ripple: not sight (the eye texel reads it flat)", G.wallTexel(sl, 0.305, 0.37, 0, 0, 0, stripes, { eye: true })[0] === G.wallTexel(flat, 0.305, 0.37, 0, 0, 0, stripes, { eye: true })[0]);
  check("fx: the panel kit's motion maths, version 1", FX.FX_VERSION === 1);
});
