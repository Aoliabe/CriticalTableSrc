// The fog's mask: its cells, the shapes drawn on it, and what's under it.
import { describe, expect, it } from "vitest";
import { DEFAULT_GRID, cleanFogOp, drawFog, fogShape, isCovered, isTokenCovered, packFog, unpackFog, type FogMask, type FogOp } from "@criticaltable/shared";
import { hexCenter } from "../src/sessionSrc/engine/cells";
import { fogCells, fogCorner, fogRect } from "../src/sessionSrc/engine/fog/snap";

const grid = { ...DEFAULT_GRID, width: 80, height: 80 };
const shape = { cols: 8, rows: 6, cw: 10, ch: 10, x0: 0, y0: 0 };
const all = (cover: boolean): FogOp => ({ kind: "all", cover, on: shape });
const full = drawFog(null, all(true))!, empty: FogMask = { ...full, bits: new Uint8Array(48) };
/** "#" covered, "." not */
const show = (m: FogMask | null) => m && Array.from({ length: m.rows }, (_, r) => Array.from({ length: m.cols }, (_, c) => (m.bits[r * m.cols + c] ? "#" : ".")).join(""));

describe("the mask", () => {
  it("lines up with the grid, covers the map, and isn't too big", () => {
    expect(fogShape({ w: 800, h: 640 }, grid)).toEqual({ cols: 80, rows: 64, cw: 10, ch: 10, x0: 0, y0: 0 });
    const s = fogShape({ w: 800, h: 640 }, { ...grid, xOffset: 13, yOffset: -7 });
    expect([s.x0, s.y0, (13 - s.x0) % s.cw, s.x0 + s.cols * s.cw >= 800]).toEqual([-7, -7, 0, true]);
    for (const map of [{ w: 9000, h: 7000 }, { w: 30000, h: 200 }, { w: 1, h: 1 }])
      for (const size of [8, 70, 300]) {
        const f = fogShape(map, { ...grid, width: size, height: size });
        expect(Math.max(f.cols, f.rows)).toBeLessThanOrEqual(520);
        expect(f.x0 + f.cols * f.cw).toBeGreaterThanOrEqual(map.w);
      }
  });
  it("covers maps left of and above 0, 0, on the same lines", () => {
    const s = fogShape({ x: -640, y: -95, w: 1280, h: 575 }, { ...grid, xOffset: 13, yOffset: -7 });
    expect([s.x0 <= -640, s.y0 <= -95, s.x0 > -640 - s.cw, ((13 - s.x0) % s.cw + s.cw) % s.cw, ((-7 - s.y0) % s.ch + s.ch) % s.ch]).toEqual([true, true, true, 0, 0]);
    expect([s.x0 + s.cols * s.cw >= 640, s.y0 + s.rows * s.ch >= 480]).toEqual([true, true]);
    expect(unpackFog(packFog(drawFog(null, { kind: "all", cover: true, on: s })))!.x0).toBe(s.x0);
  });
  it("is packed and unpacked as it was", () => {
    for (const m of [full, empty, drawFog(full, { kind: "rect", cover: false, a: { x: 10, y: 10 }, b: { x: 30, y: 40 } })!]) expect(unpackFog(packFog(m))).toEqual(m);
    expect([packFog(null), unpackFog(null), unpackFog({ cols: "x" } as any)]).toEqual([null, null, null]);
    expect(packFog(full)!.runs.length).toBeLessThan(10);
  });
});

describe("drawing", () => {
  it("rectangles take cells whose middle is inside, and leave the old mask alone", () => {
    const m = drawFog(full, { kind: "rect", cover: false, a: { x: 40, y: 30 }, b: { x: 10, y: 10 } });
    expect(show(m)).toEqual(["########", "#...####", "#...####", "########", "########", "########"]);
    expect(show(full)!.join("")).not.toContain(".");
    expect(show(drawFog(m, { kind: "rect", cover: true, a: { x: 20, y: 0 }, b: { x: 30, y: 60 } }))![1]).toBe("#.#.####");
  });
  it("polygons, also hollow ones and beyond the map", () => {
    expect(show(drawFog(empty, { kind: "poly", cover: true, points: [{ x: 0, y: 0 }, { x: 80, y: 0 }, { x: 0, y: 60 }] }))).toEqual(
      ["#######.", "######..", "#####...", "###.....", "##......", "#......."]);
    const far = drawFog(empty, { kind: "poly", cover: true, points: [{ x: -500, y: -500 }, { x: 900, y: -500 }, { x: 900, y: 900 }, { x: -500, y: 900 }] });
    expect(show(far)!.join("")).toBe("#".repeat(48));
  });
  it("strokes follow the line, thick as they are; a dot is a circle", () => {
    expect(show(drawFog(empty, { kind: "stroke", cover: true, r: 6, points: [{ x: 15, y: 25 }, { x: 55, y: 25 }] }))![2]).toBe(".#####..");
    const dot = show(drawFog(full, { kind: "stroke", cover: false, r: 15, points: [{ x: 35, y: 25 }] }))!;
    expect(dot.slice(1, 4)).toEqual(["##...###", "##...###", "##...###"]);
    expect(dot[0]).toBe("########");
  });
  it("everything is covered or uncovered; without fog there's nothing to take away", () => {
    expect(drawFog(full, all(false))).toBeNull();
    expect(drawFog(null, { kind: "rect", cover: false, a: { x: 0, y: 0 }, b: { x: 20, y: 20 } })).toBeNull();
    expect(drawFog(null, { kind: "rect", cover: true, a: { x: 0, y: 0 }, b: { x: 20, y: 20 } })).toBeNull();
    expect(show(drawFog(null, { kind: "rect", cover: true, on: shape, a: { x: 0, y: 0 }, b: { x: 20, y: 10 } }))![0]).toBe("##......");
  });
  it("only takes real drawings", () => {
    for (const bad of [null, 7, {}, { kind: "rect", a: { x: 1 } }, { kind: "poly", points: [{ x: 1, y: 1 }] }, { kind: "stroke", points: [], r: 5 }, { kind: "stroke", points: [{ x: 1, y: 1 }], r: "x" }])
      expect(cleanFogOp(bad)).toBeNull();
    expect(cleanFogOp({ kind: "all", cover: "yes", on: { cols: 1e9, rows: 3, cw: 0, ch: 5, x0: 0, y0: 0 } })).toEqual({ kind: "all", cover: false, on: { cols: 520, rows: 3, cw: 1, ch: 5, x0: 0, y0: 0 } });
    expect((cleanFogOp({ kind: "poly", cover: true, points: Array(2000).fill({ x: 1, y: 2 }) }) as any).points).toHaveLength(400);
  });
});

describe("the tools and the grid", () => {
  const g = { ...DEFAULT_GRID, width: 50, height: 40, xOffset: 10 };
  it("rectangles take whole cells, both ends included; freely they don't", () => {
    expect(fogRect(g, { x: 130, y: 95 }, { x: 65, y: 10 }, false)).toEqual({ a: { x: 60, y: 0 }, b: { x: 160, y: 120 } });
    expect(fogRect(g, { x: 65, y: 10 }, { x: 65, y: 10 }, false)).toEqual({ a: { x: 60, y: 0 }, b: { x: 110, y: 40 } });
    expect(fogRect(g, { x: 130, y: 95 }, { x: 65, y: 10 }, true)).toEqual({ a: { x: 65, y: 10 }, b: { x: 130, y: 95 } });
  });
  it("a polygon's corner catches a cell's when it's near", () => {
    expect([fogCorner(g, { x: 72, y: 45 }, false), fogCorner(g, { x: 85, y: 45 }, false), fogCorner(g, { x: 72, y: 45 }, true)])
      .toEqual([{ x: 60, y: 40 }, { x: 85, y: 45 }, { x: 72, y: 45 }]);
  });
});

describe("under it", () => {
  const half = drawFog(full, { kind: "rect", cover: false, a: { x: 0, y: 0 }, b: { x: 40, y: 60 } });
  it("a point, also outside", () => {
    expect([{ x: 5, y: 5 }, { x: 45, y: 5 }, { x: -5, y: 5 }, { x: 500, y: 5 }].map(p => isCovered(half, p))).toEqual([false, true, false, false]);
    expect(isCovered(null, { x: 45, y: 5 })).toBe(false);
  });
  it("a token, when all its cells are", () => {
    const g = { ...DEFAULT_GRID, width: 20, height: 20 };
    const at = (x: number, size: number) => isTokenCovered(half, g, { x, y: 0, size });
    expect([at(40, 1), at(35, 1), at(20, 1), at(20, 2), at(40, 2)]).toEqual([true, true, false, false, true]);
    expect(isTokenCovered(null, g, { x: 40, y: 0, size: 1 })).toBe(false);
  });
});

describe("the tools on diamonds and hexagons", () => {
  const area = (p: { x: number; y: number }[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + a.x * b.y - b.x * a.y; }, 0)) / 2;
  it("rectangles take whole diamonds", () => {
    const g = { ...DEFAULT_GRID, type: "isometric" as const, width: 100, height: 50 };
    expect(fogCells(g, { x: 0, y: 25 }, { x: 50, y: 50 }, false)).toEqual([[{ x: 0, y: 0 }, { x: 100, y: 50 }, { x: 50, y: 75 }, { x: -50, y: 25 }]]);
    expect([fogCells(g, { x: 0, y: 25 }, { x: 50, y: 50 }, true), fogCells(DEFAULT_GRID, { x: 0, y: 0 }, { x: 9, y: 9 }, false)]).toEqual([null, null]);
    expect(fogCorner(g, { x: 95, y: 45 }, false)).toEqual({ x: 100, y: 50 });
  });
  it("rectangles take whole hexagons, in pieces of few corners", () => {
    const g = { ...DEFAULT_GRID, type: "hex" as const, width: 60, height: 52 }, hex = area(fogCells(g, hexCenter(g, 3, 3), hexCenter(g, 3, 3), false)![0]!);
    expect(fogCells(g, hexCenter(g, 3, 3), hexCenter(g, 3, 3), false)![0]).toHaveLength(6);
    const block = fogCells(g, hexCenter(g, 2, 2), hexCenter(g, 3, 3), false)!;
    expect([block.length, Math.round(area(block[0]!) / hex)]).toEqual([1, 4]);
    const big = fogCells(g, hexCenter(g, 0, 0), hexCenter(g, 19, 19), false)!;
    expect(big.length).toBe(4);
    expect(Math.max(...big.map(p => p.length))).toBeLessThan(400);
    expect(Math.round(big.reduce((s, p) => s + area(p), 0) / hex)).toBe(400);
    const m = hexCenter(g, 3, 3);
    expect(fogCorner(g, { x: m.x + 27, y: m.y + 2 }, false)).toEqual({ x: m.x + 30, y: m.y });
  });
});

describe("where walls catch the grid", () => {
  const g = { ...DEFAULT_GRID, width: 70, height: 70, xOffset: 10, yOffset: 0 };
  it("goes to the nearest corner, the middle of the cell, or stays", async () => {
    const { wallPoint } = await import("../src/sessionSrc/engine/fog/snap");
    expect(wallPoint(g, { x: 108, y: 33 }, "corner")).toEqual({ x: 80, y: 0 });
    expect(wallPoint(g, { x: 108, y: 33 }, "center")).toEqual({ x: 115, y: 35 });
    expect(wallPoint(g, { x: 108, y: 33 }, null)).toEqual({ x: 108, y: 33 });
    const hex = { ...g, type: "hex" as const };
    const c = wallPoint(hex, { x: 300, y: 200 }, "corner");
    expect(Math.hypot(c.x - 300, c.y - 200)).toBeLessThanOrEqual(35);
  });
});
