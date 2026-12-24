/**
 * The view through glass: copies the finished picture, then shows it again, tinted and frosted, over the floor beyond
 * each pane. The copy holds only what is already on screen, so it can reveal nothing hidden.
 */

import { MODULE_ID } from "../../core/ids.js";
import { keepBefore } from "../../host/gpu.js";
import { GlassView, stats } from "./view.js";

let view = null;

function attach(eyeShadow) {
  detach();
  view = new GlassView(eyeShadow);
  view.name = `${MODULE_ID}.glassView`;
  // Just under Foundry's interface, so targets, names and bars stay whole. Foundry sorts this group, and the order holds at an equal zIndex.
  const { interface: ui } = canvas;
  view.zIndex = ui.zIndex;
  keepBefore(ui.parent, view, ui);
}

function detach() {
  view?.parent?.removeChild(view);
  view?.destroy();
  view = null;
}

/** `eyeShadow` says what it draws of the view itself: { covers, tintsView, seenMask, overlayMask }. */
export const glassView = eyeShadow => ({
  id: "glassView",
  hooks: {
    canvasReady: () => attach(eyeShadow),
    canvasTearDown: detach
  },
  report: () => ({ glassView: { ...stats } })
});
