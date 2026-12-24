export const rounded = v => Math.round(v * 1000) / 1000;
export const tenths = v => Math.round(v * 10) / 10;

/** A scene without units shows bare numbers. */
export const unitsAfter = ({ units }) => (units ? ` ${units}` : "");
