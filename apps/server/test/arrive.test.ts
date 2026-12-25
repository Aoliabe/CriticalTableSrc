// Where tokens that come to a scene are put.
import { describe, expect, it } from "vitest";
import { arriveAt } from "../src/features/scene/arrive";

const grid = { width: 50, height: 50, xOffset: 0, yOffset: 0 } as Parameters<typeof arriveAt>[0];
const cells = (n: number, a: object, step = 1) => arriveAt(grid, { x: 0, y: 0, w: 0, h: 0, ...a }, n, step).map(p => [p.x / 50, p.y / 50]);

describe("tokens arriving", () => {
  it("spread as the area's shape is", () => {
    expect(cells(4, { x: 100, y: 100, w: 200, h: 50 })).toEqual([[2, 2], [3, 2], [4, 2], [5, 2]]);
    expect(cells(4, { x: 100, y: 100, w: 50, h: 200 })).toEqual([[2, 2], [2, 3], [2, 4], [2, 5]]);
  });
  it("all fit when there's room, none on another, big ones too", () => {
    for (const [n, step] of [[5, 1], [9, 1], [2, 2], [1, 3]] as const) {
      const got = cells(n, { x: 100, y: 100, w: 200, h: 150 }, step);
      expect(new Set(got.map(String)).size).toBe(n);
      for (const [x, y] of got) expect([x! >= 2 && x! + step <= 6, y! >= 2 && y! + step <= 5], `${n} of ${step}`).toEqual([true, true]);
    }
  });
  it("more than fit go on around it; a point is as good as an area", () => {
    expect(new Set(cells(12, { x: 100, y: 100, w: 50, h: 50 }).map(String)).size).toBe(12);
    expect(cells(1, { x: 510, y: 510 })).toHaveLength(1);
    expect(cells(0, {})).toEqual([]);
  });
});
