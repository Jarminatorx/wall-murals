import { footprint, pointRig } from "../../../support/core.js";
import { clearsTo } from "../../../../scripts/host/gpu.js";
import { MuralPainter } from "../../../../scripts/murals/painter/index.js";
import { solidItems, softOutline } from "../../../../scripts/features/eye-shadow/passes.js";
import { check, muralAlong, renderer, wholeLayout } from "./lab.js";
import { bufferTexture, stencil } from "./pictures.js";

const target = ({ tw, th }) => PIXI.RenderTexture.create({ width: tw, height: th, resolution: 1 });

/**
 * A viewer above a wall whose picture is solid on its left half and clear on its right, as in the guided test's 6g. The
 * wall's top lands at y −100, so the outline ends there.
 */
export function checkOutline() {
  const painter = new MuralPainter(renderer), layout = wholeLayout([-300, -300, 1240, 1240], 2);
  const eye = pointRig({ x: 320, y: 700, z: 400, floor: 0, radius: 20000 }), mural = muralAlong([0, 200, 640, 200]);
  const items = [{ mural, texture: bufferTexture(stencil(64, 8, x => x < 32), PIXI.SCALE_MODES.NEAREST), footprint: footprint(mural, eye) }];
  const [shape, solid, out] = [target(layout), target(layout), target(layout)];
  painter.paint(shape, { layout, rig: eye, items, eye: true });
  painter.paint(solid, { layout, rig: eye, items: solidItems(items), eye: true });
  clearsTo(out, [0, 0, 0, 1]);
  softOutline(out, shape, solid, 4, layout, renderer);
  const pixels = renderer.extract.pixels(out), { rect: [left, top], tw, texel } = layout;
  const down = (x, [y0, y1]) => Array.from({ length: (y1 - y0) / texel }, (_, i) => pixels[(Math.floor((y0 + i * texel - top) / texel) * tw + Math.floor((x - left) / texel)) * 4]);
  const clear = Math.min(...down(600, [-180, 180]));
  check("outline: past the top of a clear part, no dark line", clear > 250, clear);
  const edge = down(100, [-180, -20]);
  check("outline: past the top of a solid part, a soft edge", edge[0] > 250 && edge.at(-1) < 5 && edge.filter(value => value > 25 && value < 230).length >= 5, edge);
  const row = [560, 600, 640].map(x => Math.min(...down(x, [150, 260])));
  check("outline: along the foot of a clear part, no dark line", Math.min(...row) > 250, row);
}
