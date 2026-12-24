const ROOT = "PENUMBRA_MURALS.Sheet";

export const text = key => game.i18n.localize(`${ROOT}.${key}`);
export const format = (key, data) => game.i18n.format(`${ROOT}.${key}`, data);

/** The words of a setting's row, by the panel kit's text keys: `fit`, `fitHint`, `fit_cover`. */
export const rowText = key => text(key[0].toUpperCase() + key.slice(1));
