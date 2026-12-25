import { describe } from "vitest";
import { check } from "../../../support/checks.js";
import * as G from "../../../support/core.js";

describe("the pane map", () => {
  const near3 = (a, b, e = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < e);
  const blue = G.lookFrom({ tint: "#4080ff" }), t = G.paneTint(blue);
  const solid = [0.2, 0.2, 0.2, 1, 1], hole = [0, 0, 0, 0, 1], half = [0.2, 0.2, 0.2, 0.5, 1];
  // None: the colour on a rim (pane 0) doesn't count; the overlay doesn't dim there.
  const rim = [0.1, 0.1, 0.1, 0.5, 0], pane = [0.1, 0.1, 0.1, 0.5, 1];
  check("none: a rim (pane 0) lets light by grey, uncoloured; a pane coloured", near3(G.texelModel(rim, blue).T, [0.5, 0.5, 0.5]) && G.texelModel(pane, blue).T[2] > G.texelModel(pane, blue).T[0] + 0.02);
  check("none: the overlay on a rim is 1 (the eye shadow's crisp edge), on a pane its light", near3(G.texelModel(rim, blue).over, [1, 1, 1]) && near3(G.texelModel(pane, blue).over, G.texelModel(pane, blue).T));
  check("none: Gain 0 on a rim: clear, no dark outline", near3(G.texelModel(rim, G.lookFrom({ alphaGain: 0 })).T, [1, 1, 1]));
  // The pane map: an anti-aliased edge between a hole and a solid is a rim; a flat pane is a pane.
  const w = 8, h = 3, d = new Uint8ClampedArray(w * h * 4);
  const al = [0, 0, 128, 255, 255, 128, 128, 128];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[(y * w + x) * 4 + 3] = al[x];
  const P = G.paneMap(d, w, h);
  check("pane map: the 128 between a hole and a solid is a rim (0), inside a flat 128 run a pane (1)", P[1 * w + 2] === 0 && P[1 * w + 7] === 1, Array.from(P.slice(w, 2 * w)).map(v => v.toFixed(2)).join(" "));
  check("pane map: pixelReader hands it on (the 5th value)", G.pixelReader({ data: d, w, h })(7.5 / w, 0.5)[4] === 1);
  // a pane's edge against the lead is still a pane (no untinted line); the lead takes the pane's colour.
  {
    const w2 = 6, h2 = 1, e = new Uint8ClampedArray(w2 * 4);
    [[200, 0, 0, 180], [200, 0, 0, 180], [0, 0, 0, 255], [0, 0, 0, 255], [0, 0, 0, 255], [0, 0, 0, 255]].forEach((px, i) => e.set(px, i * 4));
    const P2 = G.paneMap(e, w2, h2);
    check("pane map: a pane against the lead stays a pane", P2[1] === 1 && P2[2] === 1, Array.from(P2).join());
    G.bleedColour(e, w2, h2, 2);
    check("bleed: the lead next to a pane takes its colour, 2 texels in; alpha kept; further in unchanged", e[8] === 200 && e[12] === 200 && e[16] === 0 && e[11] === 255, Array.from(e).join());
  }
});
