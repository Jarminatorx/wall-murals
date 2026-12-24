// The lines over the wall. `q` is canvas px per display px, so a line keeps its weight at any card size.

const WALL_LINE = "rgba(255,255,255,0.9)";
const DOORWAY_LINE = "rgba(255,216,74,0.9)";
const EYE_LINE = "rgba(255,255,255,0.9)";
const GUIDE_LINES = Object.freeze({ x: "#34d3ff", y: "#ff7ad9" });
const SIGHT_LINES = Object.freeze({ open: "#3ddc84", limited: "#f5b400", block: "#ff4d4d" });

function line(g, x0, y0, x1, y1) {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
}

function styled(g, { width, dash = [] }, draw) {
  g.save();
  g.lineWidth = width;
  g.setLineDash(dash);
  draw();
  g.restore();
}

export function outline(g, { x, y, w, h, b0, bandShare }, band, q) {
  const off = 2.5 * q;
  styled(g, { width: q, dash: [4 * q, 3 * q] }, () => {
    g.strokeStyle = WALL_LINE;
    g.strokeRect(x - off, y - off, w + 2 * off, h + 2 * off);
    if (!band) return;
    g.strokeStyle = DOORWAY_LINE;
    g.strokeRect(x + 0.5 * q, y + Math.round(b0 * h) + 0.5 * q, w - q, Math.round(bandShare * h) - q);
  });
}

function sightRuns(g, { x, y, w, h }, { runs, v }, q) {
  const at = y + Math.round(v * (h - 1)) + 0.5;
  styled(g, { width: 2 * q }, () => {
    for (const { from, to, kind } of runs) {
      g.strokeStyle = SIGHT_LINES[kind];
      line(g, x + from * w, at, x + to * w, at);
    }
  });
  return at;
}

/** A dashed line at the eyes' height, held inside the card: green where eyes past the wall's edge see over it. */
function eyeHeight(g, { x, y, w, h, H }, { v, eyeOnly }, q) {
  const at = Math.min(H - 1.5, Math.max(1.5, Math.round(y + v * (h - 1)) + 0.5));
  styled(g, { width: 2 * q, dash: [6 * q, 4 * q] }, () => {
    g.strokeStyle = eyeOnly ? EYE_LINE : SIGHT_LINES.open;
    line(g, x, at, x + w, at);
  });
  return at;
}

/** Draws where the eyes cross the wall, and returns that row in canvas px. */
export function eyeLine(g, layout, sight, q) {
  const crosses = sight.runs.length > 0 && sight.v >= 0 && sight.v <= 1;
  return (crosses ? sightRuns : eyeHeight)(g, layout, sight, q);
}

/** `guides`: { axis, at }, `at` a share of the wall from its start or its top. */
export function snapGuides(g, { x, y, w, h, W, H }, guides, q) {
  styled(g, { width: q, dash: [5 * q, 3 * q] }, () => {
    for (const { axis, at } of guides) {
      g.strokeStyle = GUIDE_LINES[axis];
      if (axis === "x") {
        const across = Math.round(x + at * w) + 0.5;
        line(g, across, 0, across, H);
      } else {
        const down = Math.round(y + at * h) + 0.5;
        line(g, 0, down, W, down);
      }
    }
  });
}
