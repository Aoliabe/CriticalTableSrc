// snap.ts — where fog tools catch the grid. Only arithmetic; everything is in table pixels.
import type { Grid, Point } from "@criticaltable/shared";
import { cellCenter, cellOf, hexAt, hexCenter, toCells, toTable } from "../cells";

export type Rect = { a: Point; b: Point };

const MOST = 16;                   // hexagons on a side of one polygon, so it keeps few enough corners

/** From one point to another: whole cells, the first and the last included; `free`: as it is. */
export function fogRect(g: Grid, from: Point, to: Point, free: boolean): Rect {
  const [x1, x2] = [Math.min(from.x, to.x), Math.max(from.x, to.x)], [y1, y2] = [Math.min(from.y, to.y), Math.max(from.y, to.y)];
  if (free) return { a: { x: x1, y: y1 }, b: { x: x2, y: y2 } };
  const { w, h } = cellOf(g), low = (v: number, size: number, off: number) => Math.floor((v - off) / size) * size + off;
  return { a: { x: low(x1, w, g.xOffset), y: low(y1, h, g.yOffset) }, b: { x: low(x2, w, g.xOffset) + w, y: low(y2, h, g.yOffset) + h } };
}

/** The same on hexagons and diamonds, as polygons (several, on many hexagons); null: on squares, or free, it's `fogRect`. */
export function fogCells(g: Grid, from: Point, to: Point, free: boolean): Point[][] | null {
  if (free || g.type === "orthogonal") return null;
  if (g.type === "isometric") {
    const a = toCells(g, from), b = toCells(g, to);
    const x1 = Math.floor(Math.min(a.x, b.x)), x2 = Math.floor(Math.max(a.x, b.x)) + 1, y1 = Math.floor(Math.min(a.y, b.y)), y2 = Math.floor(Math.max(a.y, b.y)) + 1;
    return [[{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }].map(p => toTable(g, p))];
  }
  const a = hexAt(g, from), b = hexAt(g, to), out: Point[][] = [];
  const [c1, c2] = [Math.min(a.col, b.col), Math.max(a.col, b.col)], [r1, r2] = [Math.min(a.row, b.row), Math.max(a.row, b.row)];
  for (let c = c1; c <= c2; c += MOST)
    for (let r = r1; r <= r2; r += MOST) out.push(hexOutline(g, c, Math.min(c2, c + MOST - 1), r, Math.min(r2, r + MOST - 1)));
  return out;
}

/** Around those hexagons: the sides that two of them share go. */
function hexOutline(g: Grid, c1: number, c2: number, r1: number, r2: number): Point[] {
  const { w, h } = cellOf(g), key = (p: Point) => `${Math.round(p.x * 100)} ${Math.round(p.y * 100)}`;
  const sides = new Map<string, { from: Point; to: Point }>();
  for (let col = c1; col <= c2; col++)
    for (let row = r1; row <= r2; row++) {
      const m = hexCenter(g, col, row), at = (i: number) => ({ x: m.x + (w / 2) * Math.cos((i * Math.PI) / 3), y: m.y + (h / 2) * Math.sin((i * Math.PI) / 3) });
      for (let i = 0; i < 6; i++) {
        const from = at(i), to = at(i + 1), back = `${key(to)}>${key(from)}`;
        if (sides.has(back)) sides.delete(back); else sides.set(`${key(from)}>${key(to)}`, { from, to });
      }
    }
  const next = new Map([...sides.values()].map(s => [key(s.from), s]));
  const first = sides.values().next().value!, points: Point[] = [];
  for (let s = first; points.length <= sides.size; ) {
    points.push(s.from);
    s = next.get(key(s.to))!;
    if (!s || s === first) break;
  }
  return points;
}

/** The nearest corner of a cell, when it's near enough (a third of a cell). */
export function fogCorner(g: Grid, p: Point, free: boolean): Point {
  if (free) return p;
  const c = nearestCorner(g, p), { w, h } = cellOf(g);
  if (g.type === "hex") return Math.hypot((c.x - p.x) / w, (c.y - p.y) / h) <= 1 / 3 ? c : p;
  const at = toCells(g, p), near = toCells(g, c);
  return Math.abs(near.x - at.x) <= 1 / 3 && Math.abs(near.y - at.y) <= 1 / 3 ? c : p;
}

/** The grid corner nearest to a point, however far. */
export function nearestCorner(g: Grid, p: Point): Point {
  if (g.type === "hex") {
    const m = hexCenter(g, hexAt(g, p).col, hexAt(g, p).row), { w, h } = cellOf(g);
    const c = [0, 1, 2, 3, 4, 5].map(i => ({ x: m.x + (w / 2) * Math.cos((i * Math.PI) / 3), y: m.y + (h / 2) * Math.sin((i * Math.PI) / 3) }));
    const far = (q: Point) => Math.hypot((q.x - p.x) / w, (q.y - p.y) / h);
    return c.reduce((a, b) => (far(b) < far(a) ? b : a));
  }
  const at = toCells(g, p);
  return toTable(g, { x: Math.round(at.x), y: Math.round(at.y) });
}

/** Where walls catch the grid: its corners, the middles of its cells, or nowhere. */
export type WallSnap = "corner" | "center" | null;
export const wallPoint = (g: Grid, p: Point, snap: WallSnap): Point => (snap === "corner" ? nearestCorner(g, p) : snap === "center" ? cellCenter(g, p) : p);
