import { drawScaled } from "../../../../scripts/host/picture.js";
import { check } from "./lab.js";

/** A slanted bar, far larger than the copy the module draws of it. */
function slantedBar() {
  const canvas = Object.assign(document.createElement("canvas"), { width: 2048, height: 1024 }), context = canvas.getContext("2d");
  context.translate(1024, 512);
  context.rotate(0.05);
  context.fillRect(-1200, -40, 2400, 80);
  return canvas;
}

/** Where the bar's top edge crosses each column, at an alpha of one half: [x, y]. */
function topEdge(canvas) {
  const { width, height } = canvas, { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
  const alpha = (x, y) => data[(y * width + x) * 4 + 3] / 255;
  return Array.from({ length: width - 16 }, (_, i) => {
    const x = i + 8;
    let y = 0;
    while (y < height - 1 && alpha(x, y) < 0.5) y++;
    return [x, y - 1 + (0.5 - alpha(x, y - 1)) / Math.max(1e-3, alpha(x, y) - alpha(x, y - 1))];
  });
}

/** The furthest any point lies from the straight line that fits them best. */
function offLine(points) {
  const mean = axis => points.reduce((sum, point) => sum + point[axis], 0) / points.length, mx = mean(0), my = mean(1);
  const slope = points.reduce((sum, [x, y]) => sum + (x - mx) * (y - my), 0) / points.reduce((sum, [x]) => sum + (x - mx) ** 2, 0);
  return Math.max(...points.map(([x, y]) => Math.abs(y - my - slope * (x - mx))));
}

export function checkScaledPicture() {
  const scaled = drawScaled(slantedBar(), 256, 128), off = offLine(topEdge(scaled));
  check("drawScaled: the size asked for", scaled.width === 256 && scaled.height === 128);
  check("drawScaled: a slanted edge stays within a fifth of a texel of a straight line", off < 0.2, off.toFixed(3));
}
