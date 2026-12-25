import { scaleStep, snapAxis, turn } from "../../../node_modules/panel-kit/lib/snap.js";
import { gridDistance } from "../../host/canvas.js";
import { text } from "../text.js";
import { rounded } from "./figures.js";

const SNAP_X = ["SnapMiddle", "SnapStart", "SnapEnd"];
const SNAP_Y = ["SnapMiddle", "SnapTop", "SnapBottom"];

/** Drags, scrolls and keys on the card, as edits of the wall window. */
export const handle = {
  begin: ctl => ({ x: ctl.num("offsetX"), y: ctl.num("offsetY") }),
  drag(ctl, { state, sx, sy, snap, near, draw: { look, b0, b1 } }) {
    const doorway = Math.max(1e-6, b1 - b0), free = { x: state.x + sx, y: state.y + sy / doorway };
    // A turned or tiled image has no edges to line up.
    const middleOnly = look.rotation !== 0 || look.tile !== "off";
    const x = snap && snapAxis(free.x, { half: Math.abs(look.scaleX) / 2, near: near.x, middleOnly, labels: SNAP_X });
    const y = snap && snapAxis(free.y, { half: Math.abs(look.scaleY) / 2, near: near.y / doorway, middleOnly, labels: SNAP_Y });
    ctl.set({ offsetX: rounded(x ? x.to : free.x), offsetY: rounded(y ? y.to : free.y) });
    const guides = [...(x ? [{ axis: "x", at: x.at }] : []), ...(y ? [{ axis: "y", at: b0 + y.at * doorway }] : [])];
    if (!guides.length) return { guides: null, snapText: "" };
    return { guides, snapText: `${text("Snapped")}: ${[x, y].filter(Boolean).map(({ label }) => text(label)).join(" · ")}` };
  },
  scale(ctl, { factor, snap }) {
    const scaled = key => scaleStep(ctl.num(key), factor, snap);
    ctl.set({ scaleX: scaled("scaleX"), scaleY: scaled("scaleY") });
  },
  turn: (ctl, { by, snap }) => ctl.set({ rotation: turn(ctl.num("rotation"), by, snap) }),
  nudge(ctl, { x, y, shift, draw: { wall, b0, b1 } }) {
    if (!(wall.length > 0 && wall.height > 0)) return false;
    const step = shift ? gridDistance() : 0.5, doorway = Math.max(1e-6, b1 - b0), patch = {};
    if (x) patch.offsetX = rounded(ctl.num("offsetX") + x * step / wall.length);
    if (y) patch.offsetY = rounded(ctl.num("offsetY") + y * step / (wall.height * doorway));
    ctl.set(patch);
    return true;
  }
};
