import { drawCard } from "../card/draw.js";
import { format, text } from "../text.js";
import { rounded, tenths, unitsAfter } from "./figures.js";
import { marks } from "./marks.js";

/** Canvas px. */
export const CARD = Object.freeze({ width: 260, height: 320, frame: 6 });
/** Scene units. The card is as high as a wall of this height, so a change to the wall's top leaves the card's size alone. */
const CARD_BOX_HEIGHT = 20;

/** The image's middle after Offset, in canvas px: Spin and Rotation turn about it. */
function axisOf({ look, inner, b0, b1 }) {
  const down = b0 + (0.5 + look.offsetY) * (b1 - b0);
  return { x: inner.x + (0.5 + look.offsetX) * inner.w, y: inner.y + down * inner.h };
}

/** A wall or doorway without a top is drawn at a stand-in height, so the note says so. */
function noteOf({ endless, height }) {
  if (endless === "door") return text("DoorEndless");
  return endless === "wall" ? format("WallEndless", { height }) : "";
}

function readout(ctl) {
  const n = key => rounded(ctl.num(key));
  return `${text("Offset")} ${n("offsetX")}, ${n("offsetY")} · ${text("Scale")} ${n("scaleX")} × ${n("scaleY")} · ${text("Rotation")} ${n("rotation")}°`;
}

/** The kit may show the card narrower than CARD.width; drawing at full width keeps the line weights. */
const drawOnSheet = (canvas, ctx, opts, size) =>
  drawCard(canvas, { ...opts, box: { length: size.length, height: CARD_BOX_HEIGHT }, width: CARD.width, maxHeight: ctx.height, frame: ctx.frame });

function drawInWindow(canvas, { ctl, view, width, height, frame, px, guides }, opts, size) {
  const sight = view.eye ? opts.sight : null;
  const card = drawCard(canvas, { ...opts, sight, width, maxHeight: height, frame, px, guides, mode: view.mode, outside: view.outside });
  return { ...card, readout: readout(ctl), marks: ({ px: scale }) => marks(card, scale, size, sight) };
}

/** Every size comes from `ctx`, so a low-resolution draft looks like the full card. */
export function draw(canvas, ctx) {
  const { opts, size, moving } = ctx.ctl.readCard(ctx.now);
  const card = (ctx.where === "card" ? drawOnSheet : drawInWindow)(canvas, ctx, opts, size);
  return {
    ...card, wall: size, moving, note: noteOf(size), axis: axisOf(card),
    scale: card.inner.w / Math.max(1e-6, size.length),
    size: size.length > 0 ? `${tenths(size.length)} × ${tenths(size.height)}${unitsAfter(size)}` : ""
  };
}
