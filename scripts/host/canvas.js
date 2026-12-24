export const pxPerUnit = () => canvas.dimensions.distancePixels;

/** One grid square: in world px, and in scene units. */
export const gridSize = () => canvas.dimensions.size;
export const gridDistance = () => canvas.dimensions.distance;

/** Screen px per world px. */
export const zoom = () => canvas.stage.scale.x;

/** The scene without its padding, [x, y, w, h] in world px. */
export function sceneRect() {
  const { x, y, width, height } = canvas.dimensions.sceneRect;
  return [x, y, width, height];
}

/** The view, [x, y, w, h] in world px, with `margin` as a share of its size on each side. */
export function viewRect(margin = 0) {
  const { pivot } = canvas.stage, { screen } = canvas.app.renderer;
  const w = screen.width / zoom(), h = screen.height / zoom();
  return [pivot.x - w * (0.5 + margin), pivot.y - h * (0.5 + margin), w * (1 + 2 * margin), h * (1 + 2 * margin)];
}

/** The view now: screen = world × (a, d) + (tx, ty). */
export function viewTransform() {
  const { scale, position, pivot } = canvas.stage;
  return { a: scale.x, d: scale.y, tx: position.x - pivot.x * scale.x, ty: position.y - pivot.y * scale.y };
}

/** The walls on the viewed level. */
export const viewedWalls = () => canvas.walls.placeables.map(wall => wall.document);

/** `wall`: a document, a placeable or an id. */
export const wallDocOf = wall => (typeof wall === "string" ? canvas.scene.walls.get(wall) : wall?.document ?? wall);

export const lightSources = () => canvas.effects.lightSources.values();
