import { MODULE_ID } from "../../core/ids.js";
import { isMuralsField } from "../../host/flags.js";
import { kit } from "../panel.js";
import { resetValueOf } from "../rows.js";
import { format, text } from "../text.js";
import { CARD, draw } from "./draw.js";
import { handle } from "./handle.js";
import { panel, panelRefresh, panelWired } from "./panel.js";

const wallName = ctl => format("PreviewWall", { id: ctl.doc.id });

// The game's language loads after this module, so every label is read when it is shown.
const withWords = (part, label, hint) => Object.defineProperties(part, { label: { get: () => text(label) }, hint: { get: () => text(hint) } });

const reset = () => withWords({ id: "reset", icon: "fa-solid fa-arrow-rotate-left", run: ctl => ctl.reset() }, "PreviewReset", "ResetPlacement");

/** The wall window's card, and the one preview window that follows whichever wall window was used last. */
export const preview = kit.preview.define({
  id: "pwm-preview",
  storeKey: `${MODULE_ID}.preview`,
  icon: "fa-solid fa-image",
  size: { width: 820, height: 520 },
  panelWidth: 260,
  card: CARD,
  menu: { defaultOf: resetValueOf },
  title: ctl => (ctl ? `${text("PreviewTitle")}: ${wallName(ctl)}` : text("PreviewTitle")),
  label: wallName,
  text: {
    tip: () => text("PreviewTip"), cardTip: () => text("CardTip"), popOut: () => text("PopOut"),
    play: () => text("PreviewPlay"), playHint: () => text("PlayCard"),
    following: ({ name }) => format("PreviewFollowing", { wall: name }),
    pinned: ({ name }) => format("PreviewPinned", { wall: name }),
    pin: () => text("PreviewPin"), unpin: () => text("PreviewUnpin"),
    empty: () => text("PreviewNoWall"), emptyHint: () => text("PreviewNoWallHint"),
    cardLabel: () => text("PreviewCardLabel")
  },
  views: [
    { id: "mode", get label() { return text("PreviewView"); }, options: [
      withWords({ value: "lit" }, "ViewLit", "ViewLitHint"),
      withWords({ value: "image" }, "ViewImage", "ViewImageHint")
    ] },
    withWords({ id: "eye", default: true, icon: "fa-solid fa-eye" }, "EyeLine", "EyeLineHint"),
    withWords({ id: "outside", default: true, icon: "fa-regular fa-square" }, "Outside", "OutsideHint"),
    withWords({ id: "snap", default: true, icon: "fa-solid fa-magnet" }, "Snap", "SnapHint")
  ],
  toolbar: [reset()],
  cardButtons: [reset()],
  mirror: isMuralsField,
  panel, panelWired, panelRefresh,
  draw, handle
});
