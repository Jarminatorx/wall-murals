// The wall window's Mural section. Its fields are the one source of truth: the card and the preview window read them and
// write to them. Edits show on the canvas at once, and closing without saving takes them back.

import { errorOnce } from "../../core/report.js";
import { LOOK_DEFAULTS } from "../../core/look/look.js";
import { muralField } from "../../host/flags.js";
import { onHook } from "../../host/hook-table.js";
import { muralFlags } from "../../murals/list.js";
import { cardEye } from "../../murals/viewers.js";
import { readCard } from "../card/reading.js";
import { kit } from "../panel.js";
import { preview } from "../preview-window/index.js";
import { resetValueOf } from "../rows.js";
import { text } from "../text.js";
import { doorField, fieldOf, readForm } from "./form.js";
import { keepAligned, keepPlaced, openWithoutFade } from "./layout.js";
import { previewOnCanvas } from "./live-preview.js";
import { sectionHtml } from "./markup.js";
import { lockForDoor, showRelevance } from "./relevance.js";
import { statusLine } from "./status.js";
import { lockTop } from "./top-lock.js";
import { readyDefaultImage, wireTurnOn } from "./turn-on.js";

/** Aborted as a window closes, and as it is drawn again: Foundry keeps the form, so listeners on it would pile up. */
const open = new WeakMap();

const RESET = { fit: "stretch", tile: "off", scaleX: "", scaleY: "", offsetX: "", offsetY: "", rotation: "" };

async function resetPlacement(card) {
  const sure = await foundry.applications.api.DialogV2.confirm({ window: { title: text("ResetTitle") }, content: `<p>${text("ResetWarning")}</p>`, modal: true });
  if (sure) card.set(RESET);
}

/** The eye line follows the selected token's eyes. These hooks fire often, so the card redraws only when the eyes move. */
function followEyes(card, signal) {
  const eyes = () => { const { token, eye } = cardEye(); return `${token?.document.id}:${eye.toFixed(3)}`; };
  let was = eyes();
  const check = () => {
    const now = eyes();
    if (now === was) return;
    was = now;
    card.changed();
  };
  for (const hook of ["controlToken", "updateToken", "refreshToken", "canvasLevelChanged"]) onHook(hook, check, signal);
}

/** Previews the form on the canvas, at most once a frame. */
function canvasPreview({ doc, read, signal }) {
  let frame = 0;
  // A frame still due would land after the close and stick to the wall.
  signal.addEventListener("abort", () => cancelAnimationFrame(frame));
  return () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      previewOnCanvas(doc.id, read());
    });
  };
}

function followEdits({ app, form, section, read, signal }, status, showOnCanvas) {
  const refresh = () => {
    const values = read();
    showRelevance(section, values);
    lockForDoor(section, values);
    lockTop(form, values);
  };
  const onEdit = event => {
    refresh();
    status.showSoon();
    if (section.contains(event.target)) showOnCanvas();
  };
  form.addEventListener("input", onEdit, { signal });
  form.addEventListener("change", onEdit, { signal });
  refresh();
  // Slow Doors and Wall Profile add their rows in the same hook, some of them after this.
  const late = setTimeout(() => {
    refresh();
    kit.refit(app);
  }, 0);
  signal.addEventListener("abort", () => clearTimeout(late));
  doorField(form)?.addEventListener("change", () => kit.refit(app), { signal });
}

function build(app, form) {
  const doc = app.document, closing = new AbortController(), { signal } = closing;
  open.set(app, closing);
  const section = document.createElement("fieldset"), card = preview.control(app), read = () => readForm(form, doc);
  section.className = "pwm-section pwm-mural";
  section.dataset.pwmKey = "pwm:main";
  section.innerHTML = sectionHtml(doc);
  openWithoutFade(section);
  keepPlaced(form, section, signal);
  kit.ui.finish(app, form, section);
  kit.menu.basic(section, { defaultOf: resetValueOf });
  keepAligned(form, section, signal);

  const sheet = { app, doc, form, section, card, read, signal }, status = statusLine(sheet);
  const imageLoaded = () => {
    card.changed();
    status.show();
  };
  card.readCard = now => readCard(doc, read(), { now, onLoad: imageLoaded });
  preview.bind(app, {
    root: section, scope: form, defaults: LOOK_DEFAULTS, name: muralField, values: read, reset: resetPlacement,
    live: () => fieldOf(section, "enabled").checked
  });
  wireTurnOn(sheet);
  followEdits(sheet, status, canvasPreview(sheet));
  followEyes(card, signal);
  // Slow Doors saves its door fields at once, so the wall changes while the window is open.
  onHook("updateWall", changed => {
    if (changed.id !== doc.id) return;
    card.changed();
    status.showSoon();
  }, signal);
  // An image may finish loading after the status has looked.
  onHook("penumbraWallMurals.maskChanged", status.showSoon, signal);
  status.show();
  status.showSoon();
  kit.refit(app);
  kit.keepScroll(app, form);
}

function addSection(app, form) {
  if (!game.user.isGM || form.querySelector("fieldset.pwm-mural")) return;
  open.get(app)?.abort();
  try { build(app, form); }
  catch (err) { errorOnce("wall-section", "the wall window has no Mural section: it failed", err); }
}

export const wallSection = {
  id: "wallSection",
  hooks: {
    renderWallConfig(app, form) {
      if (!muralFlags(app.document)) readyDefaultImage();
      addSection(app, form);
    },
    closeWallConfig(app) {
      open.get(app)?.abort();
      preview.drop(app);
      // A save has already written the flags.
      previewOnCanvas(app.document.id, null);
    }
  }
};
