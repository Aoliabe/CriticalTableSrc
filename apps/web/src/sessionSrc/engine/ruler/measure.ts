// measure.ts — how long a path is, in grid cells and in feet/meters. Only arithmetic; points are in table pixels (token
// centers). The rules follow the grid's shape:
//   squares   → diagonals per the master's choice: 1 cell (5e), alternating 1-2 (Pathfinder),
//               always 2 cells (no shortcut: across + down), or exact
//   hexagons  → hex steps (flat-top, odd columns shifted down — same layout as gridLines.ts draws), whatever the choice
//   isometric → the same, along the two sides of its diamonds
import type { Grid, Point } from "@criticaltable/shared";
import { between, hexes, R3 } from "../cells";

/** How far that many cells away is, by the grid's rule, in fractions too. */
export function farIn(g: Grid, dx: number, dy: number): number {
  const x = Math.abs(dx), y = Math.abs(dy);
  if (g.type === "hex") return Math.max((2 * x) / R3, x / R3 + y);
  return { one: Math.max(x, y), double: x + y, alternate: Math.max(x, y) + Math.min(x, y) / 2, exact: Math.hypot(x, y) }[g.diagonals];
}
/** Corners of what is one cell away by that rule, clockwise from the right; none: it's round. */
export function around(g: Grid): Point[] {
  if (g.type === "hex") return [[R3 / 2, 0.5], [0, 1], [-R3 / 2, 0.5], [-R3 / 2, -0.5], [0, -1], [R3 / 2, -0.5]].map(([x, y]) => ({ x: x!, y: y! }));
  const quarter = { one: [{ x: 1, y: 1 }], double: [{ x: 1, y: 0 }], alternate: [{ x: 1, y: 0 }, { x: 2 / 3, y: 2 / 3 }], exact: [] }[g.diagonals];
  return [0, 1, 2, 3].flatMap(i => quarter.map(p => [p, { x: -p.y, y: p.x }, { x: -p.x, y: -p.y }, { x: p.y, y: -p.x }][i]!));
}

/** Cells of one straight piece. `diagonals`: how many the path had before (for the alternating rule). */
function piece(g: Grid, a: Point, b: Point, diagonals: number): { cells: number; diagonals: number } {
  if (g.type === "hex") return { cells: hexes(g).steps(a, b), diagonals: 0 };
  const d = between(g, a, b), cx = Math.abs(Math.round(d.x)), cy = Math.abs(Math.round(d.y));
  const diag = Math.min(cx, cy), straight = Math.abs(cx - cy);
  const cells = {
    one: Math.max(cx, cy),
    double: cx + cy,                                                       // each diagonal step costs 2
    alternate: straight + diag + Math.floor((diagonals % 2 + diag) / 2),   // every second diagonal costs 2
    exact: Math.hypot(cx, cy),
  }[g.diagonals];
  return { cells, diagonals: diag };
}

const round = (n: number) => (Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1));

/** So many cells, in feet or meters. */
export const inUnits = (g: Grid, cells: number) => `${round(cells * g.perCell)} ${g.unit}`;

/** The length of a path, and how to say it. */
export function measure(g: Grid, points: Point[]) {
  let cells = 0, diagonals = 0;
  for (let i = 1; i < points.length; i++) {
    const p = piece(g, points[i - 1]!, points[i]!, diagonals);
    cells += p.cells;
    diagonals += p.diagonals;
  }
  return {
    cells,
    text: inUnits(g, cells),
    detail: `${round(cells)} ${Math.abs(cells - 1) < 0.05 ? "cell" : "cells"}`,
  };
}
