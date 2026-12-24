import { paneTint } from "../../core/look/look.js";
import { castBottom, castTop } from "../../core/shadow/mural.js";
import { paneSpans } from "../../core/sight/runs.js";
import { throughRegion } from "../../core/sight/through-glass.js";
import { drawsDoorGlass } from "../../host/slow-doors.js";
import { isDoor } from "../../murals/doors/pieces.js";
import { current } from "../../murals/list.js";
import { sightOf } from "../../murals/sight-line.js";
import { eyePoint, viewer } from "../../murals/viewers.js";

/** The viewer's eye in world px, or null with no viewer. */
export function eyeNow() {
  const token = viewer();
  return token && eyePoint(token);
}

const isTinted = ({ tintR, tintG, tintB }) => tintR < 0.999 || tintG < 0.999 || tintB < 0.999;

/** The solid wall round a doorway has no pane, and Slow Doors may draw its own doors' glass. */
const isPane = ({ mural, doc }, doorGlassDrawn) => !mural.solid && (isTinted(mural.look) || mural.look.frost > 0) && !(doorGlassDrawn && isDoor(doc));

/**
 * The stretches of a pane to draw, as shares along it: the see-through ones at eye level where sight comes from the image.
 * While the eye shadow covers the wall, the whole pane: the eye sees floor through the glass above and below eye level too.
 */
function spansOf({ doc }, eyeShadow) {
  const sight = eyeShadow.covers(doc) ? null : sightOf(doc);
  return sight ? paneSpans(sight.runs) : [[0, 1]];
}

/** The panes now, heights in px: murals with a Tint or Frost. */
function panes(eyeShadow) {
  const doorGlassDrawn = drawsDoorGlass();
  return current().filter(entry => isPane(entry, doorGlassDrawn)).flatMap(entry => {
    const { id, doc, mural: m } = entry, { frost } = m.look;
    // The eye shadow's overlay already tints this view: only Frost is left to draw.
    const tinted = eyeShadow.tintsView(doc);
    if (tinted && !(frost > 0)) return [];
    const at = t => [m.ax + (m.bx - m.ax) * t, m.ay + (m.by - m.ay) * t];
    return spansOf(entry, eyeShadow).map(([from, to]) => ({
      id, segment: [...at(from), ...at(to)], tint: tinted ? [1, 1, 1] : paneTint(m.look), frost, bottom: castBottom(m), top: castTop(m)
    }));
  });
}

/** The floor seen through each pane, as convex quads (world px). `reach`: how far past a pane. */
export function regions(eyeShadow, eye = eyeNow(), reach = 4000) {
  if (!eye) return [];
  return panes(eyeShadow).map(pane => ({ ...pane, points: throughRegion(eye, pane.segment, pane, reach) })).filter(({ points }) => points);
}
