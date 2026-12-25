// arrive.ts — where tokens that come to a scene are put: together, in its entrance or around a spot. Only arithmetic.
import type { Area, Grid, Point } from "@criticaltable/shared";

/**
 * Top-left corners for `n` tokens, side by side, each with `step` cells to a side. In an area they spread as its shape is,
 * about its middle; those that don't fit go on around it. Around a point (an area without sides), they make a square.
 */
export function arriveAt(g: Grid, area: Area, n: number, step: number): Point[] {
  if (n < 1) return [];
  const { width: w, height: h, xOffset, yOffset } = g, near = 0.01;
  // the area's cells: whole ones only
  const left = Math.ceil((area.x - xOffset) / w - near), right = Math.floor((area.x + area.w - xOffset) / w + near);
  const top = Math.ceil((area.y - yOffset) / h - near), bottom = Math.floor((area.y + area.h - yOffset) / h + near);
  const cols = Math.max(1, Math.floor((right - left) / step)), rows = Math.max(1, Math.floor((bottom - top) / step));
  let across = Math.min(n, Math.ceil(Math.sqrt((n * cols) / rows)));
  if (n <= cols * rows) across = Math.max(Math.ceil(n / rows), Math.min(cols, across));
  const down = Math.ceil(n / across);
  const start = (from: number, to: number, middle: number, cells: number) => {
    const at = Math.round(middle - cells / 2);
    return cells <= to - from ? Math.min(Math.max(at, from), to - cells) : at;            // in the area, if it fits
  };
  const col0 = start(left, right, (area.x + area.w / 2 - xOffset) / w, across * step), row0 = start(top, bottom, (area.y + area.h / 2 - yOffset) / h, down * step);
  return Array.from({ length: n }, (_, i) => ({ x: xOffset + (col0 + (i % across) * step) * w, y: yOffset + (row0 + Math.floor(i / across) * step) * h }));
}
