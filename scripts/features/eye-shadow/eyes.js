import { MAX_EYES } from "../../core/shader/eye-shadow.js";
import { pointRig } from "../../core/shadow/rig.js";
import { pxPerUnit } from "../../host/canvas.js";
import { floorUnder, leanFade, leanPoint } from "../../host/heights.js";
import { eyeShadowOn } from "../../host/settings.js";
import { eyePoint, viewer, viewers } from "../../murals/viewers.js";

/** Scene units. The token test and the old build look from a disc of this radius; the new build draws from a point. */
const EYE_RADIUS = 1;
export const eyeSizePx = () => 2 * EYE_RADIUS * pxPerUnit();

/** The eye's diameter for one mural, in world px. It fades with Wall Profile's lean, to a point out of the lean's range. */
export const eyeSizeAt = (visionSource, doc) => (visionSource ? eyeSizePx() * leanFade(visionSource, doc.c) : 0);

/** Foundry's vision mask; null until Foundry draws it. */
export const visionMask = () => canvas.masks.vision ?? null;

/** A token's eye as a lamp, in world px; null with no viewer or with Token Vision off. */
export function eyeRig(token = viewer()) {
  if (!token || !canvas.visibility.tokenVision) return null;
  const point = eyePoint(token);
  // The level's floor: with the floor at a raised token's own elevation, a low window would sink under it.
  const floor = Math.min(floorUnder(token.vision), token.document.elevation) * pxPerUnit();
  const reach = Math.hypot(canvas.dimensions.width, canvas.dimensions.height);
  const rig = pointRig({ ...point, floor, radius: reach });
  return { rig, eye: { x: rig.x, y: rig.y, z: rig.z }, token };
}

export const eyeRigs = () => (canvas.visibility.tokenVision ? viewers().slice(0, MAX_EYES).map(token => eyeRig(token)) : []);

/** Where the eye looks over walls from, as a lamp; its own place for a token with no sight. */
export function leanRig({ rig, token }) {
  const lean = token.vision && leanPoint(token.vision);
  return lean ? { ...rig, x: lean.x, y: lean.y } : rig;
}

/** Whether the eye's line of sight, as Foundry has it, reaches the point. */
export function losReaches({ token }, { x, y }) {
  const los = token.vision?.los;
  return !los || los.contains(x, y);
}

/** Whether the eye shadow has a viewer and a mask to draw in. */
export const active = () => eyeShadowOn() && !!visionMask() && eyeRigs().length > 0;

let failed = false;

/** Told by each draw. After one that failed, the murals' answers to other modules are those of an eye shadow at rest. */
export const drawFailed = value => { failed = value; };
export const hasFailed = () => failed;
export const runs = () => !failed && active();
