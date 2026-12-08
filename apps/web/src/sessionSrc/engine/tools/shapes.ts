// shapes.ts — areas on the grid: where they catch it, their outline, the cells in them, and their size in words. Only arithmetic;
// inside it counts in cells (measure.ts), so it's the same on squares, hexagons and isometric grids.
import type { AreaKind, Cone, Grid, Point } from "@criticaltable/shared";
import { cellCenter, cellOf, hexAt, hexCenter, R3, toCells, toTable } from "../cells";
import { around, farIn, inUnits } from "../ruler/measure";

/** `more`: cells a circle has around it that don't count: half of the token it's measured from. */
export type Area = { kind: AreaKind; points: Point[]; angle?: Cone; more?: number };
export type Shape = {
  /** SVG paths, in table pixels; no cells when it's too big */
  outline: string; cells: string;
  label: string; at: Point;
};

const MOST = 80;                   // cells across: a bigger one only has its outline
const EPS = 1e-6;

const half = (v: number) => Math.round(v * 2) / 2;
const isWhole = (v: number) => Math.abs(v - Math.round(v)) < EPS;
const plus = (p: Point, d: Point): Point => ({ x: p.x + d.x, y: p.y + d.y });

/** A cell's corners, around its middle. */
const SQUARE: Point[] = [{ x: -0.5, y: -0.5 }, { x: 0.5, y: -0.5 }, { x: 0.5, y: 0.5 }, { x: -0.5, y: 0.5 }];
const HEX: Point[] = [0, 1, 2, 3, 4, 5].map(i => ({ x: Math.cos((i * Math.PI) / 3) / R3, y: Math.sin((i * Math.PI) / 3) / R3 }));
/** The middles of a hexagon's sides. */
const SIDES = HEX.map((p, i): Point => ({ x: (p.x + HEX[(i + 1) % 6]!.x) / 2, y: (p.y + HEX[(i + 1) % 6]!.y) / 2 }));

/** Where an area begins: a corner, the middle of a cell, or of a cell's side. */
export function areaStart(g: Grid, p: Point, free: boolean): Point {
  if (free) return p;
  const c = toCells(g, p);
  if (g.type !== "hex") return toTable(g, { x: half(c.x), y: half(c.y) });
  const m = toCells(g, cellCenter(g, p)), far = (q: Point) => Math.hypot(q.x - c.x, q.y - c.y);
  return toTable(g, [m, ...HEX.map(d => plus(m, d)), ...SIDES.map(d => plus(m, d))].reduce((best, q) => (far(q) < far(best) ? q : best)));
}

/** Where it reaches: whole cells, at least one. */
export function areaEnd(g: Grid, { kind, angle }: Pick<Area, "kind" | "angle">, from: Point, to: Point, free: boolean): Point {
  const a = toCells(g, from), b = toCells(g, to), dx = b.x - a.x, dy = b.y - a.y, whole = (n: number) => (free ? n : Math.max(1, Math.round(n)));
  if (kind === "square") {
    const n = whole(Math.max(Math.abs(dx), Math.abs(dy)));
    return toTable(g, { x: a.x + (dx < 0 ? -n : n), y: a.y + (dy < 0 ? -n : n) });
  }
  let turn = Math.atan2(dy, dx);
  const turns = g.type === "hex" ? Math.PI / 6 : Math.PI / 4;
  if (kind === "cone" && angle === 90 && !free) turn = Math.round(turn / turns) * turns;      // it lies along the grid, or across it
  const n = whole(farIn(g, dx, dy)) / farIn(g, Math.cos(turn), Math.sin(turn));
  return toTable(g, { x: a.x + n * Math.cos(turn), y: a.y + n * Math.sin(turn) });
}

/** In cells. */
function geometry(g: Grid, { kind, points, angle, more = 0 }: Area) {
  const a = toCells(g, points[0]!), b = toCells(g, points[1]!), dx = b.x - a.x, dy = b.y - a.y;
  const reach = kind === "square" ? Math.max(Math.abs(dx), Math.abs(dy)) : farIn(g, dx, dy), size = kind === "circle" ? reach + more : reach;
  /** as long as it's drawn: what it's said to be may be less, or more, across the grid */
  const long = Math.hypot(dx, dy), ux = dx / (long || 1), uy = dy / (long || 1), span = Math.max(size, long);
  /** along it, and beside it */
  const point = (along: number, beside: number): Point => ({ x: a.x + ux * along - uy * beside, y: a.y + uy * along + ux * beside });
  const turned = (deg: number): Point => {
    const t = Math.atan2(dy, dx) + (deg * Math.PI) / 180, x = Math.cos(t), y = Math.sin(t), n = size / farIn(g, x, y);
    return { x: a.x + n * x, y: a.y + n * y };
  };
  /** Corners of the edge at that distance; none: it's round. */
  const edge = around(g).map(p => ({ x: a.x + p.x * size, y: a.y + p.y * size }));
  const along = (q: Point) => (q.x - a.x) * ux + (q.y - a.y) * uy, side = (q: Point) => (q.y - a.y) * ux - (q.x - a.x) * uy, beside = (q: Point) => Math.abs(side(q));
  // whole steps between middles of cells: as the ruler counts them
  const near = (q: Point) => { const n = farIn(g, q.x - a.x, q.y - a.y); return (g.type !== "hex" && g.diagonals === "alternate" && isWhole(q.x - a.x) && isWhole(q.y - a.y) ? Math.floor(n) : n) <= size + EPS; };
  // hexagons' middles may be on an edge: those on one edge are in, and not those on the other, or it would have too many
  const hex = g.type === "hex", within = (v: number, n: number, m: number) => Math.min(n, m) + (hex ? -EPS : EPS) < v && v < Math.max(n, m) - EPS;
  /** Within 45° of where it points, in the order they're passed. */
  const ahead = (p: Point) => Math.atan2((p.y - a.y) * ux - (p.x - a.x) * uy, (p.x - a.x) * ux + (p.y - a.y) * uy);
  switch (kind) {
    case "circle": return { a, size, span, corners: edge.length ? edge : null, has: near };
    case "square": return {
      a, size, span, corners: [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }],
      has: (q: Point) => within(q.x, a.x, b.x) && within(q.y, a.y, b.y),
    };
    case "line": return {
      a, size, span, corners: [point(0, -0.5), point(long, -0.5), point(long, 0.5), point(0, 0.5)],
      has: (q: Point) => along(q) >= -EPS && along(q) <= long + EPS && (hex ? within(side(q), -0.5, 0.5) : beside(q) <= 0.5 + EPS),
    };
    case "cone": return angle === 90
      ? { a, size, span, corners: [a, turned(-45), ...edge.filter(p => Math.abs(ahead(p)) < Math.PI / 4 - EPS).sort((p, q) => ahead(p) - ahead(q)), turned(45)], arc: !edge.length, has: (q: Point) => near(q) && along(q) > 0 && beside(q) <= along(q) + EPS }
      : { a, size, span, corners: [a, point(long, -long / 2), point(long, long / 2)], has: (q: Point) => along(q) > 0 && along(q) <= long + EPS && beside(q) <= along(q) / 2 + EPS };
  }
}

const n2 = (v: number) => Math.round(v * 100) / 100;
const pair = (p: Point) => `${n2(p.x)} ${n2(p.y)}`;

export function shapeOf(g: Grid, area: Area): Shape {
  const s = geometry(g, area), { w, h } = cellOf(g), k = g.type === "isometric" ? s.size / Math.SQRT2 : s.size, rx = n2(k * w), ry = n2(k * h), middle = toTable(g, s.a);
  let outline: string;
  if (!s.corners) outline = `M${n2(middle.x - rx)} ${n2(middle.y)}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
  else {
    const c = s.corners.map(p => pair(toTable(g, p)));
    outline = "arc" in s && s.arc ? `M${c[0]}L${c[1]}A${rx} ${ry} 0 0 1 ${c[2]}Z` : `M${c.join("L")}Z`;
  }
  const at = area.more && area.kind === "circle" ? toTable(g, { x: s.a.x + s.size / farIn(g, 1, 0), y: s.a.y }) : area.points[1]!;
  return { outline, cells: cellsIn(g, s), label: inUnits(g, s.size - (area.kind === "circle" ? area.more ?? 0 : 0)), at };
}

/** Those whose middle is in it. */
function cellsIn(g: Grid, s: ReturnType<typeof geometry>): string {
  if (s.span > MOST / 2) return "";
  const out: string[] = [], r = Math.ceil(s.span * 1.12) + 1;             // a cone's corners are farther than its length
  const cell = (m: Point, corners: Point[]) => { if (s.has(m)) out.push(`M${corners.map(d => pair(toTable(g, plus(m, d)))).join("L")}Z`); };
  if (g.type === "hex") {
    const from = hexAt(g, toTable(g, s.a)), across = Math.ceil((r * 2) / R3);
    for (let row = from.row - r; row <= from.row + r; row++)
      for (let col = from.col - across; col <= from.col + across; col++) cell(toCells(g, hexCenter(g, col, row)), HEX);
  } else {
    for (let y = Math.floor(s.a.y) - r; y <= s.a.y + r; y++)
      for (let x = Math.floor(s.a.x) - r; x <= s.a.x + r; x++) cell({ x: x + 0.5, y: y + 0.5 }, SQUARE);
  }
  return out.join("");
}

/** How many cells are in it. */
export const cellCount = (s: Shape) => s.cells.split("M").length - 1;

// ------------------------------------------------------------------ by hand
/** Without points that add nothing: at least `least` apart, and not more than `most` of them. */
export function thin(points: Point[], least: number, most: number): Point[] {
  const out: Point[] = [];
  for (const [i, p] of points.entries()) {
    const last = out[out.length - 1];
    if (!last || i === points.length - 1 || Math.hypot(p.x - last.x, p.y - last.y) >= least) out.push({ x: n2(p.x), y: n2(p.y) });
  }
  return out.length > most ? thin(points, Math.max(least, 0.5) * 1.5, most) : out;
}

/** Round where it turns. */
export function handPath(points: Point[]): string {
  const [first, ...rest] = points;
  if (!first) return "";
  let d = `M${pair(first)}`;
  for (const [i, p] of rest.entries()) {
    const next = rest[i + 1];
    d += next ? `Q${pair(p)} ${pair({ x: (p.x + next.x) / 2, y: (p.y + next.y) / 2 })}` : `L${pair(p)}`;
  }
  return d;
}
