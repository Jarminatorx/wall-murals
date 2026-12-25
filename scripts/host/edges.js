// A wall has one edge, wallDoc.edge, which the collection of each level the wall is in holds under the edge's id. Foundry works
// crossings out again on the next sweep after an edge is added or removed.

const collectionsWith = edge => canvas.scene.levels.map(level => level.edges).filter(edges => edges.get(edge.id) === edge);

/** Puts edges beside a wall's own, one for each { id, a, b, sight }: they block sight alone. Returns the function that takes them out. */
export function addSightEdges(wallDoc, specs) {
  const own = wallDoc.edge, collections = collectionsWith(own), { NONE } = CONST.EDGE_SENSE_TYPES;
  for (const { id, a, b, sight } of specs) {
    const edge = new foundry.canvas.geometry.edges.Edge(a, b, { id, object: own.object, type: "wall", direction: own.direction, light: NONE, sight, sound: NONE, move: NONE });
    for (const edges of collections) edges.set(id, edge);
  }
  return () => { for (const edges of collections) for (const { id } of specs) edges.delete(id); };
}

const saved = new WeakMap();   // edge → { sight?, light? }, its own values

/** Sets what a wall's edge does to "sight" or "light" on this client; `value` null gives it its own back. Returns whether it changed. */
export function overrideSense(wallDoc, sense, value) {
  const edge = wallDoc.edge, own = saved.get(edge) ?? {};
  const held = sense in own;
  if (value === null) {
    if (!held) return false;
    edge[sense] = own[sense];
    delete own[sense];
    return true;
  }
  if (held && edge[sense] === value) return false;
  if (!held) saved.set(edge, { ...own, [sense]: edge[sense] });
  edge[sense] = value;
  return true;
}

export function isOverridden(wallDoc) {
  const own = saved.get(wallDoc.edge);
  return !!own && Object.keys(own).length > 0;
}
