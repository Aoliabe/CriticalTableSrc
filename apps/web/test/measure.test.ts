// How far a path is, by the table's grid.
import { describe, expect, it } from "vitest";
import { DEFAULT_GRID, type Grid, type Point } from "@criticaltable/shared";
import { hexCenter } from "../src/sessionSrc/engine/cells";
import { measure } from "../src/sessionSrc/engine/ruler/measure";

const grid = (g: Partial<Grid> = {}): Grid => ({ ...DEFAULT_GRID, width: 70, height: 70, xOffset: 0, yOffset: 0, perCell: 5, unit: "ft", type: "orthogonal", diagonals: "one", ...g });
/** A path in cells, as centers in table pixels. */
const path = (...cells: [number, number][]): Point[] => cells.map(([x, y]) => ({ x: x * 70 + 35, y: y * 70 + 35 }));
const cells = (g: Partial<Grid>, ...p: [number, number][]) => measure(grid(g), path(...p)).cells;

describe("squares", () => {
  it.each([["one", 3], ["double", 6], ["alternate", 4]] as const)("three diagonals, %s: %i", (diagonals, n) => {
    expect(cells({ diagonals }, [0, 0], [3, 3])).toBe(n);
  });
  it("exact is the straight line", () => expect(cells({ diagonals: "exact" }, [0, 0], [3, 4])).toBe(5));
  it("straight costs the same under any rule", () => {
    for (const diagonals of ["one", "double", "alternate", "exact"] as const) expect(cells({ diagonals }, [0, 0], [0, 4])).toBe(4);
  });
  it("alternating goes on over the turns of a path", () => {
    expect(cells({ diagonals: "alternate" }, [0, 0], [1, 1], [2, 2])).toBe(3);             // 1 + 2
    expect(cells({ diagonals: "alternate" }, [0, 0], [1, 1], [4, 1], [5, 2])).toBe(6);     // 1 + 3 + 2
  });
  it("a token a little off its cell counts as in it", () => {
    expect(measure(grid(), [{ x: 35, y: 35 }, { x: 35 + 70 * 2 + 20, y: 30 }]).cells).toBe(2);
  });
});

describe("isometric", () => {
  it("steps go along the diamond's axes", () => {
    const g = grid({ type: "isometric", width: 70, height: 35 });
    expect(measure(g, [{ x: 0, y: 0 }, { x: 35, y: 17.5 }]).cells).toBe(1);
    expect(measure(g, [{ x: 0, y: 0 }, { x: 70, y: 0 }]).cells).toBe(1);                   // two axes at once
    expect(measure(g, [{ x: 0, y: 0 }, { x: 105, y: 52.5 }]).cells).toBe(3);
  });
  it("and count diagonals as squares do", () => {
    const g = (diagonals: Grid["diagonals"]) => grid({ type: "isometric", width: 70, height: 35, diagonals });
    expect(measure(g("double"), [{ x: 0, y: 0 }, { x: 70, y: 0 }]).cells).toBe(2);
    expect(measure(g("alternate"), [{ x: 0, y: 0 }, { x: 210, y: 0 }]).cells).toBe(4);
  });
});

describe("hexagons", () => {
  const steps = (g: Grid, a: [number, number], b: [number, number]) => measure(g, [hexCenter(g, ...a), hexCenter(g, ...b)]).cells;
  it.each([
    ["down the column", [2, 1], [2, 4], 3], ["next column, same row", [2, 1], [3, 1], 1], ["next column, row above", [2, 1], [3, 0], 1],
    ["across", [0, 0], [4, 0], 4], ["across and down", [0, 0], [4, 2], 4], ["far down", [0, 0], [4, 5], 7], ["the same", [3, 3], [3, 3], 0],
  ] as const)("%s", (_what, a, b, n) => {
    for (const g of [grid({ type: "hex" }), grid({ type: "hex", xOffset: 23, yOffset: -31 }), grid({ type: "hex", width: 90, height: 60 })]) {
      expect(steps(g, [...a], [...b])).toBe(n);
      expect(steps(g, [...b], [...a])).toBe(n);
    }
  });
  it("a point a little off belongs to the nearest one", () => {
    const g = grid({ type: "hex" }), c = hexCenter(g, 3, 2);
    for (const [dx, dy] of [[12, 0], [-12, 0], [0, 14], [8, -10]] as const) expect(measure(g, [c, { x: c.x + dx, y: c.y + dy }]).cells).toBe(0);
  });
});

describe("the words", () => {
  const say = (g: Partial<Grid>, ...p: [number, number][]) => { const m = measure(grid(g), path(...p)); return [m.text, m.detail]; };
  it("feet, meters, one cell, parts of a cell", () => {
    expect(say({}, [0, 0], [2, 0])).toEqual(["10 ft", "2 cells"]);
    expect(say({ unit: "m", perCell: 1.5 }, [0, 0], [1, 0])).toEqual(["1.5 m", "1 cell"]);
    expect(say({ diagonals: "exact" }, [0, 0], [1, 1])).toEqual(["7.1 ft", "1.4 cells"]);
    expect(say({}, [0, 0])).toEqual(["0 ft", "0 cells"]);
  });
});
