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

import { MODULE_ID, FITS, LOOK_DEFAULTS, ALPHA_GAMMA } from "./mural-geometry.js";
import { drawCard } from "./card-preview.js";
import { kit } from "./panel-kit.js";
import * as fx from "../kit/fx.js";
import { localize as L, fieldName, esc, val } from "./wall-sheet.js";

/** The card's box: as tall as a wall this high (scene units), whatever the wall's own top (0.10.2). */
export const CARD_BOX_HEIGHT = 20;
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

/** The drawing: the card's or the window's (ctx.where). Returns drawCard's result plus the kit's extras. */
function draw(canvas, ctx) {
  const ctl = ctx.ctl;
  const got = ctl?.pwm?.opts(ctx.now);
  if (!got) return null;
  const { opts, size, moving } = got;
  const sizeText = size.length > 0 ? `${r1(size.length)} × ${r1(size.height)} ${size.units ?? ""}`.trim() : "";
  // No top (an endless wall or doorway): the world's Mural height stands in. Say so (under the card).
  const note = size.endless === "door" ? SL("DoorEndless") : size.endless === "wall" ? game.i18n.format("PENUMBRA_MURALS.Sheet.WallEndless", { height: size.height }) : "";
  if (ctx.where === "card") {
    // A fixed box (0.10.2): the card is the size a 20 ft wall of this length would be; the wall drawn in it to scale.
    const r = drawCard(canvas, { ...opts, box: { length: size.length, height: CARD_BOX_HEIGHT }, width: 260, maxHeight: 320, frame: 6 });
    return { ...r, scale: r.inner.w / Math.max(1e-6, size.length), wall: size, size: sizeText, note, moving };
  }
  const v = ctx.view, sight = v.eye ? opts.sight : null;
  // 0.21.0: room round the wall for its length and height marks.
  const aw = ctx.width * ctx.px, ah = ctx.height * ctx.px;
  const margin = Math.max(40, Math.round(Math.min(aw, ah) * 0.08));
  const r = drawCard(canvas, {
    ...opts, sight, width: ctx.width, maxHeight: ctx.height, frame: Math.round(margin / ctx.px),
    mode: v.mode, outside: v.outside, guides: ctx.guides, snapText: ""
  });
  const n = k => fmt(ctl.num(k));
  const readout = `${SL("Offset")} ${n("offsetX")}, ${n("offsetY")} · ${SL("Scale")} ${n("scaleX")} × ${n("scaleY")} · ${SL("Rotation")} ${n("rotation")}°`;
  return { ...r, scale: r.inner.w / Math.max(1e-6, size.length), wall: size, size: sizeText, readout, moving, marks: ({ px }) => marks(r, px, size, sight) };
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

/** The window's panel: Image, Placement, Colour and Alpha, mirroring the sheet's fields. */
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
  const pair = (kx, ky, extra = "") => `<div class="pwm-pv-pair">${[kx, ky].map(k => `<span class="pwm-axis">${k.endsWith("X") ? "X" : "Y"}</span><input type="number" name="${F(k)}" value="${esc(raw(k))}" step="any" placeholder="${esc(LOOK_DEFAULTS[k])}" aria-label="${esc(`${L(k.startsWith("scale") ? "Scale" : "Offset")} ${k.slice(-1)}`)}">`).join("")}${extra}</div>`;
  const row = (label, hint, control, cls = "") => kit.ui.row(label, hint, control, { cls });
  const linked = !!ctl.pwm?.link.get();
  return `
    ${row(L("Image"), L("ImageHint"), `<div class="pwm-pv-img">${image}${door ? `<button type="button" class="pwm-pv-door" data-tooltip="${esc(L("UseDoorImage"))}">${icon("fa-solid fa-door-closed")}</button>` : ""}</div>`)}
    ${kit.ui.sub("pwm:pv:placement", L("PlacementLegend"), `
      ${row(L("Fit"), L("FitHint"), kit.ui.select(F("fit"), raw("fit") || "stretch", FITS.map(k => [k, esc(L(`Fit_${k}`))])))}
      ${row(L("Fx_tile"), L("Fx_tileHint"), kit.ui.select(F("tile"), raw("tile") || "off", fx.TILE_MODES.map(m => [m, esc(L(`Fx_tile_${m}`))])))}
      ${row(L("Scale"), L("ScaleHint"), pair("scaleX", "scaleY", `<button type="button" class="pwm-pv-link" aria-pressed="${linked}" data-tooltip="${esc(L("LinkScale"))}">${icon("fa-solid fa-link")}</button>`))}
      ${row(L("Offset"), L("OffsetHint"), pair("offsetX", "offsetY"))}
      ${row(L("Rotation"), L("RotationHint"), range("rotation", -180, 180, 1, 0, "°"))}
      ${row(L("Fill"), L("FillHint"), colour("fillColor", LOOK_DEFAULTS.fillColor), "pwm-pv-fill")}
      ${row(L("FillOpacity"), L("FillOpacityHint"), range("fillOpacity", 0, 1, 0.05, door ? 1 : 0), "pwm-pv-fill")}
    `)}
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
    <p class="pwm-pv-note">${esc(L("PreviewNote"))}</p>`;
}

/** The panel's own buttons: Scale's link (also when typing a Scale here), the door's image. */
function panelWired(el, ctl) {
  const link = el.querySelector(".pwm-pv-link");
  link?.addEventListener("click", ev => { ev.preventDefault(); ctl.pwm?.link.set(!ctl.pwm.link.get()); link.setAttribute("aria-pressed", String(!!ctl.pwm?.link.get())); });
  el.querySelector(".pwm-pv-door")?.addEventListener("click", ev => { ev.preventDefault(); ctl.setRaw(F("image"), "@door", "input"); ctl.setRaw(F("image"), "@door", "change"); });
  // The sheet's link listens only to typing in the sheet itself: a Scale typed here keeps the other the same size.
  const follow = ev => {
    const name = ev.target?.getAttribute?.("name");
    const axis = name === F("scaleX") ? "scaleY" : name === F("scaleY") ? "scaleX" : null;
    if (!axis || !ctl.pwm?.link.get() || ev.target.value === "") return;
    const other = ctl.num(axis);
    ctl.setRaw(F(axis), fmt(Math.abs(Number(ev.target.value)) * (other < 0 ? -1 : 1)), ev.type);
  };
  el.addEventListener("input", follow);
  el.addEventListener("change", follow);
}

/** After the panel mirrors the sheet: the link's state, and Colour's and Alpha's title lines (so they can stay folded). */
function panelRefresh(el, ctl) {
  el.querySelector(".pwm-pv-link")?.setAttribute("aria-pressed", String(!!ctl.pwm?.link.get()));
  const v = ctl.values();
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
  card: { width: 260, height: 320 },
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
 * The panel's own CSS (the kit has the window, the card, the toolbar and the panel's frame). And one override: in the
 * sheet the card's wrapper is no size container (kit 1.8.0 makes it one). In Chromium a card inside it was sometimes
 * left with no layout after the sheet changed around it (the mock test, about every other run), so never drawn; a
 * forced relayout brought it back. Murals' card stacked by the sheet's own width before, as it does again with this.
 */
export const PREVIEW_CSS = `
.pwm-section .pwm-pv-placewrap { container-type: normal; }
.pwm-pv-pair { display: flex; align-items: center; gap: 4px; min-width: 0; }
.pwm-pv-pair > input { flex: 1 1 0; min-width: 0; width: 100%; height: var(--pwm-ctl-h); text-align: center; }
.pwm-pv-pair > .pwm-axis { flex: 0 0 auto; opacity: 0.7; font-size: 0.9em; }
.pwm-pv-pair > button, .pwm-pv-img > button { flex: 0 0 26px; width: 26px; height: var(--pwm-ctl-h); padding: 0; margin: 0; line-height: 1; }
.pwm-pv-pair > .pwm-pv-link[aria-pressed="false"] { opacity: 0.45; }
.pwm-pv-img { display: flex; align-items: center; gap: 4px; min-width: 0; }
.pwm-pv-img > :is(file-picker, input) { flex: 1 1 auto; min-width: 0; }
.pwm-pv-panel .pwm-row > :is(select, color-picker, input[type="color"]) { width: 100%; min-width: 0; height: var(--pwm-ctl-h); }
.pwm-pv-note { margin: 8px 0 0; font-size: var(--font-size-11, 11px); opacity: 0.6; line-height: 1.35; }
`;

/** For tests. */
export const _test = { snapAxis: kit.preview.snapAxis, turn: kit.preview.turn, scaled, VIEW_KEY: `${MODULE_ID}.preview.view`, POS_KEY: `${MODULE_ID}.preview.position` };
