// cells.ts — the grid's cells, and tokens on them. Only arithmetic; everything is in table pixels, but "in cells", where the
// table is made regular: squares and diamonds are 1 × 1, and neighboring hexagons (flat-top, odd columns shifted down — as
// gridLines.ts draws them) 1 apart.
import type { Grid, Point, Token } from "@criticaltable/shared";

const DEFAULT_CELL = 70;

export const cellOf = (g: Grid) => ({ w: g.width || DEFAULT_CELL, h: g.height || DEFAULT_CELL });

export const R3 = Math.sqrt(3);
type Hex = { col: number; row: number };
const within = (n: number, size: number) => ((n % size) + size) % size;

export function hexes(g: Grid) {
  const rx = g.width / 2, ry = g.height / 2;
  const across = 1.5 * rx, down = R3 * ry;
  const left = rx + within(g.xOffset, across), top = ry + within(g.yOffset, down);
  const shift = (col: number) => (col % 2 !== 0 ? down / 2 : 0);
  const center = ({ col, row }: Hex): Point => ({ x: col * across + left, y: row * down + top + shift(col) });

  /** The nearest hex to a point. */
  function at(p: Point): Hex {
    const col0 = Math.round((p.x - left) / across);
    let best: Hex = { col: col0, row: 0 }, least = Infinity;
    for (let col = col0 - 1; col <= col0 + 1; col++) {
      const row0 = Math.round((p.y - top - shift(col)) / down);
      for (let row = row0 - 1; row <= row0 + 1; row++) {
        const c = center({ col, row });
        const d = ((c.x - p.x) / rx) ** 2 + ((c.y - p.y) / ry) ** 2;
        if (d < least) { best = { col, row }; least = d; }
      }
    }
    return best;
  }

  /** Steps between two hexes ("odd-q" offset → cube coordinates). */
  function steps(a: Point, b: Point) {
    const cube = ({ col, row }: Hex) => {
      const z = row - (col - (col & 1)) / 2;
      return [col, z, -col - z] as const;
    };
    const A = cube(at(a)), B = cube(at(b));
    return Math.max(...A.map((n, i) => Math.abs(n - B[i]!)));
  }
  return { center, at, steps, left, top, unit: { x: R3 * rx, y: down } };
}

/** Where a map's top-left corner goes so its own grid, drawn from that corner, lies on the table's: hexagons repeat every
 * two columns. */
export function onGrid(g: Grid, p: Point): Point {
  const { w, h } = cellOf(g), hex = g.type === "hex";
  const unitX = hex ? 0.75 * w : w, across = hex ? 1.5 * w : w, down = hex ? (R3 * h) / 2 : h;
  const x0 = within(g.xOffset, unitX), y0 = within(g.yOffset, down);
  return { x: Math.round(x0 + Math.round((p.x - x0) / across) * across), y: Math.round(y0 + Math.round((p.y - y0) / down) * down) };
}

/** The middle of a hex, by column and row. */
export const hexCenter = (g: Grid, col: number, row: number) => hexes(g).center({ col, row });

/** The hex a point is in. */
export const hexAt = (g: Grid, p: Point) => hexes(g).at(p);

/** A point of the table, in cells: from a corner of one, or from the middle of hex 0, 0. */
export function toCells(g: Grid, p: Point): Point {
  if (g.type === "hex") { const { left, top, unit } = hexes(g); return { x: (p.x - left) / unit.x, y: (p.y - top) / unit.y }; }
  const { w, h } = cellOf(g), x = (p.x - g.xOffset) / w, y = (p.y - g.yOffset) / h;
  return g.type === "isometric" ? { x: y + x, y: y - x } : { x, y };
}
export function toTable(g: Grid, p: Point): Point {
  if (g.type === "hex") { const { left, top, unit } = hexes(g); return { x: p.x * unit.x + left, y: p.y * unit.y + top }; }
  const { w, h } = cellOf(g), { x, y } = g.type === "isometric" ? { x: (p.x - p.y) / 2, y: (p.x + p.y) / 2 } : p;
  return { x: x * w + g.xOffset, y: y * h + g.yOffset };
}
/** From one point of the table to another, in cells. */
export function between(g: Grid, from: Point, to: Point): Point {
  const a = toCells(g, from), b = toCells(g, to);
  return { x: b.x - a.x, y: b.y - a.y };
}

/** The middle of the cell a point is in. */
export function cellCenter(g: Grid, p: Point): Point {
  if (g.type === "hex") { const h = hexes(g); return h.center(h.at(p)); }
  const c = toCells(g, p);
  return toTable(g, { x: Math.floor(c.x) + 0.5, y: Math.floor(c.y) + 0.5 });
}

/** The corners of the cell a point is in (a hexagon, a square or a diamond). */
export function cellOutline(g: Grid, p: Point): Point[] {
  if (g.type === "hex") {
    const { w, h } = cellOf(g), c = cellCenter(g, p), rx = w / 2, dy = (R3 * h) / 4;
    return [[rx, 0], [rx / 2, dy], [-rx / 2, dy], [-rx, 0], [-rx / 2, -dy], [rx / 2, -dy]].map(([x, y]) => ({ x: c.x + x!, y: c.y + y! }));
  }
  const c = toCells(g, p), x = Math.floor(c.x), y = Math.floor(c.y);
  return [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]].map(([cx, cy]) => toTable(g, { x: cx!, y: cy! }));
}

const n2 = (v: number) => Math.round(v * 100) / 100;

/** The center of a token whose top-left corner is at `at`. */
export function centerOf(g: Grid, t: Pick<Token, "size">, at: Point): Point {
  const { w, h } = cellOf(g);
  return { x: at.x + (t.size * w) / 2, y: at.y + (t.size * h) / 2 };
}
/** Its top-left corner, when its center is at `c`. */
function cornerOf(g: Grid, size: number, c: Point): Point {
  const { w, h } = cellOf(g);
  return { x: n2(c.x - (size * w) / 2), y: n2(c.y - (size * h) / 2) };
}

/** Where a token's middle goes, near `p`: that of a cell, or (squares and diamonds, an even size) of a corner. */
export function spotFor(g: Grid, size: number, p: Point): Point {
  if (g.type === "hex") { const h = hexes(g); return h.center(h.at(p)); }
  const c = toCells(g, p), n = Math.max(1, Math.round(size)) / 2, on = (v: number) => Math.round(v - n) + n;
  return toTable(g, { x: on(c.x), y: on(c.y) });
}

/** A token's top-left corner, where it's on the grid, near the corner `at`. */
export const snap = (g: Grid, t: Pick<Token, "size">, at: Point): Point => cornerOf(g, t.size, spotFor(g, t.size, centerOf(g, t, at)));

/** Where a token goes so that it's centered on `p`, in a cell. */
export const cornerFor = (g: Grid, size: number, p: Point): Point => cornerOf(g, size, spotFor(g, size, p));

/** One cell further, from a token's corner. Diamonds: right and down go along their sides, so up is up and to the right.
 *  Hexagons: right and left keep the row, zigzagging. */
export function step(g: Grid, t: Pick<Token, "size">, from: Point, dx: number, dy: number): Point {
  const c = centerOf(g, t, from);
  if (g.type === "hex") { const h = hexes(g), at = h.at(c); return cornerOf(g, t.size, h.center({ col: at.col + dx, row: at.row + dy })); }
  const p = toCells(g, c);
  return cornerOf(g, t.size, toTable(g, { x: p.x + dx, y: p.y + dy }));
}

/** A path with one more point; a step straight back along the last one just shortens it. */
export function walk(path: Point[], to: Point): Point[] {
  const back = path[path.length - 2];
  return back && back.x === to.x && back.y === to.y ? path.slice(0, -1) : [...path, to];
}
