// How far characters see. A monster beyond that isn't there for a player, and the map is black. Only arithmetic; in table pixels.
import { isCovered, type Shades } from "./fog";
import { cleanGrid, roundCell, type Grid } from "./grid";
import { clampNumber } from "./limits";
import { runsTable, unseen } from "./roles";
import type { Point, Token } from "./tokens";
import { crosses, type Wall } from "./walls";
import type { AreaKind, Cone } from "./drawings";

/** How much light there is on a map. */
export const LIGHTS = ["normal", "twilight", "dark"] as const;
export type Light = (typeof LIGHTS)[number];
export const isLight = (v: unknown): v is Light => (LIGHTS as readonly unknown[]).includes(v);

/** How far in each light, in the grid's unit (feet or meters), in all directions; null: no limit. */
export type Vision = Record<Light, number | null>;
export const MOST_VISION = 10_000;

export const canManageVision = runsTable;

export function cleanVision(raw: any): Vision {
  const far = (v: unknown) => (v === null || v === undefined || v === "" ? null : clampNumber(v, 0, MOST_VISION, null));
  return { normal: far(raw?.normal), twilight: far(raw?.twilight), dark: far(raw?.dark) };
}

/**
 * A token someone sees with, and how many cells around its center they see in the map's light; `lit`: how far in the other lights
 * there are on it (made by a light the master put, or painted).
 */
export type Eye = { id: string; cells: number; lit?: Partial<Record<Light, number>> };

// ---------------------------------------------------------------- lights the master puts on a map
/** Within `range` (in the grid's unit) of its middle, and not behind a wall, it's at least `level`. `all`: as far as the scene goes (a
 * room's lamp, the sun through a window): only walls stop it. `strength`: only of one an effect gives (EffectLight). */
export type MapLight = { id: string; x: number; y: number; range: number; level: Light; all?: true; color?: string; strength?: number };
/** A light's glow, "#rrggbb": everyone sees it on the map where it shines. None: it only lets one see. */
export const cleanLightColor = (raw: unknown): string | undefined => (typeof raw === "string" && /^#[0-9a-f]{6}$/i.test(raw) ? raw.toLowerCase() : undefined);
/** How far a light reaches, in cells. */
export const lightCells = (l: Pick<MapLight, "range" | "all">, perCell: number) => (l.all ? Infinity : l.range / perCell);
export const LIGHT_LIMITS = { lights: 100, range: 1000, side: 100_000, strength: 20 } as const;
const DARKNESS: Record<Light, number> = { normal: 0, twilight: 1, dark: 2 };
/** `a` lets one see more than `b`. */
export const brighter = (a: Light, b: Light) => DARKNESS[a] < DARKNESS[b];

export function cleanLights(raw: unknown): MapLight[] {
  if (!Array.isArray(raw)) return [];
  const out: MapLight[] = [], ids = new Set<string>();
  for (const l of raw.slice(0, LIGHT_LIMITS.lights)) {
    if (!l || typeof l !== "object") continue;
    const id = typeof l.id === "string" && /^[\w-]{1,40}$/.test(l.id) && !ids.has(l.id) ? l.id : null;
    const x = clampNumber(l.x, -LIGHT_LIMITS.side, LIGHT_LIMITS.side, null), y = clampNumber(l.y, -LIGHT_LIMITS.side, LIGHT_LIMITS.side, null);
    const range = clampNumber(l.range, 0, LIGHT_LIMITS.range, null);
    if (!id || x === null || y === null || range === null || !isLight(l.level) || l.level === "dark") continue;
    ids.add(id);
    const color = cleanLightColor(l.color);
    out.push({ id, x: Math.round(x), y: Math.round(y), range, level: l.level, ...(l.all === true ? { all: true as const } : {}), ...(color ? { color } : {}) });
  }
  return out;
}

// ---------------------------------------------------------------- lights effects give (a torch, a light spell)
/** The light an effect of the master's gives whoever bears it, around them (it goes where they go); or, put by a roll with a kept area,
 *  in that area. Darkness, and the light of an area, are zones: they overrule the map's light, painted shades and the master's lights.
 *  `strength` (none: 0): where they meet, the stronger one wins, and the darker one of equals. */
export type EffectLight = { level: Light; range: number; color?: string; strength?: number };
export function cleanEffectLight(raw: any): EffectLight | undefined {
  const range = clampNumber(raw?.range, 0, LIGHT_LIMITS.range, null), color = raw?.level !== "dark" ? cleanLightColor(raw?.color) : undefined;
  const strength = Math.round(clampNumber(raw?.strength, 0, LIGHT_LIMITS.strength, 0) ?? 0);
  return isLight(raw?.level) && range ? { level: raw.level, range, ...(color ? { color } : {}), ...(strength ? { strength } : {}) } : undefined;
}
/** Of these, the farthest of each strength, without those a stronger one covers. */
function farthest(these: readonly EffectLight[]): EffectLight[] {
  const out: EffectLight[] = [];
  for (const l of [...these].sort((a, b) => (b.strength ?? 0) - (a.strength ?? 0) || b.range - a.range)) if (out.every(x => x.range < l.range)) out.push(l);
  return out;
}
type Bearer = Pick<Token, "id" | "x" | "y" | "size" | "effects" | "hidden" | "fogged">;
/** The lights the tokens carry through their effects (`book`: the master's effects, by name); none from hidden ones. */
export function carriedLights(tokens: Iterable<Bearer>, book: readonly { name: string; light?: EffectLight }[], grid: Grid | null): MapLight[] {
  const lit = new Map(book.filter(e => e.light).map(e => [e.name.toLowerCase(), e.light!]));
  if (!lit.size) return [];
  const { width: w, height: h } = cleanGrid(grid), out: MapLight[] = [];
  for (const t of tokens) {
    if (unseen(t)) continue;
    // one that came with a kept area lights that area, not its bearer
    const mine = (t.effects ?? []).flatMap(e => { const l = !e.area && !e.within && lit.get(e.name.toLowerCase()); return l ? [l] : []; });
    // the farthest of each level and strength is enough
    for (const level of ["normal", "twilight"] as const) {         // darkness around a bearer is a zone (effectZones)
      const these = mine.filter(l => l.level === level), far = farthest(these);
      const color = [...these].sort((a, b) => b.range - a.range).find(l => l.color)?.color;     // the farthest one's glow
      far.forEach(({ range, strength }, i) => out.push({
        id: `fx-${t.id}-${level}${strength ? `-${strength}` : ""}`, x: t.x + (t.size * w) / 2, y: t.y + (t.size * h) / 2, range, level,
        ...(color && i === far.length - 1 ? { color } : {}), ...(strength ? { strength } : {}),
      }));
    }
  }
  return out;
}

// ---------------------------------------------------------------- zones: light, twilight or darkness that effects make
/** A polygon in table pixels where it's that light, whatever else is there (but a stronger light someone carries brightens it). */
export type LightZone = { level: Light; strength: number; points: Point[] };
type ZoneArea = { kind: string; points: Point[]; angle?: Cone; token?: string; effects?: string[] };
const ROUND = 32;
const ring = (c: Point, rx: number, ry: number, from = 0, to = 2 * Math.PI): Point[] => {
  const n = Math.max(4, Math.ceil((ROUND * (to - from)) / (2 * Math.PI)));
  return Array.from({ length: n + 1 }, (_, i) => { const a = from + ((to - from) * i) / n; return { x: c.x + rx * Math.cos(a), y: c.y + ry * Math.sin(a) }; });
};
/** An area's outline in table pixels (close to how it's drawn); `more`: cells a circle has around it (half the token it follows). */
export function areaPolygon(kind: AreaKind, points: Point[], grid: Grid | null, angle?: Cone, more = 0): Point[] {
  const { width: w, height: h } = cleanGrid(grid), [a, b] = points as [Point, Point];
  const dx = b.x - a.x, dy = b.y - a.y, long = Math.hypot(dx, dy) || 1, ux = dx / long, uy = dy / long;
  const at = (along: number, beside: number): Point => ({ x: a.x + ux * along - uy * beside, y: a.y + uy * along + ux * beside });
  switch (kind) {
    case "circle": { const r = Math.hypot(dx / w, dy / h) + more; return ring(a, r * w, r * h).slice(0, -1); }
    case "square": return [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
    case "line": { const half = Math.min(w, h) / 2; return [at(0, -half), at(long, -half), at(long, half), at(0, half)]; }
    case "cone": {
      if (angle !== 90) return [a, at(long, -long / 2), at(long, long / 2)];
      const t = Math.atan2(dy, dx);
      return [a, ...ring(a, long, long, t - Math.PI / 4, t + Math.PI / 4)];
    }
  }
}
export function inPolygon(p: Point, poly: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
/**
 * The zones effects make: the kept areas of rolls that put an effect with a light (each in its effect's light), and darkness around
 * whoever bears such an effect (not from an area). The order counts: a later one wins where they overlap; the strongest last, and the darkest of equals.
 */
export function effectZones(drawings: Iterable<ZoneArea>, tokens: Iterable<Bearer>, book: readonly { name: string; light?: EffectLight }[], grid: Grid | null): LightZone[] {
  const lit = new Map(book.filter(e => e.light).map(e => [e.name.toLowerCase(), e.light!]));
  if (!lit.size) return [];
  const { width: w, height: h, perCell } = cleanGrid(grid), byId = new Map([...tokens].map(t => [t.id, t])), out: LightZone[] = [];
  const middle = (t: Bearer): Point => ({ x: t.x + (t.size * w) / 2, y: t.y + (t.size * h) / 2 });
  for (const d of drawings) {
    if (!d.effects?.length || !(["circle", "cone", "line", "square"] as const).includes(d.kind as AreaKind) || d.points.length < 2) continue;
    const its = d.effects.flatMap(n => { const l = lit.get(n.toLowerCase()); return l ? [{ level: l.level, strength: l.strength ?? 0 }] : []; });
    if (!its.length) continue;
    const t = d.token ? byId.get(d.token) : undefined;
    if (d.token && (!t || unseen(t))) continue;
    const c = t && middle(t), points = c ? d.points.map(p => ({ x: c.x + p.x, y: c.y + p.y })) : d.points;
    out.push({ ...its.sort(weakestFirst)[its.length - 1]!, points: areaPolygon(d.kind as AreaKind, points, grid, d.angle, t ? t.size / 2 : 0) });
  }
  for (const t of byId.values()) {
    if (unseen(t)) continue;
    const dark = (t.effects ?? []).flatMap(e => { const l = !e.area && !e.within && lit.get(e.name.toLowerCase()); return l && l.level === "dark" ? [l] : []; });
    for (const { range, strength = 0 } of farthest(dark)) { const r = range / perCell + t.size / 2; out.push({ level: "dark", strength, points: ring(middle(t), r * w, r * h).slice(0, -1) }); }
  }
  return out.sort(weakestFirst);
}
const weakestFirst = (x: Omit<LightZone, "points">, y: Omit<LightZone, "points">) => x.strength - y.strength || DARKNESS[x.level] - DARKNESS[y.level];
/** The zone that counts at a point (the strongest there, then the darkest); undefined: none there. */
export function zoneAt(zones: readonly LightZone[] | undefined, p: Point): LightZone | undefined {
  let at: LightZone | undefined;
  for (const z of zones ?? []) if (inPolygon(p, z.points)) at = z;
  return at;
}

/** The light at a point: an effect's zone, then painted darkness, then painted twilight, then the map's. */
export function lightAt(base: Light, shades: Partial<Shades> | null | undefined, p: Point, zones?: readonly LightZone[]): Light {
  const zone = zoneAt(zones, p);
  if (zone) return zone.level;
  if (isCovered(shades?.dark ?? null, p)) return "dark";
  if (isCovered(shades?.twilight ?? null, p)) return "twilight";
  return base;
}

// ---------------------------------------------------------------- how far eyes see
/** How far an effect lets its bearer see at least, in the lights it names (darkvision from a spell). */
export type EffectVision = Partial<Vision>;
export function cleanEffectVision(raw: any): EffectVision | undefined {
  const out: EffectVision = {};
  for (const l of LIGHTS) { const far = clampNumber(raw?.[l], 0, MOST_VISION, null); if (far) out[l] = far; }
  return Object.keys(out).length ? out : undefined;
}
type SightBook = readonly { name: string; vision?: EffectVision }[];
type Seer = Pick<Token, "vision" | "size"> & Partial<Pick<Token, "effects">>;
/** How far it sees in that light, in the grid's unit; null: no limit. Its own number (or the table's), or an effect's when that's farther. */
export function visionOf(t: Seer, light: Light, standard?: Vision, book: SightBook = []): number | null {
  const own = t.vision?.[light] ?? standard?.[light] ?? null;
  if (own === null || !t.effects?.length) return own;
  const names = new Set(t.effects.map(e => e.name.toLowerCase()));
  return Math.max(own, ...book.flatMap(e => (e.vision?.[light] && names.has(e.name.toLowerCase()) ? [e.vision[light]] : [])));
}

/** How far each eye sees in the other lights on the map (`painted`: the shades painted on it); only when there are such. */
export function litFor(t: Seer, light: Light, lights: readonly MapLight[], grid: Grid | null, standard?: Vision, painted: readonly Light[] = [], book?: SightBook): Eye["lit"] {
  const lit: Partial<Record<Light, number>> = {}, darkest = [light, ...painted];
  const levels = new Set([...painted, ...lights.map(x => x.level).filter(l => darkest.some(d => brighter(l, d)))]);
  for (const l of levels) if (l !== light) lit[l] = cellsSeen(t, l, grid, standard, book) ?? MOST_VISION;
  return Object.keys(lit).length ? lit : undefined;
}
type Place = Pick<Token, "x" | "y" | "size">;

/** From its edge on; null: no limit. `standard`: the table's (System), for a light the token has no number for; `book`: the master's effects. */
export function cellsSeen(t: Seer, light: Light, grid: Grid | null, standard?: Vision, book?: SightBook): number | null {
  const far = visionOf(t, light, standard, book);
  return far === null ? null : far / cleanGrid(grid).perCell + t.size / 2;
}

/** How many cells an eye sees in that light, on a map in `base` light. */
export const eyeReach = (e: Eye, light: Light, base: Light) => (light === base ? e.cells : e.lit?.[light] ?? e.cells);

/**
 * A token is seen when the middle of any cell it stands on is, and no wall is in between. `eyes` null: there's no limit. How far
 * depends on the light there: the map's (`base`), or a shade painted there, or a brighter light that reaches it (into a zone, only
 * one stronger than it).
 */
export function inSight(eyes: readonly Eye[] | null, where: (id: string) => Place | undefined, grid: Grid | null, t: Place, walls: readonly Wall[] = [], lights: readonly MapLight[] = [], base: Light = "normal", shades?: Partial<Shades> | null, zones?: readonly LightZone[]): boolean {
  if (!eyes) return true;
  const { width: w, height: h, perCell } = cleanGrid(grid), one = roundCell(grid), n = Math.max(1, Math.round(t.size));
  const cellsTo = (a: Point, b: Point) => Math.hypot((b.x - a.x) / one.x, (b.y - a.y) / one.y);
  /** near enough in that cell's light, or in a brighter light that reaches it */
  const near = (e: Eye, from: Point, c: Point) => {
    const zone = zoneAt(zones, c), here = zone?.level ?? lightAt(base, shades, c), far = cellsTo(from, c);
    return far <= eyeReach(e, here, base) + 1e-6 || lights.some(l =>
      (!zone || (l.strength ?? 0) > zone.strength) && brighter(l.level, here) && cellsTo(l, c) <= lightCells(l, perCell) + 1e-6 && far <= eyeReach(e, l.level, base) + 1e-6 && !crosses(l, c, walls));
  };
  return eyes.some(e => {
    const from = where(e.id);
    if (!from) return false;
    const eye = { x: from.x + (from.size * w) / 2, y: from.y + (from.size * h) / 2 };
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const c = { x: t.x + (i + 0.5) * w, y: t.y + (j + 0.5) * h };
        if (near(e, eye, c) && !crosses(eye, c, walls)) return true;
      }
    return false;
  });
}
