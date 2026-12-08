// The grid on the table.
import { clampNumber } from "./limits";

export type GridType = "orthogonal" | "isometric" | "hex";
export const DIAGONALS = ["one", "alternate", "double", "exact"] as const;
export type Diagonals = (typeof DIAGONALS)[number];

export type Grid = {
  type: GridType;
  width: number;
  height: number;
  show: boolean;
  color: string;
  alpha: number;
  xOffset: number;
  yOffset: number;
  /** How far one cell is, in `unit` (e.g. 5 ft or 1.5 m). */
  perCell: number;
  unit: "ft" | "m";
  /** Squares and isometric: how diagonal steps count when measuring (hexagons have none). */
  diagonals: Diagonals;
};

export const DEFAULT_GRID: Grid = {
  type: "orthogonal", width: 70, height: 70, show: false, color: "#000000", alpha: 0.6, xOffset: 0, yOffset: 0,
  perCell: 5, unit: "ft", diagonals: "one",
};

/** A grid within limits, whatever came in. */
export function cleanGrid(g: any): Grid {
  return {
    type: ["orthogonal", "isometric", "hex"].includes(g?.type) ? g.type : "orthogonal",
    width: clampNumber(g?.width, 8, 1000, 70),
    height: clampNumber(g?.height, 8, 1000, 70),
    show: !!g?.show,
    color: /^#[0-9a-f]{6}$/i.test(g?.color) ? g.color : "#000000",
    alpha: clampNumber(g?.alpha, 0.05, 1, 0.6),
    xOffset: clampNumber(g?.xOffset, -500, 500, 0),
    yOffset: clampNumber(g?.yOffset, -500, 500, 0),
    perCell: clampNumber(g?.perCell, 0.1, 10000, g?.unit === "m" ? 1.5 : 5),
    unit: g?.unit === "m" ? "m" : "ft",
    diagonals: DIAGONALS.includes(g?.diagonals) ? g.diagonals : "one",
  };
}

/** Of a cell, for what's round: a circle in cells is an ellipse on the table. Neighboring hexagons are this far apart, and a
 *  diamond's side is this long (on the table, across and down). */
export function roundCell(raw: Grid | null): { x: number; y: number } {
  const g = cleanGrid(raw), k = g.type === "hex" ? Math.sqrt(3) / 2 : g.type === "isometric" ? Math.SQRT1_2 : 1;
  return { x: g.width * k, y: g.height * k };
}

/** How a table measures. */
export type Measures = Pick<Grid, "unit" | "diagonals">;
/** A grid measured so; in another unit its cells are as big as they were (5 ft: 1.5 m). */
export function measured(g: Grid, { unit, diagonals }: Measures): Grid {
  if (g.unit === unit) return g.diagonals === diagonals ? g : { ...g, diagonals };
  return { ...g, unit, diagonals, perCell: Math.max(0.1, Math.round(g.perCell * (unit === "m" ? 0.3 : 1 / 0.3) * 100) / 100) };
}
