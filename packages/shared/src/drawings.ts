// What people draw on a map (areas, and by hand), and what they point at for a moment (rulers, pings).
import { LIMITS, clampNumber } from "./limits";
import { plays, runsTable } from "./roles";
import type { Point } from "./tokens";

/** Areas have two points: where they begin (or their middle), and where they reach. */
export const AREAS = ["circle", "cone", "line", "square"] as const;
export type AreaKind = (typeof AREAS)[number];
export type DrawingKind = AreaKind | "free";
/** How wide a cone opens, in degrees: as wide as it's long, or a quarter of a circle. */
export const CONES = [53, 90] as const;
export type Cone = (typeof CONES)[number];

export type NewDrawing = {
  kind: DrawingKind;
  /** in table pixels */
  points: Point[];
  color: string;
  /** only of cones */
  angle?: Cone;
  /** only of what's drawn by hand, in table pixels */
  width?: number;
  /** only for those who run the table */
  secret?: boolean;
  /** an area that follows it: its points are counted from the token's middle */
  token?: string;
};
export type Drawing = NewDrawing & {
  id: string;
  /** "u:<userId>" or "g:<guestId>" */
  owner: string;
  /** their name */
  who: string;
  /** of someone who runs the table: it's under the fog */
  under?: boolean;
  /** a kept area that rolls aimed past (one alone in maps saved before): read it with `aimsOf` */
  aim?: AreaAim | AreaAim[];
  /** a kept area's roll: the names of the effects it holds, shown on it */
  effects?: string[];
  /** a kept area whose effects work only inside it: the tokens in it now (its owner's or the master's browser tells) */
  inside?: string[];
};

/** A roll that waits for tokens to come into its area: its message, the tokens it reaches once they do, the resources it changes,
 *  and how much a critical multiplies. */
export type AreaAim = { msg: number; wait: string[]; res: number[]; times?: number;
  /** it reaches anyone who comes in, not only those picked: all but these (reached already, its roller, those spared) */ but?: string[] };
/** The effects of a token that work where it stands: those that work only inside an area rest while it's out of it
 *  (an area this person isn't told of, a secret one, counts as working). */
export const working = <E extends { within?: string }>(effects: readonly E[] | undefined, token: string, drawings: readonly Pick<Drawing, "id" | "inside">[]): E[] =>
  (effects ?? []).filter(e => { const d = e.within ? drawings.find(x => x.id === e.within) : undefined; return !d || !!d.inside?.includes(token); });
/** Whether a kept area's roll still waits for this token to come in. */
export const awaits = (a: AreaAim, token: string) => a.wait.includes(token) || (!!a.but && !a.but.includes(token));
export const aimsOf = (d: Pick<Drawing, "aim">): AreaAim[] => (Array.isArray(d.aim) ? d.aim : d.aim ? [d.aim] : []);

type AnyRole = string | null | undefined;
export const canDraw = plays;
export const canErase = (role: AnyRole, key: string, d: Pick<Drawing, "owner">) => runsTable(role) || (plays(role) && d.owner === key);
export const seesDrawing = (role: AnyRole, d: Pick<Drawing, "secret">) => !d.secret || runsTable(role);

const FAR = 100_000;
export const isArea = (kind: unknown): kind is AreaKind => (AREAS as readonly unknown[]).includes(kind);
export const cleanColor = (v: unknown): string => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : "#ffd54f");

/** One point within limits, or null. */
export function cleanPoint(p: any): Point | null {
  const [x, y] = [p?.x, p?.y];
  return typeof x === "number" && typeof y === "number" && Math.abs(x) <= FAR && Math.abs(y) <= FAR ? { x, y } : null;
}
export const cleanPath = (raw: unknown, max: number): Point[] =>
  (Array.isArray(raw) ? raw.slice(0, max) : []).map(cleanPoint).filter((p): p is Point => !!p);

/** What someone sends to draw, within limits; null when it can't be drawn. */
export function cleanDrawing(raw: any): NewDrawing | null {
  const kind: unknown = raw?.kind;
  if (kind !== "free" && !isArea(kind)) return null;
  const points = cleanPath(raw.points, kind === "free" ? LIMITS.drawingPoints : 2);
  if (points.length < 2 || (kind !== "free" && points[0]!.x === points[1]!.x && points[0]!.y === points[1]!.y)) return null;
  return {
    kind, points, color: cleanColor(raw.color),
    ...(kind === "cone" ? { angle: raw.angle === 90 ? 90 : 53 } : {}),
    ...(kind === "free" ? { width: clampNumber(raw.width, 1, 80, 4) } : {}),
    ...(raw.secret === true ? { secret: true } : {}),
    ...(kind !== "free" && typeof raw.token === "string" && raw.token.length <= 64 ? { token: raw.token } : {}),
  };
}

/** Seen by the others while someone measures: `key` tells one ruler from another. */
export type Ruled = { key: string; points: Point[]; who: string; color: string };
export type Pinged = { at: Point; who: string; color: string; /** everyone looks there */ look?: boolean };
