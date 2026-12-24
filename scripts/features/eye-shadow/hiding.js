import { pixelReader } from "../../core/image-copies/panes.js";
import { errorOnce } from "../../core/report.js";
import { crossesPane, eyeSees } from "../../core/sight/eye-rays.js";
import { gridDistance, gridSize, pxPerUnit } from "../../host/canvas.js";
import { tokenHeight, wallBounds } from "../../host/heights.js";
import { frostHides } from "../../host/settings.js";
import { wrapPath } from "../../host/wrap.js";
import { pixelsFor } from "../../murals/images/copies.js";
import { seenFrom, sightMurals } from "./casters.js";
import { active, eyeRigs, eyeSizeAt, leanRig, losReaches } from "./eyes.js";
import { clock, stats } from "./instruments.js";
import { seenCut } from "./paint.js";

/** The murals sight may cross, each with its reader; empty while an image loads, when Foundry's answer stands. */
function readableMurals(except = null) {
  const murals = sightMurals().filter(({ e }) => e.wall !== except).map(({ e, src }) => ({ e, pixels: pixelsFor(src) }));
  return murals.every(({ pixels }) => pixels) ? murals.map(({ e, pixels }) => ({ e, read: pixelReader(pixels) })) : [];
}

function panesFor(er, murals) {
  const rig = leanRig(er);
  return murals.map(({ e, read }) => ({ m: seenFrom(e, rig), read, eye: rig, r: eyeSizeAt(er.token.vision, e.doc) / 2 }));
}

/**
 * Whether murals block every line from the eyes to the points `pointsFor(eye)` gives. Only eyes whose line of sight reaches
 * `centre` count; with none, Foundry decides. `veiled(eye, point)` says that a line is blocked whatever the pictures let by.
 */
function hiddenBy(murals, eyes, centre, pointsFor, veiled = () => false) {
  if (!murals.length) return false;
  const reaching = eyes.filter(er => losReaches(er, centre)), cut = seenCut();
  return reaching.length > 0 && reaching.every(er => {
    const { eye } = er, panes = panesFor(er, murals);
    return pointsFor(eye).every(p => veiled(eye, p) || eyeSees(eye.z, p, panes, cut) < cut);
  });
}

/** Whether murals hide the token's feet, middle and eye, at its centre and either side. */
export function hidesToken(token) {
  const eyes = active() ? eyeRigs() : [];
  if (!eyes.length || eyes.some(er => er.token === token)) return false;
  const { document: doc, center } = token, k = pxPerUnit(), feet = doc.elevation * k, height = tokenHeight(doc) * k, side = doc.width * gridSize() / 3;
  const murals = readableMurals(), threshold = frostHides();
  // A line through a mural frosted past the world's threshold doesn't see the token.
  const frosted = threshold < 1 ? murals.map(({ e }) => e.mural).filter(({ look }) => look.frost > threshold) : [];
  return hiddenBy(murals, eyes, center, eye => {
    const dx = center.x - eye.x, dy = center.y - eye.y, d = Math.hypot(dx, dy) || 1;
    return [0, -side, side].flatMap(o => [0.05, 0.5, 1].map(f => ({ x: center.x - dy / d * o, y: center.y + dx / d * o, z: feet + f * height })));
  }, (eye, p) => frosted.some(m => crossesPane(m, eye, p)));
}

/**
 * Foundry shows a door's icon when its flat sight reaches the door, and that sight passes murals. Murals on the door's own
 * wall don't count, since the icon sits on them.
 */
function hidesDoor(wallDoc, { x, y }) {
  if (!active()) return false;
  const own = wallBounds(wallDoc), top = Number.isFinite(own.top) ? own.top : own.bottom + 2 * gridDistance();
  const points = [0.05, 0.5, 0.95].map(f => ({ x, y, z: (own.bottom + f * (top - own.bottom)) * pxPerUnit() }));
  return hiddenBy(readableMurals(wallDoc.id), eyeRigs(), { x, y }, () => points);
}

const isToken = object => object?.document?.documentName === "Token";

/** `object`: what Foundry tests. A DoorControl has a wall and no document of its own. */
function hides(object, point) {
  try {
    if (isToken(object)) {
      const hidden = hidesToken(object);
      if (hidden) stats.tokensHidden++;
      return hidden;
    }
    const hidden = !!object?.wall?.document && hidesDoor(object.wall.document, point);
    if (hidden) stats.doorsHidden++;
    return hidden;
  } catch (err) {
    errorOnce("eye-shadow.hides", "a token or door icon in a mural's shadow may stay visible", err);
    return false;
  }
}

export function installHiding() {
  wrapPath("foundry.canvas.groups.CanvasVisibility.prototype.testVisibility", function (wrapped, point, options, ...rest) {
    const start = clock.on ? performance.now() : 0;
    const seen = wrapped(point, options, ...rest);
    const asked = clock.on ? performance.now() : 0;
    const shown = seen && !hides(options?.object, point);
    if (clock.on) {
      const { visibility } = clock;
      visibility.calls++;
      visibility.foundry += asked - start;
      if (seen && isToken(options?.object)) {
        visibility.tokenCalls++;
        visibility.ours += performance.now() - asked;
      }
    }
    return shown;
  }, "tokens and door icons in a mural's shadow stay visible");
}
