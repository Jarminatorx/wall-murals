import { describe } from "vitest";
import { check } from "../../../support/checks.js";
import * as G from "../../../support/core.js";
import { near } from "../../../support/shapes.js";

describe("rotation and motion", () => {
  // rotation, about the image's middle, keeping its shape on a wall that isn't square.
  const L2 = G.placeLook(G.lookFrom({ scaleX: 0.25, scaleY: 0.5, rotation: 90 }), 2, 1);
  check("rotation 0: as before", JSON.stringify(G.imageQ(G.lookFrom({}), 0.3, 0.7)) === JSON.stringify([0.3, 0.7].map(v => +(v).toFixed(15))) || near(G.imageQ(G.lookFrom({}), 0.3, 0.7)[0], 0.3));
  // A 2:1 wall, a square window (Scale 0.25 × 0.5) turned 90°: a point right of the middle on the wall is above
  // the middle of the image (clockwise turn), the same distance in the wall's own units.
  const qr = G.imageQ(L2, 0.5 + 0.0625, 0.5);
  check("rotation 90°: right of the middle on the wall is up the image, its shape kept", near(qr[0], 0.5) && near(qr[1], 0.25), qr);
  check("rotation: the middle stays put", G.imageQ(L2, 0.5, 0.5).every(v => near(v, 0.5)));
  // Spin and Drift, as Penumbra's gobos.
  const base = G.lookFrom({ tile: "repeat", scaleX: 0.25, scaleY: 0.5, spin: 30, drift: 1, driftAngle: 0 });
  const at2 = G.animatedLook(base, 2, { lenPx: 400, heightPx: 100, grid: 100 });
  check("spin: 30°/s turns it 60° in 2 s", near(at2.rotation, 60));
  check("drift: 1 square/s along the image, wrapped to one copy (100 px wide on a 400 px wall)", near(at2.offsetX, (200 % 100) / 400) && near(at2.offsetY, 0) && near(G.animatedLook(base, 0.5, { lenPx: 400, heightPx: 100, grid: 100 }).offsetX, 50 / 400));
  check("drift: only when it tiles", G.animatedLook({ ...base, tile: "off", spin: 0 }, 2, { lenPx: 400, heightPx: 100 }) .offsetX === 0);
  // Pulse scales the image about its middle; mirror tiles flip every other copy.
  const pl = G.animatedLook(G.lookFrom({ pulse: 0.2, pulseSpeed: 1 }), 0.25, { lenPx: 400, heightPx: 100, grid: 100 });
  check("pulse: a quarter beat in, the image 20 % bigger", near(pl.scaleX, 1.2) && near(pl.scaleY, 1.2), `${pl.scaleX}`);
  const mir = G.lookFrom({ tile: "mirror", scaleX: 0.5 });
  check("mirror: the second copy flipped (seamless)", near(G.imageUv(mir, 0.8, 0.5)[0], 0.9) && near(G.imageUv(G.lookFrom({ tile: "repeat", scaleX: 0.5 }), 0.8, 0.5)[0], 0.1), G.imageUv(mir, 0.8, 0.5));
  const sw = G.animatedLook(G.lookFrom({ swirl: 90, swirlRadius: 1 }), 0, { lenPx: 400, heightPx: 100, grid: 100 });
  check("swirl: still, its warp's uniforms set, centred on the image's middle", !!sw.fx && near(sw.fx.C[0], 0.5) && near(sw.fx.C[1], 0.5) && near(sw.fx.A[0], Math.PI / 2));
  const swo = G.animatedLook(G.lookFrom({ swirl: 90, offsetX: 0.25, tile: "repeat", scaleX: 0.25, spin: 45 }), 1, { lenPx: 400, heightPx: 100, grid: 100 });
  check("swirl: on the still image's middle as Spin turns it", G.imageQ(swo, 0.75, 0.5).every((v, i) => near(v, swo.fx.C[i])));
  // Swirl speed turns the vortex (two readings, crossfaded); paused, the swirl as it stands.
  const spd = G.lookFrom({ swirl: 30, swirlRadius: 1, swirlSpeed: 60 }), sArgs = { lenPx: 400, heightPx: 400, grid: 100 };   // Swirl speed needs Swirl
  const rd = (t, still = false) => { const L = G.animatedLook(spd, t, sArgs, { still }); return G.imageRead(L, 0.6, 0.5, 0, L.fx); };
  const r0 = rd(0, true), r1 = rd(0.25), r2 = rd(0.75), r00 = G.imageRead(G.animatedLook(G.lookFrom({ swirl: 30, swirlRadius: 1 }), 0, sArgs, { still: true }), 0.6, 0.5, 0, G.animatedLook(G.lookFrom({ swirl: 30, swirlRadius: 1 }), 0, sArgs, { still: true }).fx);
  check("swirl speed: paused, one reading, the swirl as it stands", !r0.uv2 && near(r0.uv[0], r00.uv[0]) && near(r0.uv[1], r00.uv[1]), [r0, r00]);
  check("swirl speed: playing, the point near the middle reads a turned spot", r1.uv2 && Math.hypot(r1.uv[0] - 0.6, r1.uv[1] - 0.5) > 0.01, r1);
  check("swirl speed: it keeps turning (another spot later)", (r2.uv2 ? Math.hypot(r2.uv2[0] - r1.uv2[0], r2.uv2[1] - r1.uv2[1]) : 1) > 0.005 || Math.hypot(r2.uv[0] - r1.uv[0], r2.uv[1] - r1.uv[1]) > 0.005, [r1, r2]);
  check("drift: down the image at 90°", near(G.animatedLook({ ...base, spin: 0, driftAngle: 90 }, 0.2, { lenPx: 400, heightPx: 100, grid: 100 }).offsetY, 20 / 100));
  check("still: the look as it is", G.animatedLook(G.lookFrom({}), 5, { lenPx: 400, heightPx: 100 }) !== undefined);
});

describe("a wall's motion clock", () => {
  const surface = { lenPx: 400, heightPx: 400, grid: 100 };
  let now = 0;
  const clockFrom = seed => { now = 0; return new G.MotionClock({ seed, time: () => now }); };
  const moved = (clock, more, ms) => { now += ms; return G.animatedLook(G.lookFrom(more), clock, surface); };

  const spin = clockFrom(0);
  moved(spin, {}, 0);
  check("spin: starts from the image as placed, however long it stood still", near(moved(spin, { spin: 45 }, 7654).rotation, 0));
  check("spin: turns at its speed", near(moved(spin, { spin: 45 }, 1000).rotation, 45));
  const drag = [40, 20, 5, 1, -5].map(speed => moved(spin, { spin: speed }, 0).rotation);
  check("spin: a drag over the speeds turns nothing", drag.every(angle => near(angle, 45)), drag);
  check("spin: and carries on from there", near(moved(spin, { spin: 10 }, 0).rotation, 45) && near(moved(spin, { spin: 10 }, 1000).rotation, 55));
  check("spin: off, back to the image as placed", near(moved(spin, { spin: 0 }, 500).rotation ?? 0, 0) && near(moved(spin, { spin: 45 }, 3000).rotation, 0));
  check("a wall that loads moving keeps its own phase", near(moved(clockFrom(3), { spin: 10 }, 0).rotation, 30));

  const drift = clockFrom(0), tiled = { tile: "repeat", scaleX: 0.25 };
  moved(drift, { ...tiled, drift: 0.5 }, 0);
  const slid = moved(drift, { ...tiled, drift: 0.5 }, 1000).offsetX;
  check("drift: a new speed or direction carries on", near(slid, 50 / 400) && near(moved(drift, { ...tiled, drift: 3 }, 0).offsetX, slid) && near(moved(drift, { ...tiled, drift: 3, driftAngle: 90 }, 0).offsetX, slid));
  const pulse = clockFrom(0);
  moved(pulse, { pulse: 0.5, pulseSpeed: 0.5 }, 0);
  const grown = moved(pulse, { pulse: 0.5, pulseSpeed: 0.5 }, 300).scaleX;
  check("pulse: a new speed carries on", grown > 1.1 && near(moved(pulse, { pulse: 0.5, pulseSpeed: 2 }, 0).scaleX, grown));
  const vortex = clockFrom(0), swirl = { swirl: 30, swirlRadius: 1 };
  moved(vortex, { ...swirl, swirlSpeed: 20 }, 0);
  const shares = [20, 60, -60].map((speed, i) => moved(vortex, { ...swirl, swirlSpeed: speed }, i ? 0 : 2000).fx.D[2]);
  check("swirl speed: a new speed carries on", shares.every(share => near(share, shares[0])), shares);
});

describe("motions that run for a minute", () => {
  // The largest step between two frames: a loop that jumps would stand out.
  const surface = { lenPx: 400, heightPx: 400, grid: 100 }, TAU = 2 * Math.PI;
  const readAt = (look, t, u, v) => { const moved = G.animatedLook(look, t, surface), { uv } = G.imageRead(moved, u, v, 0, moved.fx); return uv.flatMap(x => [Math.cos(TAU * x), Math.sin(TAU * x)]); };
  function largestStep(look) {
    let largest = 0;
    for (const [u, v] of [[0.5, 0.5], [0.37, 0.61], [0.2, 0.45]]) {
      let was = readAt(look, 0, u, v);
      for (let frame = 1; frame <= 3600; frame++) {
        const is = readAt(look, frame / 60, u, v);
        largest = Math.max(largest, ...is.map((value, i) => Math.abs(value - was[i])));
        was = is;
      }
    }
    return largest;
  }
  for (const [name, look, most] of [
    ["ripple", { ripple: 1 }, 0.01], ["ripple one way", { ripple: 1, rippleAngle: 30 }, 0.01], ["spin", { spin: 45 }, 0.06],
    ["drift", { tile: "repeat", scaleX: 0.25, drift: 0.5 }, 0.08], ["drift, mirrored", { tile: "mirror", scaleX: 0.25, drift: 0.5, driftAngle: 30 }, 0.08], ["pulse", { pulse: 0.4 }, 0.06]
  ]) {
    const largest = largestStep(G.lookFrom(look));
    check(`${name}: no jump where it loops`, largest > 0 && largest < most, largest);
  }
});
