// view.ts — how the table lies in the window: where its corner is, and how big it's shown. Only arithmetic.
import type { Point } from "@criticaltable/shared";

export type View = { x: number; y: number; scale: number };
export type Size = { w: number; h: number };

export const START: View = { x: 0, y: 0, scale: 1 };
export const MIN_SCALE = 0.2;
const STEP = 0.1;

/** A point of the window, on the table. */
export const toTable = (v: View, p: Point): Point => ({ x: (p.x - v.x) / v.scale, y: (p.y - v.y) / v.scale });

/** Another scale; the spot under `p` (a point of the window) stays under it. */
export function zoomAt(v: View, p: Point, scale: number): View {
  const s = Math.max(MIN_SCALE, scale), k = s / v.scale;
  return { scale: s, x: p.x - (p.x - v.x) * k, y: p.y - (p.y - v.y) * k };
}

/** Two fingers, from where they were to where they are: what's under them stays there. */
export function pinch(v: View, [a, b]: [Point, Point], [c, d]: [Point, Point]): View {
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, apart = Math.hypot(b.x - a.x, b.y - a.y);
  const z = zoomAt(v, mid, apart ? (v.scale * Math.hypot(d.x - c.x, d.y - c.y)) / apart : v.scale);
  return { ...z, x: z.x + (c.x + d.x) / 2 - mid.x, y: z.y + (c.y + d.y) / 2 - mid.y };
}

/** One turn of the wheel: up is closer. */
export const wheel = (v: View, p: Point, deltaY: number) => zoomAt(v, p, v.scale + (deltaY > 0 ? -STEP : STEP));

/** The whole width (or height) of the scene, from its corner. */
export const fit = (map: Size & Partial<Point>, frame: Size, side: "w" | "h"): View => {
  const scale = frame[side] / map[side];
  return { x: 0 - (map.x ?? 0) * scale, y: 0 - (map.y ?? 0) * scale, scale };
};

/** `p` of the table in the middle of the window. */
export const centered = (v: View, p: Point, frame: Size): View => ({ ...v, x: frame.w / 2 - p.x * v.scale, y: frame.h / 2 - p.y * v.scale });

export const recenter = (v: View): View => ({ ...v, x: 0, y: 0 });
