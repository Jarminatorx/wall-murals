/**
 * Penumbra – Wall Murals: the Placement card and the preview window, on the panel kit's preview shell (0.22.0, kit
 * 1.7.0: kit.preview). Before, both were Murals' own (card-control.js, a window class, the handle); the kit has them now,
 * shared with Penumbra's Gobos. What stays here is what's Murals': the drawing (card-preview.js's drawCard), the marks
 * round the wall, the snap targets, the window's panel, and how a drag, a scroll or a key becomes Offset, Scale and
 * Rotation.
 *
 * The window keeps no values: its panel mirrors the sheet's fields (the same names) and every change goes into the
 * sheet, as if typed there; the live preview, the status line, revert-on-close and saving stay the sheet's.
 *
 * The card (in Placement): drawCard in a fixed box (a 20 ft wall of the wall's length), 260 px wide. The window: the
 * wall fitted to the window, in a frame round it for the marks. Its view (per client): lit from behind or the image's
 * colours, the eye line, the image past the wall (Outside), and Snap. Both are a handle: drag moves Offset, scroll
 * scales, Shift + scroll turns; arrows nudge Offset (0.5 scene units; Shift: a grid square), + / − scale, [ / ] turn
 * (1°; Shift: 15°). In the window Snap (Alt: off for that move) lands the image's middle on the wall's middle and its
 * edges on the wall's ends, top and bottom (the doorway's, on a door), Scale on 1 as it passes, and Shift + scroll
 * turns 15° a notch (5° without Snap).
 */

import { MODULE_ID, LOOK_DEFAULTS, ALPHA_GAMMA } from "./mural-geometry.js";
import { drawCard } from "./card-preview.js";
import { kit } from "./panel-kit.js";
import * as fx from "../kit/fx.js";
import { localize as L, fieldName, esc, val, placementRows, menuDefaultOf, motionRows, FX_SHOWN } from "./wall-sheet.js";

/** The card's box: as tall as a wall this high (scene units), whatever the wall's own top (0.10.2). */
export const CARD_BOX_HEIGHT = 20;
/** The sheet's card (kit card options): drawn this wide and high, with this frame round the wall (as since 0.10.2). */
const CARD = Object.freeze({ width: 260, height: 320, frame: 6 });
const COLLAPSE_KEY = `${MODULE_ID}.panel.collapsed`;
export const VIEW_DEFAULTS = Object.freeze({ mode: "lit", eye: true, outside: true, snap: true });
export const { FULL_MAX, DRAFT_MAX } = kit.preview;

const F = k => fieldName(k);   // read at call time (wall-sheet.js imports this module too)
const round = v => Math.round(v * 1000) / 1000;
const r1 = v => Math.round(v * 10) / 10;
const fmt = v => String(round(v));
const icon = cls => `<i class="${cls}" aria-hidden="true"></i>`;
const SL = k => game.i18n.localize(`PENUMBRA_MURALS.Sheet.${k}`);
const wallLabel = ctl => game.i18n.format("PENUMBRA_MURALS.Sheet.PreviewWall", { id: ctl?.doc?.id ?? "" });

/** Scale × f on both axes, mirroring kept; with snap, landing on ±1 when it passes it. */
function scaled(ctl, f, snap) {
  return { scaleX: kit.preview.scaleStep(ctl.num("scaleX"), f, snap), scaleY: kit.preview.scaleStep(ctl.num("scaleY"), f, snap) };
}

/**
 * The image's turning point (0.23.0, kit 1.9.0's `axis`): its own middle after Offset, where Spin and Rotation turn it,
 * in canvas pixels (on a door, in its doorway).
 */
function axisOf(r) {
  const L0 = r.look, inner = r.inner;
  if (!L0 || !inner) return null;
  const u = 0.5 + (Number(L0.offsetX) || 0), v = r.b0 + (0.5 + (Number(L0.offsetY) || 0)) * (r.b1 - r.b0);
  return { x: inner.x + u * inner.w, y: inner.y + v * inner.h };
}

/**
 * The drawing: the card's or the window's (ctx.where). Returns drawCard's result plus the kit's extras. 0.23.0 (kit
 * 1.9.0): laid out from ctx.width, ctx.height and ctx.frame only, and drawCard's own lines and checks in display
 * pixels (ctx.px), so a draft looks like the full card.
 */
function draw(canvas, ctx) {
  const ctl = ctx.ctl;
  const got = ctl?.pwm?.opts(ctx.now);
  if (!got) return null;
  const { opts, size, moving } = got;
  const sizeText = size.length > 0 ? `${r1(size.length)} × ${r1(size.height)} ${size.units ?? ""}`.trim() : "";
  // No top (an endless wall or doorway): the world's Mural height stands in. Say so (over the card).
  const note = size.endless === "door" ? SL("DoorEndless") : size.endless === "wall" ? game.i18n.format("PENUMBRA_MURALS.Sheet.WallEndless", { height: size.height }) : "";
  if (ctx.where === "card") {
    // A fixed box (0.10.2): the card is the size a 20 ft wall of this length would be; the wall drawn in it to scale.
    // Drawn at the card's own width (the kit shows it narrower when its column is), so it looks as it always has.
    const r = drawCard(canvas, { ...opts, box: { length: size.length, height: CARD_BOX_HEIGHT }, width: CARD.width, maxHeight: ctx.height, frame: ctx.frame });
    return { ...r, scale: r.inner.w / Math.max(1e-6, size.length), wall: size, size: sizeText, note, moving, axis: axisOf(r) };
  }
  const v = ctx.view, sight = v.eye ? opts.sight : null;
  // 0.21.0: room round the wall for its length and height marks (0.23.0: the kit's frame, 40 display px or more).
  const r = drawCard(canvas, {
    ...opts, sight, width: ctx.width, maxHeight: ctx.height, frame: ctx.frame, px: ctx.px,
    mode: v.mode, outside: v.outside, guides: ctx.guides, snapText: ""
  });
  const n = k => fmt(ctl.num(k));
  const readout = `${SL("Offset")} ${n("offsetX")}, ${n("offsetY")} · ${SL("Scale")} ${n("scaleX")} × ${n("scaleY")} · ${SL("Rotation")} ${n("rotation")}°`;
  return { ...r, scale: r.inner.w / Math.max(1e-6, size.length), wall: size, size: sizeText, readout, note, moving, axis: axisOf(r), marks: ({ px }) => marks(r, px, size, sight) };
}

/**
 * The window's marks over the card, in the window's own pixels so they stay crisp at any card size (0.21.0, the
 * user: the length "bigger and using a line that resembles a wall on the canvas", the height "a different treatment
 * (dotted)"): the wall's length as a wall (a thick line, a handle at each end) under the card, its height as a dotted
 * line beside it, and the eye line's height. `q`: display px per canvas px.
 */
function marks(r, q, size, sight) {
  const W = r.w * q, H = r.h * q;
  const x0 = r.inner.x * q, y0 = r.inner.y * q, w = r.inner.w * q, h = r.inner.h * q;
  const gap = Math.max(8, Math.min((H - y0 - h) * 0.5, 22)), side = Math.max(8, Math.min((W - x0 - w) * 0.5, 22));
  const units = size?.units ? ` ${esc(size.units)}` : "";
  const pill = (x, y, text, fg, { turn = false, bg = "rgba(0,0,0,0.85)" } = {}) => {
    const tw = 10 + 7.6 * String(text).replace(/&[a-z]+;/g, "x").length;
    const body = `<rect x="${x - tw / 2}" y="${y - 10}" width="${tw}" height="20" rx="4" fill="${bg}"/><text x="${x}" y="${y}" fill="${fg}">${text}</text>`;
    return turn ? `<g transform="rotate(-90 ${x} ${y})">${body}</g>` : body;
  };
  let out = "";
  if (size?.length > 0 && w > 4) {
    // The length: like a Foundry wall, a light line with a dark edge and a round handle at each end.
    const y = Math.min(H - 6, y0 + h + gap), xa = x0, xb = x0 + w;
    out += `<line x1="${xa}" y1="${y}" x2="${xb}" y2="${y}" stroke="#111" stroke-width="9" stroke-linecap="round"/>`;
    out += `<line x1="${xa}" y1="${y}" x2="${xb}" y2="${y}" stroke="#f2eccc" stroke-width="5" stroke-linecap="round"/>`;
    for (const x of [xa, xb]) out += `<circle cx="${x}" cy="${y}" r="7.5" fill="#f2eccc" stroke="#111" stroke-width="2.5"/>`;
    out += pill((xa + xb) / 2, y, `${r1(size.length)}${units}`, "#f2eccc");
  }
  if (size?.height > 0 && h > 4) {
    // The height: dotted, with ticks at the top and bottom, so it doesn't read as another wall.
    const x = Math.min(W - 6, x0 + w + side), ya = y0, yb = y0 + h;
    out += `<line x1="${x}" y1="${ya}" x2="${x}" y2="${yb}" stroke="#d8d8d8" stroke-width="1.5" stroke-dasharray="2 4" stroke-linecap="round"/>`;
    for (const y of [ya, yb]) out += `<line x1="${x - 5}" y1="${y}" x2="${x + 5}" y2="${y}" stroke="#d8d8d8" stroke-width="1.5"/>`;
    out += pill(x, (ya + yb) / 2, `${r1(size.height)}${units}`, "#e6e6e6", { turn: true });
  }
  if (sight && Number.isFinite(sight.eye) && Number.isFinite(r.eyeY)) {
    // The eye line's height (whose eyes: the selected token, else the one selected last).
    const who = sight.who ? ` · ${esc(sight.who)}` : "";
    const text = `${esc(SL("EyeLine"))} ${r1(sight.eye)}${units}${who}`;
    const tw = 8 + 7.2 * text.length, x = Math.max(tw / 2 + 2, x0 + tw / 2 + 4), y = Math.max(11, r.eyeY * q - 13);
    out += pill(x, y, text, "#3ddc84");
  }
  return out;
}

/** The card and the window as a handle: pixel moves (the kit's) into Offset, Scale and Rotation (Murals'). */
const handle = {
  begin: ctl => ({ ox: ctl.num("offsetX"), oy: ctl.num("offsetY") }),
  drag(ctl, e) {
    const d = e.draw, bh = Math.max(1e-6, d.b1 - d.b0);
    let ox = e.state.ox + e.sx, oy = e.state.oy + e.sy / bh;
    let guides = null, snapText = "";
    if (e.snap) {
      const L0 = d.look, rotated = Math.abs(Number(L0.rotation) || 0) > 1e-6 || fx.tileOf(L0.tile, L0.repeat) !== "off";
      const sx = kit.preview.snapAxis(ox, Math.abs(L0.scaleX) / 2, rotated, e.near.x, ["SnapMiddle", "SnapStart", "SnapEnd"]);
      const sy = kit.preview.snapAxis(oy, Math.abs(L0.scaleY) / 2, rotated, e.near.y / bh, ["SnapMiddle", "SnapTop", "SnapBottom"]);
      const g = [], said = [];
      if (sx) { ox = sx.to; g.push({ axis: "x", at: sx.at }); said.push(SL(sx.label)); }
      if (sy) { oy = sy.to; g.push({ axis: "y", at: d.b0 + sy.at * bh }); said.push(SL(sy.label)); }
      if (g.length) { guides = g; snapText = `${SL("Snapped")}: ${said.join(" · ")}`; }
    }
    ctl.set({ offsetX: round(ox), offsetY: round(oy) });
    return { guides, snapText };
  },
  scale(ctl, e) { ctl.set(scaled(ctl, e.factor, e.snap)); },
  turn(ctl, e) { ctl.set({ rotation: kit.preview.turn(ctl.num("rotation"), e.by, e.snap) }); },
  nudge(ctl, e) {
    const d = e.draw, size = d?.wall;
    if (!size || !(size.length > 0) || !(size.height > 0)) return false;
    const bh = Math.max(1e-6, d.b1 - d.b0);
    const step = e.shift ? Number(canvas?.scene?.grid?.distance) || 5 : 0.5;
    const patch = {};
    if (e.x) patch.offsetX = round(ctl.num("offsetX") + e.x * step / size.length);
    if (e.y) patch.offsetY = round(ctl.num("offsetY") + e.y * step / (size.height * bh));
    ctl.set(patch);
  }
};

/** The window's panel: Image, Placement, Motion (0.23.0), Colour and Alpha, mirroring the sheet's fields. */
function panel(ctl) {
  // Colour starts folded (its values show in its title line), once per client; then as left.
  try {
    const all = JSON.parse(localStorage.getItem(COLLAPSE_KEY) ?? "{}") ?? {};
    if (!("pwm:pv:colour" in all)) kit.saveCollapsed("pwm:pv:colour", true);
  } catch { /* not remembered */ }
  const raw = k => ctl.field(k)?.value ?? "";
  const on = k => !!ctl.field(k)?.checked;
  const door = !!ctl.pwm?.isDoor();
  const range = (k, min, max, step, dflt, unit = "") => kit.ui.range(F(k), val(raw(k)), min, max, step, unit, { placeholder: String(dflt) });
  const colour = (k, dflt) => globalThis.customElements?.get?.("color-picker")
    ? `<color-picker name="${F(k)}" value="${esc(raw(k) || dflt)}"></color-picker>`
    : `<input type="color" name="${F(k)}" value="${esc(raw(k) || dflt)}">`;
  const image = globalThis.customElements?.get?.("file-picker")
    ? `<file-picker name="${F("image")}" type="image" value="${esc(raw("image"))}"></file-picker>`
    : `<input type="text" name="${F("image")}" value="${esc(raw("image"))}">`;
  const row = (label, hint, control, cls = "") => kit.ui.row(label, hint, control, { cls });
  // The sheet's values by field (the kit's rows read them as flags; Fit as the sheet shows it).
  const now = Object.fromEntries(["fit", "tile", "scaleX", "scaleY", "offsetX", "offsetY", "rotation", "fillColor", "fillOpacity", ...FX_SHOWN].map(k => [k, raw(k)]));
  const sway = k => `flags.${MODULE_ID}.motion.sway.${k}`;
  const swayRaw = k => ctl.field(sway(k))?.value ?? "";
  const units = esc(globalThis.canvas?.scene?.grid?.units || "ft");
  return `
    ${row(L("Image"), L("ImageHint"), `<div class="pwm-panel-img">${image}${door ? `<button type="button" class="pwm-panel-door" data-tooltip="${esc(L("UseDoorImage"))}">${icon("fa-solid fa-door-closed")}</button>` : ""}</div>`)}
    ${kit.ui.sub("pwm:pv:placement", L("PlacementLegend"), placementRows(now, now.fit || "stretch", door))}
    ${kit.ui.sub("pwm:pv:motion", L("MotionLegend"), motionRows(now, { amount: swayRaw("amount"), speed: swayRaw("speed"), gust: swayRaw("gust") }, units))}
    ${kit.ui.sub("pwm:pv:colour", L("ColourLegend"), `
      ${row(L("Brightness"), L("BrightnessHint"), range("brightness", 0, 2, 0.05, LOOK_DEFAULTS.brightness))}
      ${row(L("Saturation"), L("SaturationHint"), range("saturation", 0, 2, 0.05, LOOK_DEFAULTS.saturation))}
      ${row(L("Contrast"), L("ContrastHint"), range("contrast", 0, 2, 0.05, LOOK_DEFAULTS.contrast))}
      ${row(L("Vivid"), L("VividHint"), range("vivid", 0, 1, 0.05, LOOK_DEFAULTS.vivid))}
      ${row(L("Tint"), L("TintHint"), colour("tint", LOOK_DEFAULTS.tint))}
      ${row(L("Glow"), L("GlowHint"), range("glow", 0, 2, 0.05, LOOK_DEFAULTS.glow))}
    `, { note: " " })}
    ${kit.ui.sub("pwm:pv:alpha", L("AlphaLegend"), `
      ${row(L("AlphaInvert"), L("AlphaInvertHint"), `<input type="checkbox" name="${F("alphaInvert")}" ${on("alphaInvert") ? "checked" : ""}>`)}
      ${row(L("AlphaLift"), L("AlphaLiftHint"), range("alphaLift", 0, 1, 0.05, LOOK_DEFAULTS.alphaLift))}
      ${row(L("AlphaGain"), L("AlphaGainHint"), range("alphaGain", 0, 1, 0.05, LOOK_DEFAULTS.alphaGain))}
      ${row(L("AlphaGamma"), L("AlphaGammaHint"), range("alphaGamma", ALPHA_GAMMA[0], ALPHA_GAMMA[1], 0.05, LOOK_DEFAULTS.alphaGamma))}
    `, { note: " " })}
    <p class="pwm-panel-note">${esc(L("PreviewNote"))}</p>`;
}

/** The panel's own button: the door's image (Scale's link is the kit's since 0.23.0). */
function panelWired(el, ctl) {
  el.querySelector(".pwm-panel-door")?.addEventListener("click", ev => { ev.preventDefault(); ctl.setRaw(F("image"), "@door", "input"); ctl.setRaw(F("image"), "@door", "change"); });
  // Drift and Direction dim while Tile is off, as in the sheet (0.38.0: a pattern always tiles).
  const tile = el.querySelector(`[name="${F("tile")}"]`);
  el._pwmFollowTile = kit.followSelect(el, el, () => ({ value: isPattern(ctl) ? "repeat" : (tile?.value ?? "off") }));
  el.addEventListener("change", e => { if (e.target === tile) el._pwmFollowTile?.(); });
  el.addEventListener("input", e => { if (e.target === tile) el._pwmFollowTile?.(); });
}

/** 0.38.0: the sheet's Source is a pattern (the window has no Source row: it greys what a pattern doesn't use). */
const isPattern = ctl => ctl.field("source")?.value === "pattern";

/** After the panel mirrors the sheet: Colour's and Alpha's title lines (so they can stay folded). */
function panelRefresh(el, ctl) {
  const v = ctl.values();
  // 0.38.0: with a pattern, the Image row, Fit and Tile grey out (as in the sheet); Drift follows its tiling.
  const pat = isPattern(ctl);
  for (const k of ["image", "fit", "tile"]) el.querySelector(`[name="${F(k)}"]`)?.closest(".pwm-row")?.classList.toggle("pwm-locked-by-pattern", pat);
  el._pwmFollowTile?.();
  const note = el.querySelector('[data-pwm-key="pwm:pv:colour"] .pwm-sub-note');
  if (note) note.textContent = `${L("Brightness")} ${fmt(v.brightness ?? LOOK_DEFAULTS.brightness)} · ${L("Tint")} ${v.tint || LOOK_DEFAULTS.tint}`;
  const an = el.querySelector('[data-pwm-key="pwm:pv:alpha"] .pwm-sub-note');
  if (an) an.textContent = `${L("AlphaLift")} ${fmt(v.alphaLift ?? LOOK_DEFAULTS.alphaLift)} · ${L("AlphaGain")} ${fmt(v.alphaGain ?? LOOK_DEFAULTS.alphaGain)}${Number(v.alphaGamma ?? 1) !== 1 ? ` · ${L("AlphaGamma")} ${fmt(v.alphaGamma)}` : ""}${v.alphaInvert === true || v.alphaInvert === "true" ? ` · ${L("AlphaInvert")}` : ""}`;
}

/** The Placement card and the preview window (one window for every wall sheet). Labels are getters: the game's language isn't loaded when this module is. */
export const pv = kit.preview.define({
  id: "pwm-preview",
  storeKey: `${MODULE_ID}.preview`,
  icon: "fa-solid fa-image",
  size: { width: 820, height: 520 },
  panelWidth: 260,
  card: { width: CARD.width, height: CARD.height, frame: CARD.frame },
  menu: { defaultOf: menuDefaultOf },
  title: ctl => (ctl ? `${SL("PreviewTitle")}: ${wallLabel(ctl)}` : SL("PreviewTitle")),
  label: ctl => wallLabel(ctl),
  text: {
    tip: () => SL("PreviewTip"), cardTip: () => SL("CardTip"), popOut: () => SL("PopOut"),
    play: () => SL("PreviewPlay"), playHint: () => SL("PlayCard"),
    following: ({ name }) => game.i18n.format("PENUMBRA_MURALS.Sheet.PreviewFollowing", { wall: name }),
    pinned: ({ name }) => game.i18n.format("PENUMBRA_MURALS.Sheet.PreviewPinned", { wall: name }),
    pin: () => SL("PreviewPin"), unpin: () => SL("PreviewUnpin"),
    empty: () => SL("PreviewNoWall"), emptyHint: () => SL("PreviewNoWallHint"),
    cardLabel: () => SL("PreviewCardLabel")
  },
  views: [
    { id: "mode", get label() { return SL("PreviewView"); }, options: [
      { value: "lit", get label() { return SL("ViewLit"); }, get hint() { return SL("ViewLitHint"); } },
      { value: "image", get label() { return SL("ViewImage"); }, get hint() { return SL("ViewImageHint"); } }
    ] },
    { id: "eye", default: true, icon: "fa-solid fa-eye", get label() { return SL("EyeLine"); }, get hint() { return SL("EyeLineHint"); } },
    { id: "outside", default: true, icon: "fa-regular fa-square", get label() { return SL("Outside"); }, get hint() { return SL("OutsideHint"); } },
    { id: "snap", default: true, icon: "fa-solid fa-magnet", get label() { return SL("Snap"); }, get hint() { return SL("SnapHint"); } }
  ],
  toolbar: [{ id: "reset", icon: "fa-solid fa-arrow-rotate-left", get label() { return SL("PreviewReset"); }, get hint() { return SL("ResetPlacement"); }, run: ctl => ctl.reset() }],
  cardButtons: [{ id: "reset", icon: "fa-solid fa-arrow-rotate-left", get hint() { return SL("ResetPlacement"); }, run: ctl => ctl.reset() }],
  mirror: name => name.startsWith(`flags.${MODULE_ID}.`),
  panel, panelWired, panelRefresh,
  draw, handle
});

/** The wall sheet the open window shows (null: closed, minimised or none). */
export const previewTarget = () => pv.target();
/** The window, if it exists (tests). */
export const previewWindow = () => pv.window();
/** Open the window on a wall sheet's controller. */
export const openPreview = ctl => pv.open(ctl);

/**
 * The panel's own CSS (the kit has the window, the card, the toolbar, the panel's frame and, since 1.9.0, Placement's
 * rows and the card's narrow stacking: 0.22.0's container-type override is gone). Murals' own classes only, none of
 * the kit's pv- names.
 */
export const PREVIEW_CSS = `
.pwm-panel-img { display: flex; align-items: center; gap: 4px; min-width: 0; }
.pwm-panel-img > :is(file-picker, input) { flex: 1 1 auto; min-width: 0; }
.pwm-panel-img > button { flex: 0 0 26px; width: 26px; height: var(--pwm-ctl-h); padding: 0; margin: 0; line-height: 1; }
.pwm-pv-panel .pwm-row > :is(select, color-picker, input[type="color"]) { width: 100%; min-width: 0; height: var(--pwm-ctl-h); }
.pwm-panel-note { margin: 8px 0 0; font-size: var(--font-size-11, 11px); opacity: 0.6; line-height: 1.35; }
`;

/** For tests. */
export const _test = { snapAxis: kit.preview.snapAxis, turn: kit.preview.turn, scaled, VIEW_KEY: `${MODULE_ID}.preview.view`, POS_KEY: `${MODULE_ID}.preview.position` };
