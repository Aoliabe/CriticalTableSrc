// seeThrough.ts — an object over the tokens (a roof, treetops) fades around each token one may see under it: a soft circle,
// the object at 35% in its middle, back to whole at its edge (soft over the outer third). Players: around their own characters;
// those who run the table: around every token.
import type { Grid, Picture, Token } from "@criticaltable/shared";
import { cellOf } from "./cells";

/** How much of the object is left in the circle's middle. */
export const SEE_THROUGH = 0.35;
type Box = { x: number; y: number; w: number; h: number };
type Circle = { x: number; y: number; r: number };

/** The circle around a token: as wide as the token, and a quarter square more. */
export function circleOf(g: Grid, t: Pick<Token, "x" | "y" | "size">): Circle {
  const { w, h } = cellOf(g);
  return { x: t.x + (t.size * w) / 2, y: t.y + (t.size * h) / 2, r: (t.size * Math.max(w, h)) / 2 + Math.max(w, h) / 4 };
}

/**
 * The CSS mask of an object's box (it lies unturned on the table; its file turns inside it): one circle per token that
 * touches it, each laid over the others (intersect). "" when none touches it.
 */
export function maskOf(box: Box, circles: readonly Circle[]): string {
  const near = circles.filter(c => c.x + c.r > box.x && c.x - c.r < box.x + box.w && c.y + c.r > box.y && c.y - c.r < box.y + box.h);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return near.map(c => {
    const at = `${r2(c.x - box.x)}px ${r2(c.y - box.y)}px`;
    return `radial-gradient(circle ${r2(c.r)}px at ${at}, rgba(0,0,0,${SEE_THROUGH}) 0, rgba(0,0,0,${SEE_THROUGH}) ${r2((c.r * 2) / 3)}px, #000 ${r2(c.r)}px)`;
  }).join(", ");
}

/** An object over the tokens that fades around them. */
export const fades = (p: Pick<Picture, "layer" | "seeThrough">) => p.layer === "above" && p.seeThrough !== false;
