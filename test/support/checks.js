import { expect, test } from "vitest";

export function check(name, ok, detail = "") {
  test(name, () => { if (!ok) expect.fail(`${name} ${detail}`); });
}
