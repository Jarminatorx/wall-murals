import { MODULE_ID } from "../../core/ids.js";
import { failures } from "../../core/report.js";
import { pxPerUnit } from "../../host/canvas.js";
import { doorPiecesOf } from "../../host/slow-doors.js";
import { hookMask, sprites } from "./attach.js";
import { coversDoorSight } from "./doors.js";
import { drawing } from "./drawing.js";
import { eyeRig, eyeRigs, visionMask } from "./eyes.js";
import { stats } from "./instruments.js";
import { plan } from "./plan.js";

const COUNTED = ["maskRenders", "maskWithSprite", "draws"];
const counts = () => Object.fromEntries(COUNTED.map(name => [name, stats[name]]));
const to = digits => v => Math.round(v * 10 ** digits) / 10 ** digits;

let probe = null;   // { id, rows, last, started, counted } while a door is watched

const slowDoorsRow = ({ state, open, live, doorway, pieces }) => ({
  state, open: to(2)(Number(open) || 0), live: !!live, doorway: doorway ?? null,
  pieces: pieces.map(({ segment, u, bottom, top }) => [...segment.map(to(0)), ...(u ?? []), bottom ?? null, top ?? null])
});

/** a, b, u0, u1, bottom and top (scene units), and "solid" for the wall round the doorway. */
const drawnRow = ({ ax, ay, bx, by, u0, u1, bottom, top, solid }) => [...[ax, ay, bx, by].map(to(0)), ...[u0, u1].map(to(2)), ...[bottom, top].map(v => to(1)(v / pxPerUnit())), ...(solid ? ["solid"] : [])];

const eyeRow = ({ eye, rig }) => [to(0)(eye.x), to(0)(eye.y), to(1)(eye.z / pxPerUnit()), to(1)(rig.floor / pxPerUnit())];

/** One frame's row, kept where it differs from the last. */
export function sampleDoor() {
  if (!probe) return;
  const { id } = probe, door = doorPiecesOf(canvas.scene.walls.get(id)), p = plan(), viewer = eyeRig(), now = counts();
  const row = {
    sd: door ? slowDoorsRow(door) : null,
    drawn: (p?.items ?? []).filter(item => item.door && item.wall === id).map(({ mural }) => drawnRow(mural)),
    eye: viewer ? eyeRow(viewer) : null,
    current: !!p?.key && p.key === drawing.key,
    covers: coversDoorSight(id, viewer?.token),
    eyes: eyeRigs().length,
    sprite: !!sprites.mask && sprites.mask.parent === visionMask() && sprites.mask.visible,
    ...Object.fromEntries(COUNTED.map(name => [name, now[name] - probe.counted[name]]))
  };
  probe.counted = now;
  const text = JSON.stringify({ ...row, maskRenders: row.maskRenders > 0, maskWithSprite: row.maskWithSprite === row.maskRenders, draws: row.draws > 0 });
  if (text === probe.last) return;
  probe.last = text;
  probe.rows.push({ ms: to(0)(performance.now() - probe.started), ...row });
}

/** Logs a door while it moves, one row per change: Slow Doors' pieces, the leaves drawn, the cover and the mask's renders. */
export async function probeDoor(wallId, { seconds = 6 } = {}) {
  const own = { id: wallId, rows: [], last: "", started: performance.now(), counted: counts() };
  probe = own;
  hookMask();
  await new Promise(resolve => setTimeout(resolve, seconds * 1000));
  if (probe === own) probe = null;
  const { prerender, edgeRedraws, reattached } = stats;
  const out = { wall: wallId, rows: own.rows, stats: { prerender, edgeRedraws, reattached, failures: failures() } };
  console.log(`${MODULE_ID} | door probe ${JSON.stringify(out)}`);
  return out;
}
