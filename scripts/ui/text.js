const ROOT = "PENUMBRA_MURALS.Sheet";

export const text = key => game.i18n.localize(`${ROOT}.${key}`);
export const format = (key, data) => game.i18n.format(`${ROOT}.${key}`, data);

const RENAMED = { tile: "Fx_tile", fillColor: "Fill", scaleLink: "LinkScale" };

/** The words of a setting's row, by the panel kit's text keys: `fit`, `fitHint`, `fit_cover`. */
export function rowText(key) {
  const [, name, rest] = /^(.+?)(Hint|_.+)?$/.exec(key);
  return text(`${RENAMED[name] ?? name[0].toUpperCase() + name.slice(1)}${rest ?? ""}`);
}
