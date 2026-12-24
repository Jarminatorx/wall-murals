/**
 * Murals' side of the kit's preview shell (kit.preview). The window keeps no values: its panel mirrors the sheet's
 * fields, and each change goes into the sheet as if typed there.
 */

import { MODULE_ID, DOOR_IMAGE } from "./core/ids.js";
import { LOOK_DEFAULTS, ALPHA_GAMMA } from "./core/look/look.js";
import { drawCard } from "./card-preview.js";
import { kit } from "./panel-kit.js";
import * as fx from "../kit/fx.js";
import { localize as L, fieldName, esc, val, placementRows, menuDefaultOf, motionRows, FX_SHOWN, colourRows } from "./wall-sheet.js";

/** Scene units. The box keeps this height, so a change to the wall's top resizes the wall inside a steady card. */
const CARD_BOX_HEIGHT = 20;
/** Canvas px. */
const CARD = Object.freeze({ width: 260, height: 320, frame: 6 });
const COLLAPSE_KEY = `${MODULE_ID}.panel.collapsed`;
export const { DRAFT_MAX } = kit.preview;

const F = k => fieldName(k);   // read at call time: wall-sheet.js imports this module too
const round = v => Math.round(v * 1000) / 1000;
const r1 = v => Math.round(v * 10) / 10;
const fmt = v => String(round(v));
const icon = cls => `<i class="${cls}" aria-hidden="true"></i>`;
const wallLabel = ctl => game.i18n.format("PENUMBRA_MURALS.Sheet.PreviewWall", { id: ctl?.doc?.id ?? "" });

/** Keeps mirroring (a negative scale). `snap` lands on ±1 as the scale passes it. */
function scaled(ctl, f, snap) {
  return { scaleX: kit.preview.scaleStep(ctl.num("scaleX"), f, snap), scaleY: kit.preview.scaleStep(ctl.num("scaleY"), f, snap) };
}

/** The image's middle after Offset, in canvas px: Spin and Rotation turn about it. */
function axisOf(r) {
  const L0 = r.look, inner = r.inner;
  if (!L0 || !inner) return null;
  const u = 0.5 + (Number(L0.offsetX) || 0), v = r.b0 + (0.5 + (Number(L0.offsetY) || 0)) * (r.b1 - r.b0);
  return { x: inner.x + u * inner.w, y: inner.y + v * inner.h };
}

/** Every size comes from ctx, so a low-resolution draft looks like the full card. */
function draw(canvas, ctx) {
  const ctl = ctx.ctl;
  const got = ctl?.pwm?.opts(ctx.now);
  if (!got) return null;
  const { opts, size, moving } = got;
  const sizeText = size.length > 0 ? `${r1(size.length)} × ${r1(size.height)} ${size.units ?? ""}`.trim() : "";
  // A wall or doorway without a top is drawn at a stand-in height, so the note says so.
  const note = size.endless === "door" ? L("DoorEndless") : size.endless === "wall" ? game.i18n.format("PENUMBRA_MURALS.Sheet.WallEndless", { height: size.height }) : "";
  if (ctx.where === "card") {
    // The kit may show the card narrower than CARD.width; drawing at full width keeps the line weights.
    const r = drawCard(canvas, { ...opts, box: { length: size.length, height: CARD_BOX_HEIGHT }, width: CARD.width, maxHeight: ctx.height, frame: ctx.frame });
    return { ...r, scale: r.inner.w / Math.max(1e-6, size.length), wall: size, size: sizeText, note, moving, axis: axisOf(r) };
  }
  const v = ctx.view, sight = v.eye ? opts.sight : null;
  const r = drawCard(canvas, {
    ...opts, sight, width: ctx.width, maxHeight: ctx.height, frame: ctx.frame, px: ctx.px,
    mode: v.mode, outside: v.outside, guides: ctx.guides, snapText: ""
  });
  const n = k => fmt(ctl.num(k));
  const readout = `${L("Offset")} ${n("offsetX")}, ${n("offsetY")} · ${L("Scale")} ${n("scaleX")} × ${n("scaleY")} · ${L("Rotation")} ${n("rotation")}°`;
  return { ...r, scale: r.inner.w / Math.max(1e-6, size.length), wall: size, size: sizeText, readout, note, moving, axis: axisOf(r), marks: ({ px }) => marks(r, px, size, sight) };
}

/** The marks are SVG in display px, so they stay crisp at any card size. `q` is display px per canvas px. */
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
    // Drawn like a wall on Foundry's canvas.
    const y = Math.min(H - 6, y0 + h + gap), xa = x0, xb = x0 + w;
    out += `<line x1="${xa}" y1="${y}" x2="${xb}" y2="${y}" stroke="#111" stroke-width="9" stroke-linecap="round"/>`;
    out += `<line x1="${xa}" y1="${y}" x2="${xb}" y2="${y}" stroke="#f2eccc" stroke-width="5" stroke-linecap="round"/>`;
    for (const x of [xa, xb]) out += `<circle cx="${x}" cy="${y}" r="7.5" fill="#f2eccc" stroke="#111" stroke-width="2.5"/>`;
    out += pill((xa + xb) / 2, y, `${r1(size.length)}${units}`, "#f2eccc");
  }
  if (size?.height > 0 && h > 4) {
    // Dotted, so the height does not read as a second wall.
    const x = Math.min(W - 6, x0 + w + side), ya = y0, yb = y0 + h;
    out += `<line x1="${x}" y1="${ya}" x2="${x}" y2="${yb}" stroke="#d8d8d8" stroke-width="1.5" stroke-dasharray="2 4" stroke-linecap="round"/>`;
    for (const y of [ya, yb]) out += `<line x1="${x - 5}" y1="${y}" x2="${x + 5}" y2="${y}" stroke="#d8d8d8" stroke-width="1.5"/>`;
    out += pill(x, (ya + yb) / 2, `${r1(size.height)}${units}`, "#e6e6e6", { turn: true });
  }
  if (sight && Number.isFinite(sight.eye) && Number.isFinite(r.eyeY)) {
    const who = sight.who ? ` · ${esc(sight.who)}` : "";
    const text = `${esc(L("EyeLine"))} ${r1(sight.eye)}${units}${who}`;
    const tw = 8 + 7.2 * text.length, x = Math.max(tw / 2 + 2, x0 + tw / 2 + 4), y = Math.max(11, r.eyeY * q - 13);
    out += pill(x, y, text, "#3ddc84");
  }
  return out;
}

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
      if (sx) { ox = sx.to; g.push({ axis: "x", at: sx.at }); said.push(L(sx.label)); }
      if (sy) { oy = sy.to; g.push({ axis: "y", at: d.b0 + sy.at * bh }); said.push(L(sy.label)); }
      if (g.length) { guides = g; snapText = `${L("Snapped")}: ${said.join(" · ")}`; }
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

function panel(ctl) {
  // Colour starts folded once per client; its title line shows the values.
  try {
    const all = JSON.parse(localStorage.getItem(COLLAPSE_KEY) ?? "{}") ?? {};
    if (!("pwm:pv:colour" in all)) kit.saveCollapsed("pwm:pv:colour", true);
  } catch { /* storage blocked: the fold is not remembered */ }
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
  const now = Object.fromEntries(["fit", "tile", "scaleX", "scaleY", "offsetX", "offsetY", "rotation", "fillColor", "fillOpacity", ...FX_SHOWN].map(k => [k, raw(k)]));
  const sway = k => `flags.${MODULE_ID}.motion.sway.${k}`;
  const swayRaw = k => ctl.field(sway(k))?.value ?? "";
  const units = esc(globalThis.canvas?.scene?.grid?.units || "ft");
  return `
    ${row(L("Image"), L("ImageHint"), `<div class="pwm-panel-img">${image}${door ? `<button type="button" class="pwm-panel-door" data-tooltip="${esc(L("UseDoorImage"))}">${icon("fa-solid fa-door-closed")}</button>` : ""}</div>`)}
    ${kit.ui.sub("pwm:pv:placement", L("PlacementLegend"), placementRows(now, now.fit || "stretch", door))}
    ${kit.ui.sub("pwm:pv:motion", L("MotionLegend"), motionRows(now, { amount: swayRaw("amount"), speed: swayRaw("speed"), gust: swayRaw("gust") }, units))}
    ${kit.ui.sub("pwm:pv:colour", L("ColourLegend"), `
      ${colourRows(Object.fromEntries(["colourGain", "colourGamma", "colourLift", "saturation", "tint", "brightness"].map(k => [k, raw(k)])), F, k => `<input type="checkbox" name="${F(k)}" ${on(k) ? "checked" : ""}>`, () => colour("tint", LOOK_DEFAULTS.tint))}
    `, { note: " " })}
    ${kit.ui.sub("pwm:pv:alpha", L("AlphaLegend"), `
      ${row(L("AlphaGain"), L("AlphaGainHint"), range("alphaGain", 0, 1, 0.05, LOOK_DEFAULTS.alphaGain))}
      ${row(L("AlphaGamma"), L("AlphaGammaHint"), range("alphaGamma", ALPHA_GAMMA[0], ALPHA_GAMMA[1], 0.05, LOOK_DEFAULTS.alphaGamma))}
      ${row(L("AlphaLift"), L("AlphaLiftHint"), range("alphaLift", 0, 1, 0.05, LOOK_DEFAULTS.alphaLift))}
      ${row(L("AlphaInvert"), L("AlphaInvertHint"), `<input type="checkbox" name="${F("alphaInvert")}" ${on("alphaInvert") ? "checked" : ""}>`)}
    `, { note: " " })}
    <p class="pwm-panel-note">${esc(L("PreviewNote"))}</p>`;
}

function panelWired(el, ctl) {
  el.querySelector(".pwm-panel-door")?.addEventListener("click", ev => { ev.preventDefault(); ctl.setRaw(F("image"), DOOR_IMAGE, "input"); ctl.setRaw(F("image"), DOOR_IMAGE, "change"); });
  // As in the sheet: Drift needs a tiled image, and a pattern always tiles.
  const tile = el.querySelector(`[name="${F("tile")}"]`);
  el._pwmFollowTile = kit.followSelect(el, el, () => ({ value: isPattern(ctl) ? "repeat" : (tile?.value ?? "off") }));
  el.addEventListener("change", e => { if (e.target === tile) el._pwmFollowTile?.(); });
  el.addEventListener("input", e => { if (e.target === tile) el._pwmFollowTile?.(); });
}

/** Source is a field of the sheet alone; the window greys the rows a pattern ignores. */
const isPattern = ctl => ctl.field("source")?.value === "pattern";

function panelRefresh(el, ctl) {
  const v = ctl.values();
  const pat = isPattern(ctl);
  for (const k of ["image", "fit", "tile"]) el.querySelector(`[name="${F(k)}"]`)?.closest(".pwm-row")?.classList.toggle("pwm-locked-by-pattern", pat);
  el._pwmFollowTile?.();
  const note = el.querySelector('[data-pwm-key="pwm:pv:colour"] .pwm-sub-note');
  if (note) note.textContent = `${L("ColourGain")} ${fmt(v.colourGain ?? v.brightness ?? 1)} · ${L("Tint")} ${v.tint || LOOK_DEFAULTS.tint}${v.colourInvert === true || v.colourInvert === "true" ? ` · ${L("ColourInvert")}` : ""}`;
  const an = el.querySelector('[data-pwm-key="pwm:pv:alpha"] .pwm-sub-note');
  if (an) an.textContent = `${L("AlphaLift")} ${fmt(v.alphaLift ?? LOOK_DEFAULTS.alphaLift)} · ${L("AlphaGain")} ${fmt(v.alphaGain ?? LOOK_DEFAULTS.alphaGain)}${Number(v.alphaGamma ?? 1) !== 1 ? ` · ${L("AlphaGamma")} ${fmt(v.alphaGamma)}` : ""}${v.alphaInvert === true || v.alphaInvert === "true" ? ` · ${L("AlphaInvert")}` : ""}`;
}

/** One window serves every wall sheet. Labels are getters: the game's language loads after this module. */
export const pv = kit.preview.define({
  id: "pwm-preview",
  storeKey: `${MODULE_ID}.preview`,
  icon: "fa-solid fa-image",
  size: { width: 820, height: 520 },
  panelWidth: 260,
  card: { width: CARD.width, height: CARD.height, frame: CARD.frame },
  menu: { defaultOf: menuDefaultOf },
  title: ctl => (ctl ? `${L("PreviewTitle")}: ${wallLabel(ctl)}` : L("PreviewTitle")),
  label: ctl => wallLabel(ctl),
  text: {
    tip: () => L("PreviewTip"), cardTip: () => L("CardTip"), popOut: () => L("PopOut"),
    play: () => L("PreviewPlay"), playHint: () => L("PlayCard"),
    following: ({ name }) => game.i18n.format("PENUMBRA_MURALS.Sheet.PreviewFollowing", { wall: name }),
    pinned: ({ name }) => game.i18n.format("PENUMBRA_MURALS.Sheet.PreviewPinned", { wall: name }),
    pin: () => L("PreviewPin"), unpin: () => L("PreviewUnpin"),
    empty: () => L("PreviewNoWall"), emptyHint: () => L("PreviewNoWallHint"),
    cardLabel: () => L("PreviewCardLabel")
  },
  views: [
    { id: "mode", get label() { return L("PreviewView"); }, options: [
      { value: "lit", get label() { return L("ViewLit"); }, get hint() { return L("ViewLitHint"); } },
      { value: "image", get label() { return L("ViewImage"); }, get hint() { return L("ViewImageHint"); } }
    ] },
    { id: "eye", default: true, icon: "fa-solid fa-eye", get label() { return L("EyeLine"); }, get hint() { return L("EyeLineHint"); } },
    { id: "outside", default: true, icon: "fa-regular fa-square", get label() { return L("Outside"); }, get hint() { return L("OutsideHint"); } },
    { id: "snap", default: true, icon: "fa-solid fa-magnet", get label() { return L("Snap"); }, get hint() { return L("SnapHint"); } }
  ],
  toolbar: [{ id: "reset", icon: "fa-solid fa-arrow-rotate-left", get label() { return L("PreviewReset"); }, get hint() { return L("ResetPlacement"); }, run: ctl => ctl.reset() }],
  cardButtons: [{ id: "reset", icon: "fa-solid fa-arrow-rotate-left", get hint() { return L("ResetPlacement"); }, run: ctl => ctl.reset() }],
  mirror: name => name.startsWith(`flags.${MODULE_ID}.`),
  panel, panelWired, panelRefresh,
  draw, handle
});

/** Null while the window is closed, minimised or without a wall. */
export const previewTarget = () => pv.target();
/** For tests. */
export const previewWindow = () => pv.window();

/** The kit owns the `pwm-pv-` class names, so new classes here avoid that prefix. */
export const PREVIEW_CSS = `
.pwm-panel-img { display: flex; align-items: center; gap: 4px; min-width: 0; }
.pwm-panel-img > :is(file-picker, input) { flex: 1 1 auto; min-width: 0; }
.pwm-panel-img > button { flex: 0 0 26px; width: 26px; height: var(--pwm-ctl-h); padding: 0; margin: 0; line-height: 1; }
.pwm-pv-panel .pwm-row > :is(select, color-picker, input[type="color"]) { width: 100%; min-width: 0; height: var(--pwm-ctl-h); }
.pwm-panel-note { margin: 8px 0 0; font-size: var(--font-size-11, 11px); opacity: 0.6; line-height: 1.35; }
`;

export const _test = { snapAxis: kit.preview.snapAxis, turn: kit.preview.turn, scaled, VIEW_KEY: `${MODULE_ID}.preview.view`, POS_KEY: `${MODULE_ID}.preview.position` };
