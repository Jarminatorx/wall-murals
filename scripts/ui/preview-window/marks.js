// The marks are SVG in display px, so they stay crisp at any card size.

import { kit } from "../panel.js";
import { text } from "../text.js";
import { tenths, unitsAfter } from "./figures.js";

const { escapeHtml } = kit;
const WALL = "#f2eccc";
const HEIGHT = "#d8d8d8";
/** Widths of a letter in the labels' font, for the box behind them. */
const LETTER = 7.6;

function pill(x, y, words, colour, turned = false) {
  const width = 10 + LETTER * words.length;
  const body = `<rect x="${x - width / 2}" y="${y - 10}" width="${width}" height="20" rx="4" fill="rgba(0,0,0,0.85)"/><text x="${x}" y="${y}" fill="${colour}">${escapeHtml(words)}</text>`;
  return turned ? `<g transform="rotate(-90 ${x} ${y})">${body}</g>` : body;
}

const gapWithin = space => Math.max(8, Math.min(space * 0.5, 22));

/** Drawn like a wall on Foundry's canvas. */
function lengthMark({ x, w, y, h, H }, size) {
  const at = Math.min(H - 6, y + h + gapWithin(H - y - h)), end = x + w;
  const line = (colour, width) => `<line x1="${x}" y1="${at}" x2="${end}" y2="${at}" stroke="${colour}" stroke-width="${width}" stroke-linecap="round"/>`;
  const handle = cx => `<circle cx="${cx}" cy="${at}" r="7.5" fill="${WALL}" stroke="#111" stroke-width="2.5"/>`;
  return line("#111", 9) + line(WALL, 5) + handle(x) + handle(end) + pill((x + end) / 2, at, `${tenths(size.length)}${unitsAfter(size)}`, WALL);
}

/** Dotted, so the height does not read as a second wall. */
function heightMark({ x, w, y, h, W }, size) {
  const at = Math.min(W - 6, x + w + gapWithin(W - x - w)), foot = y + h;
  const end = cy => `<line x1="${at - 5}" y1="${cy}" x2="${at + 5}" y2="${cy}" stroke="${HEIGHT}" stroke-width="1.5"/>`;
  return `<line x1="${at}" y1="${y}" x2="${at}" y2="${foot}" stroke="${HEIGHT}" stroke-width="1.5" stroke-dasharray="2 4" stroke-linecap="round"/>${end(y)}${end(foot)}`
    + pill(at, (y + foot) / 2, `${tenths(size.height)}${unitsAfter(size)}`, "#e6e6e6", true);
}

function eyeMark({ x }, eyeY, sight, size) {
  const words = `${text("EyeLine")} ${tenths(sight.eye)}${unitsAfter(size)}${sight.who ? ` · ${sight.who}` : ""}`;
  const half = (8 + 7.2 * words.length) / 2;
  return pill(Math.max(half + 2, x + half + 4), Math.max(11, eyeY - 13), words, "#3ddc84");
}

/** `scale` is display px per canvas px. */
export function marks({ w: W, h: H, inner, eyeY }, scale, size, sight) {
  const at = { x: inner.x * scale, y: inner.y * scale, w: inner.w * scale, h: inner.h * scale, W: W * scale, H: H * scale };
  return [
    size.length > 0 && at.w > 4 ? lengthMark(at, size) : "",
    size.height > 0 && at.h > 4 ? heightMark(at, size) : "",
    sight ? eyeMark(at, eyeY * scale, sight, size) : ""
  ].join("");
}
