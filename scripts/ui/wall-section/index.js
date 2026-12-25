// The wall window's Mural section. The panel kit's host places it, and its session holds the values: the card and the
// preview window read them there and write to the section's fields.

import { MODULE_ID } from "../../core/ids.js";
import { LOOK_DEFAULTS } from "../../core/look/look.js";
import { contribute, hosts, offerHost } from "../../../node_modules/panel-kit/host/index.js";
import { muralField } from "../../host/flags.js";
import { answerWallProfile } from "../../host/heights.js";
import { onHook } from "../../host/hook-table.js";
import { savesWallWindow } from "../../host/slow-doors.js";
import { muralFlags } from "../../murals/list.js";
import { cardEye } from "../../murals/viewers.js";
import { readCard } from "../card/reading.js";
import { kit } from "../panel.js";
import { preview } from "../preview-window/index.js";
import { resetValueOf } from "../rows.js";
import { text } from "../text.js";
import { keepAligned, openWithoutFade } from "./layout.js";
import { forgetPreview, showOnCanvas } from "./live-preview.js";
import { buildSection, gapUpDefault } from "./markup.js";
import { fieldOf, showRelevance } from "./relevance.js";
import { muralSchema } from "./schema.js";
import { statusLine } from "./status.js";
import { topLock } from "./top-lock.js";
import { followTurnOn, readyDefaultImage, wireDoorImage } from "./turn-on.js";
import { DOOR, field, heldMural, onDoor, readValues } from "./values.js";

const PLACEMENT = ["fit", "tile", "scaleX", "scaleY", "offsetX", "offsetY", "rotation"];

async function resetPlacement(session) {
  const sure = await foundry.applications.api.DialogV2.confirm({ window: { title: text("ResetTitle") }, content: `<p>${text("ResetWarning")}</p>`, modal: true });
  if (sure) session.setMany(Object.fromEntries(PLACEMENT.map(key => [field(key), null])));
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

const isUndone = ({ origin }) => origin === "restore" || origin === "rejected";

/** Shows each edit on the canvas, at most once a frame. */
function followOnCanvas(host, read, signal) {
  let frame = 0;
  signal.addEventListener("abort", () => cancelAnimationFrame(frame));
  const show = () => {
    frame = 0;
    showOnCanvas(host, read());
  };
  return host.session.subscribe(changes => {
    if (!changes.some(({ name }) => name.startsWith(muralField())) && !muralFlags(host.document)) return;
    // The window may close before the next frame, and what it takes back has no save to announce it.
    if (changes.some(isUndone)) show();
    else frame ||= requestAnimationFrame(show);
  });
}

/** A door keeps its own height. */
function lockHeightFit(section, door) {
  const fit = fieldOf(section, "fit"), height = fit.querySelector('option[value="height"]');
  height.disabled = door;
  if (door && height.selected) fit.value = "";
}

function followGapUp(session, section) {
  const box = fieldOf(section, "patternGapY");
  return session.subscribe(() => {
    box.placeholder = box.dataset.wmDefault = String(gapUpDefault(heldMural(session)));
    if (box.value === "") kit.setFieldValue(box, "");
  }, [field("patternGap")]);
}

/** The section as a wall or a door has it. Returns what takes it away. */
function draw(target, host) {
  const { app, document: doc, session } = host, closing = new AbortController(), { signal } = closing;
  const section = buildSection(session), card = preview.control(app), read = () => readValues(session), lock = topLock(host);
  target.replaceChildren(section);
  openWithoutFade(section);
  lockHeightFit(section, onDoor(session));
  kit.ui.finish(app, section);
  kit.menu.basic(section, { defaultOf: resetValueOf });
  keepAligned(app.element, section, signal);

  const status = statusLine({ host, section, read, signal });
  const imageLoaded = () => {
    card.changed();
    status.show();
  };
  card.readCard = now => readCard(doc, read(), { now, onLoad: imageLoaded });
  preview.bind(app, {
    root: section, scope: app.element, defaults: LOOK_DEFAULTS, name: muralField, values: read, reset: () => resetPlacement(session),
    live: () => read().enabled
  });
  const refresh = () => {
    const values = read();
    if (showRelevance(section, values)) host.fit();
    lock.follow(values);
  };
  refresh();
  wireDoorImage(host, section);
  const releases = [
    lock.release, followTurnOn(host, fieldOf(section, "enabled")), followGapUp(session, section), followOnCanvas(host, read, signal),
    session.subscribe(() => {
      refresh();
      card.changed();
      status.showSoon();
    })
  ];
  followEyes(card, signal);
  // A macro may change what no field shows.
  onHook("updateWall", changed => {
    if (changed.id !== doc.id) return;
    card.changed();
    status.showSoon();
  }, signal);
  // An image may finish loading after the status has looked.
  onHook("wallMurals.maskChanged", status.showSoon, signal);
  status.show();
  status.showSoon();
  return () => {
    closing.abort();
    for (const release of releases) release();
  };
}

/** A door has rows, defaults and hints of its own, so the section is drawn again as a wall becomes one. */
function followDoor(target, host) {
  const { session } = host;
  let door = onDoor(session), remove = draw(target, host);
  const unsubscribe = session.subscribe(() => {
    if (onDoor(session) === door) return;
    door = !door;
    remove();
    remove = draw(target, host);
    host.fit();
  }, [DOOR]);
  return () => {
    unsubscribe();
    remove();
  };
}

const muralSection = {
  ref: { module: MODULE_ID, id: "mural" },
  window: "wall",
  place: "end",
  schema: muralSchema,
  when: () => game.user.isGM,
  mount(target, host) {
    const { app, document: doc } = host;
    if (!muralFlags(doc)) readyDefaultImage();
    const stop = followDoor(target, host), keepScroll = () => kit.keepScroll(app, app.element);
    keepScroll();
    const release = host.onRedraw(keepScroll);
    return {
      destroy() {
        release();
        stop();
        preview.drop(app);
        forgetPreview(host);
      }
    };
  }
};

/** Runs as the module loads, before any copy of the kit is asked for the host. */
export function offerWallWindow() {
  offerHost({ module: MODULE_ID, words: { get rejected() { return text("Rejected"); }, get restore() { return text("RestoreFailed"); } } });
}

export const wallSection = {
  id: "wallSection",
  init: () => contribute(muralSection),
  hooks: {
    setup: answerWallProfile,
    ready() {
      if (savesWallWindow()) hosts().standDown("wall", "this Slow Doors saves the wall window itself");
    }
  }
};
