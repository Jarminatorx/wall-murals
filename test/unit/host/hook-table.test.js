import { describe, expect, it } from "vitest";
import { failures } from "../../../scripts/core/report.js";
import { initFeatures, listenersOf } from "../../../scripts/host/hook-table.js";

const broken = () => { throw new Error("broken"); };

describe("listenersOf", () => {
  it("gives each hook one listener, which calls the features in list order", () => {
    const calls = [], noting = id => ({ id, hooks: { updateWall: (...args) => calls.push([id, ...args]) } });
    const listeners = listenersOf([noting("first"), { id: "silent" }, noting("second")]);
    expect([...listeners.keys()]).toEqual(["updateWall"]);
    listeners.get("updateWall")("wall", { ds: 1 });
    expect(calls).toEqual([["first", "wall", { ds: 1 }], ["second", "wall", { ds: 1 }]]);
  });

  it("reports a feature that fails and runs the ones after it", () => {
    let ran = 0;
    listenersOf([{ id: "bad", hooks: { canvasReady: broken } }, { id: "good", hooks: { canvasReady: () => ran++ } }]).get("canvasReady")();
    expect(ran).toBe(1);
    expect(failures()).toContainEqual(expect.objectContaining({ key: "bad.canvasReady" }));
  });
});

describe("initFeatures", () => {
  it("registers every setting before the first init, and starts the features after one that fails", () => {
    const order = [], feature = id => ({ id, registerSettings: () => order.push(`${id} settings`), init: () => order.push(`${id} init`) });
    initFeatures([feature("a"), { id: "b", init: broken }, feature("c")]);
    expect(order).toEqual(["a settings", "c settings", "a init", "c init"]);
  });
});
