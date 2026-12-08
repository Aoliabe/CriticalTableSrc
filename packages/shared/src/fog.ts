// The fog of war: a mask over a map, one small cell after the other, lined up with the grid. Everyone draws the same shapes on it
// with this same code, so only the shapes travel. Only arithmetic; everything is in table pixels.
import { clampNumber } from "./limits";
import { cleanGrid, type Grid } from "./grid";
import type { Point, Token } from "./tokens";

/** How its cells lie on the map. */
export type FogShape = { cols: number; rows: number; cw: number; ch: number; x0: number; y0: number };
/** In use: 1 = covered. */
export type FogMask = FogShape & { bits: Uint8Array };
/** Sent and kept: how many cells in a row are alike, starting with the uncovered ones (base 36). */
export type Fog = FogShape & { runs: string };

/** Painted besides the fog, with the same tools: areas in twilight or in darkness, whatever the map's own light. */
export const SHADES = ["twilight", "dark"] as const;
export type Shade = (typeof SHADES)[number];
export const isShade = (v: unknown): v is Shade => (SHADES as readonly unknown[]).includes(v);
export type Shades = Record<Shade, FogMask | null>;
/** Sent and kept. */
export type PackedShades = Record<Shade, Fog | null>;
export const noShades = (): Shades => ({ twilight: null, dark: null });
export const packShades = (s: Shades): PackedShades => ({ twilight: packFog(s.twilight), dark: packFog(s.dark) });
export const unpackShades = (raw: any): Shades => ({ twilight: unpackFog(raw?.twilight), dark: unpackFog(raw?.dark) });
/** Those painted somewhere. */
export const shadesIn = (s: Partial<Shades> | null | undefined): Shade[] => SHADES.filter(k => !!s?.[k]?.bits.includes(1));

/**
 * Something drawn. `cover`: adds fog, otherwise takes it away. `group`: what belongs together is undone together. `layer`: on
 * that shade instead of the fog.
 */
export type FogOp = { cover: boolean; group?: string; layer?: Shade; /** where there's no fog yet */ on?: FogShape } & (
  | { kind: "all" }
  | { kind: "rect"; a: Point; b: Point }
  | { kind: "poly"; points: Point[] }
  | { kind: "stroke"; points: Point[]; r: number });

const MOST = 512;                  // cells on a side
const POINTS = 400;
const FAR = 100_000;

// ------------------------------------------------------------------ the mask
/** Cells that line up with the grid, as small as the map's size allows. */
export function fogShape(map: { x?: number; y?: number; w: number; h: number }, raw: Grid): FogShape {
  const g = cleanGrid(raw);
  const parts = [8, 6, 4, 3, 2, 1].find(n => map.w / (g.width / n) <= MOST - 1 && map.h / (g.height / n) <= MOST - 1 && Math.min(g.width, g.height) / n >= 4);
  const cw = parts ? g.width / parts : Math.max(4, map.w / (MOST - 1)), ch = parts ? g.height / parts : Math.max(4, map.h / (MOST - 1));
  const start = (offset: number, size: number) => { const s = ((offset % size) + size) % size; return s ? s - size : 0; };
  const mx = map.x ?? 0, my = map.y ?? 0;                              // the scene's corner: maps may lie left of or above 0, 0
  const x0 = mx + start(g.xOffset - mx, cw), y0 = my + start(g.yOffset - my, ch);
  return { cols: Math.ceil((mx + map.w - x0) / cw), rows: Math.ceil((my + map.h - y0) / ch), cw, ch, x0, y0 };
}

const blank = ({ cols, rows, cw, ch, x0, y0 }: FogShape, value: 0 | 1): FogMask => ({ cols, rows, cw, ch, x0, y0, bits: new Uint8Array(cols * rows).fill(value) });

export function packFog(m: FogMask | null): Fog | null {
  if (!m) return null;
  const { bits, ...shape } = m, runs: string[] = [];
  let value = 0, n = 0;
  for (const b of bits) {
    if (b === value) { n++; continue; }
    runs.push(n.toString(36));
    value = b;
    n = 1;
  }
  runs.push(n.toString(36));
  return { ...shape, runs: runs.join(" ") };
}

export function unpackFog(f: Fog | null | undefined): FogMask | null {
  const shape = f && cleanShape(f);
  if (!f || !shape) return null;
  const m = blank(shape, 0);
  let i = 0, value = 0;
  for (const run of String(f.runs).split(" ")) {
    const n = parseInt(run, 36) || 0;
    if (value) m.bits.fill(1, i, i + n);
    i += n;
    value ^= 1;
  }
  return m;
}

// ------------------------------------------------------------------ drawing on it
const colAt = (m: FogShape, x: number) => Math.floor((x - m.x0) / m.cw);
const rowAt = (m: FogShape, y: number) => Math.floor((y - m.y0) / m.ch);
const centerX = (m: FogShape, c: number) => m.x0 + (c + 0.5) * m.cw;
const centerY = (m: FogShape, r: number) => m.y0 + (r + 0.5) * m.ch;

/** The cells from `x1` to `x2` whose center is in between. */
function span(m: FogMask, row: number, x1: number, x2: number, value: 0 | 1) {
  const from = Math.max(0, Math.ceil((x1 - m.x0) / m.cw - 0.5)), to = Math.min(m.cols - 1, Math.ceil((x2 - m.x0) / m.cw - 0.5) - 1);
  if (to >= from) m.bits.fill(value, row * m.cols + from, row * m.cols + to + 1);
}

/** What's left after drawing that; the mask it was stays as it is. Null: no fog at all. */
export function drawFog(before: FogMask | null, op: FogOp): FogMask | null {
  const value = op.cover ? 1 : 0;
  if (op.kind === "all") {
    const shape = op.on ?? before;
    return op.cover && shape ? blank(shape, 1) : op.cover ? before : null;
  }
  if (!before && !(op.cover && op.on)) return null;                       // nothing to take away
  const m: FogMask = before ? { ...before, bits: before.bits.slice() } : blank(op.on!, 0);
  const rows = (y1: number, y2: number, each: (row: number, y: number) => void) => {
    for (let r = Math.max(0, rowAt(m, y1)); r <= Math.min(m.rows - 1, rowAt(m, y2)); r++) each(r, centerY(m, r));
  };

  if (op.kind === "rect") {
    const [x1, x2] = [Math.min(op.a.x, op.b.x), Math.max(op.a.x, op.b.x)], [y1, y2] = [Math.min(op.a.y, op.b.y), Math.max(op.a.y, op.b.y)];
    rows(y1, y2, (r, y) => { if (y >= y1 && y < y2) span(m, r, x1, x2, value); });
  } else if (op.kind === "poly") {
    const p = op.points;
    if (p.length < 3) return before;
    rows(Math.min(...p.map(q => q.y)), Math.max(...p.map(q => q.y)), (r, y) => {
      const xs: number[] = [];
      p.forEach((a, i) => {
        const b = p[(i + 1) % p.length]!;
        if ((a.y <= y) !== (b.y <= y)) xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
      });
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) span(m, r, xs[i]!, xs[i + 1]!, value);
    });
  } else {
    const r2 = op.r * op.r, p = op.points;
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - 1)]!, b = p[i]!;
      if (i === 0 && p.length > 1) continue;
      const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
      const c1 = Math.max(0, colAt(m, Math.min(a.x, b.x) - op.r)), c2 = Math.min(m.cols - 1, colAt(m, Math.max(a.x, b.x) + op.r));
      rows(Math.min(a.y, b.y) - op.r, Math.max(a.y, b.y) + op.r, (row, y) => {
        for (let c = c1; c <= c2; c++) {
          const x = centerX(m, c), t = len ? Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / len)) : 0;
          if ((x - a.x - t * dx) ** 2 + (y - a.y - t * dy) ** 2 <= r2) m.bits[row * m.cols + c] = value;
        }
      });
    }
  }
  return m;
}

// ------------------------------------------------------------------ what's under it
export function isCovered(m: FogMask | null, p: Point): boolean {
  if (!m) return false;
  const c = colAt(m, p.x), r = rowAt(m, p.y);
  return c >= 0 && r >= 0 && c < m.cols && r < m.rows && m.bits[r * m.cols + c] === 1;
}

/** A token is under it when the middle of every cell it stands on is. */
export function isTokenCovered(m: FogMask | null, grid: Grid | null, t: Pick<Token, "x" | "y" | "size">): boolean {
  if (!m) return false;
  const { width, height } = cleanGrid(grid), n = Math.max(1, Math.round(t.size));
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) if (!isCovered(m, { x: t.x + (i + 0.5) * width, y: t.y + (j + 0.5) * height })) return false;
  return true;
}

// ------------------------------------------------------------------ whatever came in
function cleanShape(s: any): FogShape | null {
  const n = (v: unknown, min: number, max: number) => clampNumber(v, min, max, null);
  const cols = n(s?.cols, 1, MOST + 8), rows = n(s?.rows, 1, MOST + 8), cw = n(s?.cw, 1, 5000), ch = n(s?.ch, 1, 5000), x0 = n(s?.x0, -FAR, FAR), y0 = n(s?.y0, -FAR, FAR);
  return cols === null || rows === null || cw === null || ch === null || x0 === null || y0 === null ? null
    : { cols: Math.floor(cols), rows: Math.floor(rows), cw, ch, x0, y0 };
}

/** Null when it isn't a drawing. */
export function cleanFogOp(raw: any): FogOp | null {
  if (!raw || typeof raw !== "object") return null;
  const point = (p: any): Point | null => {
    const x = clampNumber(p?.x, -FAR, FAR, null), y = clampNumber(p?.y, -FAR, FAR, null);
    return x === null || y === null ? null : { x, y };
  };
  const points = (list: any) => (Array.isArray(list) ? list.slice(0, POINTS).map(point).filter((p): p is Point => p !== null) : []);
  const shape = raw.on ? cleanShape(raw.on) : null;
  const base = { cover: raw.cover === true, ...(typeof raw.group === "string" ? { group: raw.group.slice(0, 40) } : {}), ...(isShade(raw.layer) ? { layer: raw.layer } : {}), ...(shape ? { on: shape } : {}) };
  switch (raw.kind) {
    case "all": return { ...base, kind: "all" };
    case "rect": { const a = point(raw.a), b = point(raw.b); return a && b && { ...base, kind: "rect", a, b }; }
    case "poly": { const p = points(raw.points); return p.length < 3 ? null : { ...base, kind: "poly", points: p }; }
    case "stroke": { const p = points(raw.points), r = clampNumber(raw.r, 1, 5000, null); return !p.length || r === null ? null : { ...base, kind: "stroke", points: p, r }; }
    default: return null;
  }
}
