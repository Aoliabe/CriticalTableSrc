// Cells, and how the table lies in the window.
import { describe, expect, it } from "vitest";
import { DEFAULT_GRID, type Grid } from "@criticaltable/shared";
import { centerOf, cornerFor, snap, step, walk } from "../src/sessionSrc/engine/cells";
import { readUvtt, isUvtt } from "../src/sessionSrc/engine/uvtt";
import { MIN_SCALE, START, fit, pinch, recenter, toTable, wheel, zoomAt } from "../src/sessionSrc/engine/view";

const grid: Grid = { ...DEFAULT_GRID, width: 70, height: 50, xOffset: 10, yOffset: -5 };

describe("cells", () => {
  it("snap to the nearest corner, with the grid's shift", () => {
    expect(snap(grid, { size: 1 }, { x: 100, y: 18 })).toEqual({ x: 80, y: -5 });
    expect(snap(grid, { size: 1 }, { x: 116, y: 24 })).toEqual({ x: 150, y: 45 });
    expect(snap(grid, { size: 1 }, snap(grid, { size: 1 }, { x: -37, y: 999 }))).toEqual(snap(grid, { size: 1 }, { x: -37, y: 999 }));
  });
  it("a token goes where you point", () => {
    const at = cornerFor(grid, 2, { x: 300, y: 200 });
    const c = centerOf(grid, { size: 2 }, at);
    expect(Math.abs(c.x - 300)).toBeLessThanOrEqual(35);
    expect(Math.abs(c.y - 200)).toBeLessThanOrEqual(25);
  });
  it("one step is one cell", () => expect(step(grid, { size: 1 }, { x: 10, y: -5 }, 1, -1)).toEqual({ x: 80, y: -55 }));
  it("a path grows, and a step straight back shortens it", () => {
    const [a, b, c] = [{ x: 0, y: 0 }, { x: 70, y: 0 }, { x: 70, y: 50 }];
    expect(walk([a], b)).toEqual([a, b]);
    expect(walk([a, b], c)).toEqual([a, b, c]);
    expect(walk([a, b, c], b)).toEqual([a, b]);
    expect(walk([a, b], a)).toEqual([a]);
    expect(walk([a], a)).toEqual([a, a]);
  });
});

describe("the view", () => {
  const p = { x: 431, y: 287 };
  it("keeps the spot under the mouse, however it was moved and zoomed", () => {
    for (const v of [START, { x: 120, y: -340, scale: 0.4 }, { x: -900, y: 55, scale: 3 }])
      for (const s of [0.5, 1, 2.7]) {
        const before = toTable(v, p), after = toTable(zoomAt(v, p, s), p);
        expect(after.x).toBeCloseTo(before.x);
        expect(after.y).toBeCloseTo(before.y);
      }
  });
  it("two fingers keep what's under them", () => {
    const v = { x: 30, y: -10, scale: 1.5 }, a = { x: 100, y: 100 }, b = { x: 200, y: 100 }, c = { x: 80, y: 180 }, d = { x: 280, y: 180 };
    const now = pinch(v, [a, b], [c, d]);
    expect(now.scale).toBeCloseTo(3);
    for (const [was, is] of [[a, c], [b, d]] as const) {
      const p = toTable(v, was), q = toTable(now, is);
      expect([q.x, q.y]).toEqual([expect.closeTo(p.x), expect.closeTo(p.y)]);
    }
  });
  it("the wheel goes in steps, and not below the smallest", () => {
    expect(wheel(START, p, -100).scale).toBeCloseTo(1.1);
    expect(wheel(START, p, 100).scale).toBeCloseTo(0.9);
    expect(wheel({ ...START, scale: MIN_SCALE }, p, 100).scale).toBe(MIN_SCALE);
  });
  it("fits and recenters", () => {
    expect(fit({ w: 700, h: 490 }, { w: 1400, h: 900 }, "w")).toEqual({ x: 0, y: 0, scale: 2 });
    expect(fit({ w: 700, h: 450 }, { w: 1400, h: 900 }, "h")).toEqual({ x: 0, y: 0, scale: 2 });
    expect(fit({ x: -700, y: -100, w: 1400, h: 450 }, { w: 1400, h: 900 }, "w")).toEqual({ x: 700, y: 100, scale: 1 });
    expect(recenter({ x: 5, y: 6, scale: 1.5 })).toEqual({ x: 0, y: 0, scale: 1.5 });
  });
});

describe("Universal VTT files", () => {
  const image = btoa("\x89PNG…".replace("…", "x"));
  it("are told by their name", () => {
    for (const name of ["a.uvtt", "A.DD2VTT", "b.df2vtt"]) expect(isUvtt({ name })).toBe(true);
    for (const name of ["a.png", "uvtt", "a.uvtt.zip"]) expect(isUvtt({ name })).toBe(false);
  });
  it("bring an image and a grid", () => {
    const r = readUvtt("cave.dd2vtt", JSON.stringify({ image, resolution: { pixels_per_grid: 70 } }));
    expect([r.image.name, r.image.type, r.pixelsPerCell]).toEqual(["cave.png", "image/png", 70]);
    expect(readUvtt("cave.uvtt", JSON.stringify({ image: `data:image/jpeg;base64,${btoa("\xff\xd8")}`, pixels_per_grid: 50 })))
      .toMatchObject({ pixelsPerCell: 50, image: { name: "cave.jpg", type: "image/jpeg" } });
    for (const bad of [undefined, 0, -5, "x"]) expect(readUvtt("c.uvtt", JSON.stringify({ image, resolution: { pixels_per_grid: bad } })).pixelsPerCell).toBe(0);
  });
  it.each([["not json", /isn't a valid/], ["null", /isn't a valid/], ["{}", /no image inside/], ['{"image":7}', /no image inside/], ['{"image":"@@@"}', /damaged/]])(
    "%s is refused, readable", (text, message) => { expect(() => readUvtt("c.uvtt", text)).toThrow(message); });
});
