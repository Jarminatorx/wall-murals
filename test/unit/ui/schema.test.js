import { expect, test } from "vitest";
import { storedValue } from "../../../node_modules/panel-kit/lib/settings.js";
import { MURAL_FLAGS, readFlag, SWAY_FLAGS } from "../../../scripts/core/flag-schema.js";
import { muralSchema } from "../../../scripts/ui/wall-section/schema.js";

const FLAGS = { ...MURAL_FLAGS, ...Object.fromEntries(Object.entries(SWAY_FLAGS).map(([key, flag]) => [`sway.${key}`, flag])) };
const PROBES = {
  number: ({ min, max, round }) => [0, 1, -1, 0.5, 3, 9999, -9999, ...[min, max].filter(Number.isFinite).flatMap(n => [n, n - 1, n + 1])].filter(n => !round || Number.isInteger(n)),
  bool: () => [true, false],
  choice: ({ options }) => [...options, "sneeze"],
  text: () => ["window.webp", "@door"],
  colour: () => ["#336699"]
};

test("the window's settings name every flag of the reader and no other", () => {
  expect(muralSchema.settings.map(({ key }) => key)).toEqual(Object.keys(FLAGS));
  expect(["image", "sway.amount"].map(muralSchema.name)).toEqual(["flags.wall-murals.mural.image", "flags.wall-murals.motion.sway.amount"]);
});

test.each(muralSchema.settings)("$key is taken as the reader reads it", ({ key, stored }) => {
  const flag = FLAGS[key], values = [...PROBES[flag.kind](flag), undefined, null, ""];
  expect(values.map(value => storedValue(stored, value))).toEqual(values.map(value => readFlag(flag, value)));
});
