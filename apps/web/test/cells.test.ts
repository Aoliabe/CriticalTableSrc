// Tokens on the grid's cells: squares, diamonds and hexagons.
import { describe, expect, it } from "vitest";
import { DEFAULT_GRID, type Grid } from "@criticaltable/shared";
import { cellOutline, centerOf, cornerFor, hexCenter, snap, step } from "../src/sessionSrc/engine/cells";

const one = { size: 1 };

describe("tokens on squares", () => {
  const g: Grid = { ...DEFAULT_GRID, width: 50, height: 40, xOffset: 10 };
  it("snap by their corner, whatever their size", () => {
    expect([snap(g, one, { x: 72, y: 45 }), snap(g, { size: 2 }, { x: 72, y: 45 }), cornerFor(g, 1, { x: 72, y: 45 })])
      .toEqual([{ x: 60, y: 40 }, { x: 60, y: 40 }, { x: 60, y: 40 }]);
    expect(step(g, one, { x: 60, y: 40 }, 1, 0)).toEqual({ x: 110, y: 40 });
  });
});

describe("tokens on diamonds", () => {
  const g: Grid = { ...DEFAULT_GRID, type: "isometric", width: 100, height: 50 };
  it("stand in their middle; a token of 2 on the corner of four", () => {
    expect(snap(g, one, { x: -40, y: 5 })).toEqual({ x: -50, y: 0 });                 // the diamond whose middle is 0, 25
    expect(centerOf(g, { size: 2 }, snap(g, { size: 2 }, { x: -90, y: 5 }))).toEqual({ x: 0, y: 50 });
  });
  it("go along the diamonds' sides with the arrows", () => {
    const from = { x: -50, y: 0 };
    expect([step(g, one, from, 1, 0), step(g, one, from, 0, -1), step(g, one, from, -1, 0), step(g, one, from, 0, 1)])
      .toEqual([{ x: 0, y: 25 }, { x: 0, y: -25 }, { x: -100, y: -25 }, { x: -100, y: 25 }]);
  });
});

describe("tokens on hexagons", () => {
  const g: Grid = { ...DEFAULT_GRID, type: "hex", width: 60, height: 52 };
  it("stand in their middle, and keep the row going right or left", () => {
    const m = hexCenter(g, 2, 3), at = snap(g, one, { x: m.x - 30 + 9, y: m.y - 26 - 7 });
    expect(centerOf(g, one, at)).toEqual({ x: Math.round(m.x * 100) / 100, y: Math.round(m.y * 100) / 100 });
    const right = centerOf(g, one, step(g, one, at, 1, 0)), down = centerOf(g, one, step(g, one, at, 0, 1)), r = hexCenter(g, 3, 3), d = hexCenter(g, 2, 4);
    expect([right.x, right.y, down.x, down.y]).toEqual([r.x, r.y, d.x, d.y].map(v => Math.round(v * 100) / 100));
  });
});

describe("a moved map", () => {
  it("puts its corner on the grid's", async () => {
    const { onGrid } = await import("../src/sessionSrc/engine/cells");
    const g = { ...DEFAULT_GRID, width: 70, height: 70, xOffset: 10, yOffset: -5 };
    expect(onGrid(g, { x: 100, y: 40 })).toEqual({ x: 80, y: 65 });
    expect(onGrid(g, { x: -650, y: -120 })).toEqual({ x: -620, y: -145 });
    expect(onGrid({ ...g, type: "hex" }, { x: 160, y: 0 })).toEqual({ x: 115, y: -5 });
  });
});

describe("the master ping's cell", () => {
  it("is the square, diamond or hexagon the point is in", () => {
    const g: Grid = { ...DEFAULT_GRID, width: 50, height: 40, xOffset: 10 };
    expect(cellOutline(g, { x: 72, y: 45 })).toEqual([{ x: 60, y: 40 }, { x: 110, y: 40 }, { x: 110, y: 80 }, { x: 60, y: 80 }]);
    const d: Grid = { ...DEFAULT_GRID, type: "isometric", width: 100, height: 50 };
    expect(cellOutline(d, { x: 0, y: 25 })).toEqual([{ x: 0, y: 0 }, { x: 50, y: 25 }, { x: 0, y: 50 }, { x: -50, y: 25 }]);
    const h: Grid = { ...DEFAULT_GRID, type: "hex", width: 60, height: 60 };
    const c = hexCenter(h, 2, 3), corners = cellOutline(h, { x: c.x + 3, y: c.y - 4 });
    expect(corners).toHaveLength(6);
    expect(corners[0]).toEqual({ x: c.x + 30, y: c.y });
  });
});
