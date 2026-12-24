import { gridDistance, pxPerUnit } from "../host/canvas.js";
import { eyeOf, floorOf } from "../host/heights.js";

/** Grid squares above the floor, with no token to look from. */
const DEFAULT_EYE = 0.9;

const sees = token => token.document.sight.enabled;

/**
 * Whose eyes, first the main one: the controlled tokens with sight, else the first controlled. With none controlled, a
 * player sees by every token they own with sight, and a GM by none.
 */
export function viewers() {
  const { controlled, placeables } = canvas.tokens;
  if (controlled.length) {
    const seeing = controlled.filter(sees);
    return seeing.length ? seeing : [controlled[0]];
  }
  return game.user.isGM ? [] : placeables.filter(token => token.isOwner && sees(token));
}

export const viewer = () => viewers()[0] ?? null;

/** An elevation, in scene units. `token` null: an eye on the viewed level's floor. */
export const eyeLevelOf = token => (token ? eyeOf(token) : floorOf() + DEFAULT_EYE * gridDistance());

export const eyeLevel = () => eyeLevelOf(viewer());

/** A token's eye in world px. The vision source follows the token as it animates. */
export function eyePoint(token) {
  const { x, y } = token.vision?.data ?? token.center;
  return { x, y, z: eyeLevelOf(token) * pxPerUnit() };
}

/** Selecting a wall releases the token, so the card keeps the one controlled last. */
let lastControlled = null;

/** The eye the card draws, and its token. */
export function cardEye() {
  const last = canvas.tokens.placeables.includes(lastControlled) ? lastControlled : null, token = viewer() ?? last;
  return { eye: eyeLevelOf(token), token };
}

export const lastViewer = {
  id: "lastViewer",
  hooks: {
    controlToken(token, controlled) { if (controlled) lastControlled = token; },
    canvasTearDown() { lastControlled = null; }
  }
};
