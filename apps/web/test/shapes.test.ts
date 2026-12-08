// Areas on the grid, and lines drawn by hand.
import { describe, expect, it } from "vitest";
import { DEFAULT_GRID, type AreaKind, type Cone, type Diagonals, type Grid, type Point } from "@criticaltable/shared";
import { cellCenter, hexCenter, toCells, toTable } from "../src/sessionSrc/engine/cells";
import { measure } from "../src/sessionSrc/engine/ruler/measure";
import { areaEnd, areaStart, cellCount, handPath, shapeOf, thin } from "../src/sessionSrc/engine/tools/shapes";

const grid = (g: Partial<Grid> = {}): Grid => ({ ...DEFAULT_GRID, width: 70, height: 70, ...g });
/** In cells, on that grid. */
const at = (x: number, y: number, g = grid()): Point => ({ x: x * g.width + g.xOffset, y: y * g.height + g.yOffset });
const exact = grid({ diagonals: "exact" });
const area = (kind: AreaKind, a: Point, b: Point, angle?: Cone, g = exact) => shapeOf(g, { kind, points: [a, b], angle });

describe("areas", () => {
  it("begin at corners and middles, unless they're free", () => {
    expect(areaStart(grid(), { x: 72, y: 138 }, false)).toEqual(at(1, 2));
    expect(areaStart(grid(), { x: 100, y: 108 }, false)).toEqual(at(1.5, 1.5));
    expect(areaStart(grid(), { x: 100, y: 108 }, true)).toEqual({ x: 100, y: 108 });
  });
  it("reach whole cells, at least one", () => {
    expect(areaEnd(grid(), { kind: "circle" }, at(2, 2), at(4.3, 2), false)).toEqual(at(4, 2));
    expect(areaEnd(grid(), { kind: "circle" }, at(2, 2), at(2.2, 2), false)).toEqual(at(3, 2));
    expect(areaEnd(grid(), { kind: "circle" }, at(2, 2), at(4.3, 2), true)).toEqual(at(4.3, 2));
    expect(areaEnd(grid(), { kind: "square" }, at(2, 2), at(0.1, 2.9), false)).toEqual(at(0, 4));
    const diagonal = areaEnd(grid(), { kind: "cone", angle: 90 }, at(2, 2), at(5, 4.5), false);
    expect(diagonal.x).toBeCloseTo(diagonal.y);                          // it lies across the grid
  });
  it("hold the cells whose middle is in them", () => {
    expect(cellCount(area("circle", at(5, 5), at(9, 5)))).toBe(52);      // a radius of 20 ft
    expect(cellCount(area("square", at(2, 2), at(5, 5)))).toBe(9);
    expect(cellCount(area("square", at(5, 5), at(2, 2)))).toBe(9);
    expect(cellCount(area("line", at(0, 0.5), at(6, 0.5)))).toBe(6);
    expect(cellCount(area("cone", at(2, 5), at(5, 5), 53))).toBe(4);     // from a corner
    expect(cellCount(area("cone", at(2, 5.5), at(5, 5.5), 53))).toBe(5);  // from a side
    expect(cellCount(area("cone", at(2, 5), at(5, 5), 90))).toBe(10);
  });
  it("count diagonals as the table does", () => {
    const by = (diagonals: Diagonals) => grid({ diagonals }), circle = (d: Diagonals, from = 5) => area("circle", at(from, from), at(from + 4, from), undefined, by(d));
    expect((["one", "alternate", "double", "exact"] as const).map(d => cellCount(circle(d)))).toEqual([64, 44, 40, 52]);
    expect(cellCount(area("circle", at(5.5, 5.5), at(6.5, 5.5), undefined, by("alternate")))).toBe(9);       // the first diagonal is 1
    expect((["one", "alternate", "double", "exact"] as const).map(d => circle(d).outline.split("L").length)).toEqual([4, 8, 4, 1]);
    for (const d of ["one", "alternate", "double", "exact"] as const) {
      const g = by(d), label = (kind: AreaKind, to: Point, angle?: Cone) => area(kind, at(5, 5), areaEnd(g, { kind, angle }, at(5, 5), to, false), angle, g).label;
      expect([label("circle", at(8, 8)), label("line", at(8, 8)), label("cone", at(8, 8), 53), label("cone", at(8, 8), 90)])
        .toEqual(Array(4).fill({ one: "15 ft", alternate: "25 ft", double: "30 ft", exact: "20 ft" }[d]));
    }
    const line = (d: Diagonals) => area("line", at(0.5, 0.5), at(4.5, 4.5), undefined, by(d)).label;
    expect([line("one"), line("alternate"), line("double")]).toEqual(["20 ft", "30 ft", "40 ft"]);
    // a quarter of the circle it would be, along the grid and across it
    for (const d of ["one", "alternate", "double"] as const) {
      const g = by(d), end = (to: Point) => areaEnd(g, { kind: "cone", angle: 90 }, at(5, 5), to, false);
      expect(cellCount(area("cone", at(5, 5), end(at(9, 9)), 90, g))).toBeGreaterThanOrEqual(cellCount(circle(d)) / 4);
      expect(cellCount(area("cone", at(5, 5), end(at(9, 5)), 90, g))).toBeGreaterThanOrEqual(cellCount(circle(d)) / 4);
    }
  });
  it("say how big they are, also when cells aren't square or begin elsewhere", () => {
    expect(area("circle", at(5, 5), at(9, 5)).label).toBe("20 ft");
    expect(area("cone", at(5, 5), at(5, 8), 53, grid({ perCell: 1.5, unit: "m" })).label).toBe("4.5 m");
    const g = grid({ width: 100, height: 50, xOffset: 13, yOffset: -7, diagonals: "exact" });
    expect(area("line", at(1, 1.5, g), at(1, 4.5, g), undefined, g).label).toBe("15 ft");
    expect(cellCount(area("circle", at(5, 5, g), at(5, 9, g), undefined, g))).toBe(52);
  });
});

describe("on hexagons", () => {
  const g = grid({ type: "hex" }), c = hexCenter(g, 4, 4);
  /** Its size, and how many hexagons it has, drawn toward a point. */
  const drawn = (kind: AreaKind, to: Point, angle?: Cone, on = g) => { const s = area(kind, c, areaEnd(on, { kind, angle }, c, to, false), angle, on); return [s.label, cellCount(s)]; };
  it("begin in the middle of one, at a corner or the middle of a side", () => {
    expect(areaStart(g, { x: c.x + 2, y: c.y - 1 }, false)).toEqual(c);
    expect(areaStart(g, { x: c.x + 33, y: c.y }, false)).toEqual({ x: c.x + 35, y: c.y });
    const side = areaStart(g, { x: c.x, y: c.y + 28 }, false);
    expect([side.x, side.y]).toEqual([c.x, expect.closeTo(c.y + 30.31, 1)]);
  });
  it("count steps, as the ruler does, whatever counts for diagonals", () => {
    expect(drawn("circle", hexCenter(g, 4, 5))).toEqual(["5 ft", 7]);
    for (const diagonals of ["one", "alternate", "double", "exact"] as const) expect(drawn("circle", hexCenter(g, 4, 6), undefined, grid({ type: "hex", diagonals }))).toEqual(["10 ft", 19]);
    expect(drawn("line", hexCenter(g, 4, 7))).toEqual(["15 ft", 4]);
    expect(drawn("line", hexCenter(g, 8, 4))).toEqual(["20 ft", 5]);                // across: one of each two that touch it
    expect(measure(g, [c, hexCenter(g, 8, 4)]).cells).toBe(4);
    expect(drawn("cone", hexCenter(g, 4, 7), 90)).toEqual(["15 ft", 9]);            // a quarter of the 37 around it
    expect(drawn("cone", hexCenter(g, 7, 5), 90)).toEqual(["15 ft", 9]);
    expect(drawn("cone", hexCenter(g, 4, 7), 53)[1]).toBeGreaterThan(3);
    expect(drawn("square", { x: c.x + 150, y: c.y + 150 })).toEqual(["10 ft", 6]);
  });
});

describe("on isometric grids", () => {
  const g = grid({ type: "isometric", width: 140, height: 70 }), c = cellCenter(g, { x: 700, y: 700 }), k = toCells(g, c);
  /** In diamonds, from the middle of one. */
  const on = (x: number, y: number) => toTable(g, { x: k.x + x, y: k.y + y });
  const drawn = (kind: AreaKind, to: Point, angle?: Cone, d: Diagonals = "one") => {
    const by = grid({ ...g, diagonals: d }), s = area(kind, c, areaEnd(by, { kind, angle }, c, to, false), angle, by);
    return [s.label, cellCount(s)];
  };
  it("begin in the middle of a diamond, at a corner or the middle of a side", () => {
    expect(c).toEqual({ x: 700, y: 735 });
    expect(areaStart(g, { x: 702, y: 703 }, false)).toEqual({ x: 700, y: 700 });
    expect(areaStart(g, { x: 1, y: 36 }, false)).toEqual({ x: 0, y: 35 });
  });
  it("count along the diamonds' sides, by the table's diagonals", () => {
    expect(drawn("circle", on(2, 0))).toEqual(["10 ft", 25]);
    expect(drawn("circle", on(2, 0), undefined, "exact")).toEqual(["10 ft", 13]);
    expect(drawn("circle", on(3, 3), undefined, "alternate")).toEqual(["25 ft", 89]);
    expect(measure(grid({ ...g, diagonals: "alternate" }), [c, on(3, 3)]).cells).toBe(4);
    expect(cellCount(area("square", on(-0.5, -0.5), on(2.5, 2.5), undefined, g))).toBe(9);                // from a corner
    expect(drawn("line", { x: c.x + 280, y: c.y })).toEqual(["10 ft", 3]);       // across the screen: across the diamonds
    expect(drawn("cone", on(3, 0), 90)).toEqual(["15 ft", 15]);
  });
  it("are as flat as the grid", () => {
    expect(area("circle", c, { x: c.x + 140, y: c.y }, undefined, grid({ ...g, diagonals: "exact" })).outline).toBe("M560 735a140 70 0 1 0 280 0a140 70 0 1 0 -280 0Z");
  });
});

it("the middle of a cell", () => {
  expect(cellCenter(grid(), { x: 71, y: 10 })).toEqual({ x: 105, y: 35 });
  expect(cellCenter(grid({ xOffset: 5, yOffset: 5 }), { x: 4, y: 4 })).toEqual({ x: -30, y: -30 });
  const c = cellCenter(grid({ type: "hex" }), { x: 300, y: 300 });
  expect(cellCenter(grid({ type: "hex" }), c)).toEqual(c);
  expect(cellCenter(grid({ type: "isometric", width: 140, height: 70 }), { x: 1, y: 35 })).toEqual({ x: 0, y: 35 });
});

describe("by hand", () => {
  const long = Array.from({ length: 3000 }, (_, i) => ({ x: i, y: Math.sin(i) }));
  it("keeps its ends, and not too many points", () => {
    const t = thin(long, 1, 400);
    expect(t.length).toBeLessThanOrEqual(400);
    expect([t[0]!.x, t[t.length - 1]!.x]).toEqual([0, 2999]);
  });
  it("goes through both ends", () => {
    expect(handPath([{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }])).toBe("M1 2Q3 4 4 5L5 6");
    expect(handPath([])).toBe("");
  });
});
