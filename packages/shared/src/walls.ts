// walls.ts — walls on a scene: segments in table pixels that tokens don't walk through and nobody sees through. Only geometry.
import type { AssetMeta } from "./media";
import type { Point } from "./tokens";

/**
 * `picture`: the map it was drawn on, which it moves, turns and mirrors with; "" on none. Walls from before have none at
 * all, and get the map under them the first time one moves (`followPicture` in scenes.ts).
 */
export type Wall = { id: string; a: Point; b: Point; picture?: string; /** absent: both */ blocks?: WallBlocks; /** a door in it */ door?: Door };
/**
 * A door: closed, it's a wall; open, nothing. `locked`: only those who run the table open it. `token`: its body, a token
 * with its picture and resources (hit points, damage reduction), struck like any other; `broken`: those ran out, it stays open.
 */
export type Door = { open?: true; locked?: true; broken?: true; token?: string; /** its pictures, closed and open */ closedLook?: DoorLook; openLook?: DoorLook; /** what the master calls it (players don't see it) */ name?: string };
export const DOOR_NAME = 40;
/** A picture (or video) laid along a door's wall, as long as it. */
export type DoorLook = { type: "image" | "video"; asset: AssetMeta };
export const DOOR_LOOKS = ["closedLook", "openLook"] as const;
/** Without its pictures: their files are checked where they're known (the server's cleanAsset). */
export function cleanDoor(raw: any): Door | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const token = typeof raw.token === "string" && /^[\w-]{1,64}$/.test(raw.token) ? raw.token : undefined;
  const name = typeof raw.name === "string" ? raw.name.replace(/\s+/g, " ").trim().slice(0, DOOR_NAME) : "";
  return { ...(raw.open === true && { open: true }), ...(raw.locked === true && { locked: true }), ...(raw.broken === true && { broken: true, open: true }), ...(token && { token }), ...(name && { name }) };
}
/** Where a door's mark is, and how near a token must be to open it (in cells, from the token's middle). */
export const doorMiddle = (w: Pick<Wall, "a" | "b">): Point => ({ x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 });
export const DOOR_REACH = 2;
/** What a wall stops: tokens only (a 2.5D façade one should still see) or sight only (a window). */
export type WallBlocks = "move" | "sight";
export const cleanWallBlocks = (v: unknown): WallBlocks | undefined => (v === "move" || v === "sight" ? v : undefined);

const moveOf = new WeakMap<readonly Wall[], Wall[]>(), sightOf = new WeakMap<readonly Wall[], Wall[]>();
const only = (memo: WeakMap<readonly Wall[], Wall[]>, walls: readonly Wall[], skip: WallBlocks): Wall[] => {
  let out = memo.get(walls);
  if (!out) memo.set(walls, (out = walls.filter(w => w.blocks !== skip && !w.door?.open)));
  return out;
};
/** The walls tokens can't walk through (open doors aren't) (the same list while `walls` is). */
export const movesStoppedBy = (walls: readonly Wall[]) => only(moveOf, walls, "sight");
/** The walls nobody sees through (the same list while `walls` is, so what was worked out from it may be kept). */
export const sightStoppedBy = (walls: readonly Wall[]) => only(sightOf, walls, "move");
type Segment = Pick<Wall, "a" | "b">;

const EPS = 1e-9;
const cross = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx;

/** Where p→q meets the wall, as how far along p→q (0 to 1); null: it doesn't. Touching an end counts. */
function meet(p: Point, q: Point, w: Segment): number | null {
  const rx = q.x - p.x, ry = q.y - p.y, sx = w.b.x - w.a.x, sy = w.b.y - w.a.y;
  const d = cross(rx, ry, sx, sy);
  if (Math.abs(d) < EPS) return null;                          // side by side: never in the way
  const qx = w.a.x - p.x, qy = w.a.y - p.y;
  const t = cross(qx, qy, sx, sy) / d, u = cross(qx, qy, rx, ry) / d;
  return t >= -EPS && t <= 1 + EPS && u >= -EPS && u <= 1 + EPS ? t : null;
}

/** A wall is between a and b. */
export function crosses(a: Point, b: Point, walls: readonly Segment[]): boolean {
  if (!walls.length) return false;
  const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x), minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
  for (const w of walls) {
    if (Math.max(w.a.x, w.b.x) < minX || Math.min(w.a.x, w.b.x) > maxX || Math.max(w.a.y, w.b.y) < minY || Math.min(w.a.y, w.b.y) > maxY) continue;
    if (meet(a, b, w) !== null) return true;
  }
  return false;
}

/** How far a point is from a wall. */
export function distanceToWall(p: Point, w: Segment): number {
  const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y, len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p.x - w.a.x) * dx + (p.y - w.a.y) * dy) / len)) : 0;
  return Math.hypot(p.x - (w.a.x + t * dx), p.y - (w.a.y + t * dy));
}

/**
 * What can be seen from `from`, as a polygon (its corners in order around it), inside `bounds`. Rays toward every wall end
 * (and a hair to each side of it) stop at the nearest wall.
 */
export function visibilityPolygon(from: Point, walls: readonly Segment[], bounds: { x: number; y: number; w: number; h: number }): Point[] {
  const { x: x0, y: y0 } = bounds, x1 = x0 + bounds.w, y1 = y0 + bounds.h;
  const edges: Segment[] = [
    { a: { x: x0, y: y0 }, b: { x: x1, y: y0 } }, { a: { x: x1, y: y0 }, b: { x: x1, y: y1 } },
    { a: { x: x1, y: y1 }, b: { x: x0, y: y1 } }, { a: { x: x0, y: y1 }, b: { x: x0, y: y0 } },
  ];
  const all = [...walls, ...edges];
  const angles: number[] = [];
  for (const w of all) for (const p of [w.a, w.b]) {
    const t = Math.atan2(p.y - from.y, p.x - from.x);
    angles.push(t - 1e-4, t, t + 1e-4);
  }
  angles.sort((a, b) => a - b);
  const far = 2 * (bounds.w + bounds.h + Math.abs(from.x - x0) + Math.abs(from.y - y0));
  const out: Point[] = [];
  for (const t of angles) {
    const to = { x: from.x + Math.cos(t) * far, y: from.y + Math.sin(t) * far };
    let best = 1;
    for (const w of all) {
      const k = meet(from, to, w);
      if (k !== null && k < best && k > EPS) best = k;
    }
    out.push({ x: from.x + (to.x - from.x) * best, y: from.y + (to.y - from.y) * best });
  }
  return out;
}

/** A stroke made fewer points: those closer than `step` to the line between their neighbors go (Douglas-Peucker). */
export function simplifyStroke(points: readonly Point[], step: number): Point[] {
  if (points.length < 3) return [...points];
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    let most = 0, at = -1;
    for (let k = i + 1; k < j; k++) {
      const d = distanceToWall(points[k]!, { a: points[i]!, b: points[j]! });
      if (d > most) { most = d; at = k; }
    }
    if (at >= 0 && most > step) { keep[at] = true; stack.push([i, at], [at, j]); }
  }
  return points.filter((_, i) => keep[i]);
}
