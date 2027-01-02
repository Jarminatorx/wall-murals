import { beforeEach, describe, expect, it, vi } from "vitest";

const walls = vi.hoisted(() => []);
const door = vi.hoisted(() => ({ now: null }));
vi.mock("../../../scripts/host/canvas.js", () => ({ gridSize: () => 100, pxPerUnit: () => 20, viewedWalls: () => walls, gridDistance: () => 5 }));
vi.mock("../../../scripts/host/heights.js", () => ({ wallBounds: doc => ({ bottom: 0, top: doc.top ?? Infinity }) }));
vi.mock("../../../scripts/host/slow-doors.js", () => ({ doorPiecesOf: doc => (doc.door ? door.now : null), isDoorMoving: () => false, isMoving: () => false }));
vi.mock("../../../scripts/murals/heights.js", () => ({
  heightOfPicture: () => null, muralTop: () => 20, wallHeights: () => ({ bottom: 0, top: 20 }), wallLength: ({ c: [ax, ay, bx, by] }) => Math.hypot(bx - ax, by - ay) / 20
}));
vi.mock("../../../scripts/murals/images/copies.js", () => ({ readyCopy: () => ({ texture: { width: 64, height: 64 } }), dropOldPatterns() {}, keepOnly() {} }));
vi.mock("../../../scripts/murals/images/textures.js", () => ({ pictureSize: () => ({ w: 64, h: 64 }) }));
vi.mock("../../../scripts/murals/quality.js", () => ({ quality: () => ({ image: 1024 }) }));

const { current, rebuild } = await import("../../../scripts/murals/list.js");

const plain = (id, c, more = {}) => ({ id, c, light: 20, door: 0, flags: {}, ...more });
const mural = (id, c, flags, more = {}) => plain(id, c, { ...more, flags: { "wall-murals": { mural: { image: "gate.webp", ...flags }, ...more.motion } } });

beforeEach(() => {
  vi.stubGlobal("CONST", { EDGE_SENSE_TYPES: { NORMAL: 20 }, WALL_DOOR_STATES: { CLOSED: 0, OPEN: 1 } });
  walls.length = 0;
});

describe("a door's murals and the walls beside it", () => {
  const LEFT = [0, 800, 600, 800], RIGHT = [1000, 800, 2000, 800], DOORWAY = [600, 800, 1000, 800];
  const leaf = segment => ({ state: "moving", live: true, doorway: { bottom: 0, top: 10 }, pieces: [{ segment, u: [0, 1] }], bars: [] });
  const wayOf = tag => current().find(({ id }) => id === `gate#${tag}`).mural.way;

  it("shut: one line with the wall above, which stands beside neither", () => {
    walls.push(plain("left", LEFT), plain("right", RIGHT, { top: 15 }), mural("gate", DOORWAY, {}, { door: 1 }));
    door.now = leaf(DOORWAY);
    rebuild();
    expect(current().map(({ id }) => id)).toEqual(["gate#0", "gate#above"]);
    expect(new Set(current().map(({ group }) => group)).size).toBe(1);
    for (const tag of ["0", "above"]) expect(wayOf(tag)).toEqual({ ax: 600, ay: 800, ex: 1, ey: 0, len: 400, start: { reach: 600, bottom: 0, top: 1e6 }, end: { reach: 1000, bottom: 0, top: 300 }, lintel: null });
  });

  it("swung: the wall above stands beside the leaf too", () => {
    walls.push(plain("left", LEFT), mural("gate", DOORWAY, {}, { door: 1 }));
    door.now = leaf([600, 800, 900, 1050]);
    rebuild();
    expect(wayOf("0")).toMatchObject({ end: null, lintel: [0, 0, 200, 400] });
    expect(wayOf("above").lintel).toBe(null);
  });

  it("see-through Fill above the doorway only thins the light", () => {
    walls.push(plain("left", LEFT), mural("gate", DOORWAY, { fillTransparency: 0.5 }, { door: 1 }));
    door.now = leaf([600, 800, 900, 1050]);
    rebuild();
    expect(wayOf("0").lintel).toBe(null);
  });

  it("with Slow Doors' bars: theirs are a line of their own", () => {
    walls.push(plain("left", LEFT), plain("right", RIGHT), mural("gate", DOORWAY, {}, { door: 1 }));
    door.now = { ...leaf(DOORWAY), bars: [{ segment: [600, 800, 620, 800] }, { segment: [980, 800, 1000, 800] }] };
    rebuild();
    expect(current().map(({ id, group }) => [id, group])).toEqual([["gate#0", "gate:g0"], ["gate#above", "gate:g0"], ["gate#bar0", "gate:b0"], ["gate#bar1", "gate:b0"]]);
    expect(wayOf("bar0").start.reach).toBe(600);
  });

  it("a neighbour that lets light by, or a mural, is none", () => {
    walls.push(plain("left", LEFT, { light: 0 }), mural("right", RIGHT, {}), mural("gate", DOORWAY, {}, { door: 1 }));
    door.now = leaf(DOORWAY);
    rebuild();
    expect(wayOf("0")).toMatchObject({ start: null, end: null });
  });
});

describe("a wall's motions", () => {
  it("start from the picture as placed once it has stood still", () => {
    vi.useFakeTimers({ toFake: ["performance", "Date"] });
    const turn = spin => { walls.splice(0, 1, mural("sign", [0, 0, 400, 0], { spin })); rebuild(); return current()[0].mural.look.rotation; };
    turn(0);
    vi.advanceTimersByTime(5000);
    expect(turn(45)).toBeCloseTo(0, 3);
    vi.advanceTimersByTime(1000);
    expect(turn(45)).toBeCloseTo(45, 3);
    expect(turn(5)).toBeCloseTo(45, 3);
    expect(turn(0)).toBeCloseTo(0, 3);
    vi.useRealTimers();
  });
});
