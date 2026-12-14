// scenes.ts — a scene holds maps: pictures laid out on one table, each moved, turned, mirrored and resized, and shown to
// the players or not. Their order is how they lie on each other (the last on top).
import { LIMITS, clampNumber } from "./limits";
import type { AssetMeta, Background } from "./media";
import type { Point } from "./tokens";
import type { Wall } from "./walls";

/** A quarter turn clockwise, or more. */
export const TURNS = [0, 90, 180, 270] as const;
export type Turn = (typeof TURNS)[number];

/**
 * One map in a scene. x, y, w, h: the box it fills on the table, in table pixels, as it's turned (a picture turned 90° is
 * as wide as it was tall). w and h 0: as big as the file is (from scenes made before maps could be resized).
 */
export type Picture = {
  id: string; name: string; type: Background["type"]; asset: AssetMeta;
  x: number; y: number; w: number; h: number; turn: Turn; flipX: boolean; flipY: boolean;
  /** the players don't see it */
  hidden: boolean;
  /** an object (the Objects tab), not a map: under the tokens, or over them (a roof, treetops); none: a map */
  layer?: ObjectLayer;
  /** an object over the tokens is see-through around them (the default); false: it hides them */
  seeThrough?: boolean;
  /** behind the whole table, screen-sized (a sky, a tabletop): not part of the map; one per scene */
  backdrop?: boolean;
};
export const OBJECT_LAYERS = ["below", "above"] as const;
export type ObjectLayer = (typeof OBJECT_LAYERS)[number];
/** null `layer`: back to being a map */
export type PicturePatch = Partial<Pick<Picture, "name" | "x" | "y" | "w" | "h" | "turn" | "flipX" | "flipY" | "hidden" | "seeThrough" | "backdrop">> & { layer?: ObjectLayer | null };
export const isObject = (p: Pick<Picture, "layer">) => !!p.layer;
export const isBackdrop = (p: Pick<Picture, "backdrop">) => !!p.backdrop;
/** The picture with a patch on it (a null layer: back to a map). */
export function patched(p: Picture, patch: PicturePatch): Picture {
  const { layer, ...rest } = patch, now: Picture = { ...p, ...rest, ...(layer ? { layer } : {}) };
  if (layer === null || now.backdrop) delete now.layer;      // a backdrop is neither map nor object
  if (!now.backdrop) delete now.backdrop;
  return now;
}

const isTurn = (v: unknown): v is Turn => (TURNS as readonly unknown[]).includes(v);
const side = (v: unknown) => clampNumber(v, 0, LIMITS.pictureSide, 0);
const place = (v: unknown) => clampNumber(v, -LIMITS.pictureSide, LIMITS.pictureSide, 0);

/** Only what may change, within limits. */
export function cleanPicturePatch(raw: any): PicturePatch {
  const p: PicturePatch = {};
  if (!raw || typeof raw !== "object") return p;
  if (typeof raw.name === "string") p.name = raw.name.replace(/\s+/g, " ").trim().slice(0, LIMITS.mapName);
  for (const k of ["x", "y"] as const) if (raw[k] !== undefined) p[k] = Math.round(place(raw[k]));
  for (const k of ["w", "h"] as const) if (raw[k] !== undefined) p[k] = Math.round(side(raw[k]));
  if (isTurn(raw.turn)) p.turn = raw.turn;
  for (const k of ["flipX", "flipY", "hidden", "seeThrough", "backdrop"] as const) if (typeof raw[k] === "boolean") p[k] = raw[k];
  if (raw.layer === null || (OBJECT_LAYERS as readonly unknown[]).includes(raw.layer)) p.layer = raw.layer;
  return p;
}

/** The pictures someone gets: the players, not the hidden ones. */
export const seenPictures = (pictures: readonly Picture[], runs: boolean): Picture[] => (runs ? [...pictures] : pictures.filter(p => !p.hidden));

/** The first picture, as a scene's thumbnail. */
export const coverOf = (pictures: readonly Picture[]): Background | null => (pictures[0] ? { type: pictures[0].type, asset: pictures[0].asset } : null);

/** The table a scene's pictures cover: from 0, 0 to their furthest edges. `size`: a picture's own size, for those still 0. */
export function extentOf(pictures: readonly Picture[], size: (p: Picture) => { w: number; h: number } | null = () => null): Area {
  let x = 0, y = 0, right = 0, bottom = 0, any = false;
  for (const p of pictures) {
    if (p.backdrop) continue;                               // behind the table, not on it
    const own = p.w && p.h ? { w: p.w, h: p.h } : size(p);
    if (!own) continue;
    any = true;
    x = Math.min(x, p.x); y = Math.min(y, p.y);
    right = Math.max(right, p.x + own.w); bottom = Math.max(bottom, p.y + own.h);
  }
  if (!any) return { x: 0, y: 0, w: 0, h: 0 };
  x = Math.floor(x); y = Math.floor(y);
  return { x, y, w: Math.max(0, Math.ceil(right) - x), h: Math.max(0, Math.ceil(bottom) - y) };
}
/** What the maps of a scene cover, from its top-left corner: it always takes in 0, 0, where scenes from before began. */
export type Area = { x: number; y: number; w: number; h: number };

// ------------------------------------------------------------------ walls that go with their map
const sized = (p: Picture) => p.w > 0 && p.h > 0;
const sideways = (p: Picture) => p.turn === 90 || p.turn === 270;
/** Turned by a quarter turn or more, clockwise as the table is seen (y goes down), like CSS rotate(). */
function turned(x: number, y: number, turn: number): Point {
  switch (((turn % 360) + 360) % 360) {
    case 90: return { x: -y, y: x };
    case 180: return { x: -x, y: -y };
    case 270: return { x: y, y: -x };
    default: return { x, y };
  }
}
/**
 * A spot on the table, as where it is on the map's own file: -0.5 to 0.5 across and down, as if the file weren't turned
 * nor mirrored. The page lays the file in the middle of its box, `scale(flips) rotate(turn)` (engine/map.ts `place`).
 */
function onFile(p: Picture, q: Point): Point {
  const d = { x: (q.x - p.x - p.w / 2) * (p.flipX ? -1 : 1), y: (q.y - p.y - p.h / 2) * (p.flipY ? -1 : 1) };
  const r = turned(d.x, d.y, -p.turn), w = sideways(p) ? p.h : p.w, h = sideways(p) ? p.w : p.h;
  return { x: r.x / w, y: r.y / h };
}
/** Back: where that spot of the file is on the table, the map laid as it is now. */
function onTable(p: Picture, f: Point): Point {
  const w = sideways(p) ? p.h : p.w, h = sideways(p) ? p.w : p.h, r = turned(f.x * w, f.y * h, p.turn);
  const hair = (v: number) => Math.round(v * 100) / 100;
  return { x: hair(p.x + p.w / 2 + r.x * (p.flipX ? -1 : 1)), y: hair(p.y + p.h / 2 + r.y * (p.flipY ? -1 : 1)) };
}

/** The map on top at that spot (hidden ones too), among those with a size; null: none. */
export function pictureAt(pictures: readonly Picture[], q: Point): Picture | null {
  for (let i = pictures.length - 1; i >= 0; i--) {
    const p = pictures[i]!;
    if (sized(p) && !p.backdrop && q.x >= p.x && q.x <= p.x + p.w && q.y >= p.y && q.y <= p.y + p.h) return p;
  }
  return null;
}
/** The map a new wall is drawn on (objects don't take walls): under its middle; "" none; undefined while a map has no size yet (decided later). */
export function pictureUnder(pictures: readonly Picture[], w: Pick<Wall, "a" | "b">): string | undefined {
  const maps = pictures.filter(p => !isObject(p) && !p.backdrop);
  if (!maps.every(sized)) return undefined;
  return pictureAt(maps, { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 })?.id ?? "";
}

/**
 * The walls once map `before` is laid as `after` (moved, resized, turned, mirrored): those drawn on it go with it, so they
 * stay on the same spots of the file. Walls from before walls knew their map first get the one under them, as the maps
 * lie now (`pictures`, with `before` in its place). The same list (===) when nothing changed.
 */
export function followPicture(walls: readonly Wall[], pictures: readonly Picture[], before: Picture, after: Picture): Wall[] {
  let changed = false;
  const known = pictures.every(sized);
  const out = walls.map(w => {
    let on = w.picture;
    if (on === undefined && known) { on = pictureUnder(pictures, w) ?? ""; changed = true; }
    if (on !== before.id || !sized(before) || !sized(after)) return on === w.picture ? w : { ...w, picture: on };
    const a = onTable(after, onFile(before, w.a)), b = onTable(after, onFile(before, w.b));
    if (a.x !== w.a.x || a.y !== w.a.y || b.x !== w.b.x || b.y !== w.b.y || on !== w.picture) changed = true;
    return { ...w, a, b, picture: on };
  });
  return changed ? out : (walls as Wall[]);
}

/** Walls as players get them: without the maps they're drawn on (some may be hidden from them). */
export const seenWalls = (walls: readonly Wall[], runs: boolean): Wall[] =>
  (runs ? [...walls] : walls.map(({ picture: _, ...w }) => (w.door?.name ? { ...w, door: (({ name: __, ...d }) => d)(w.door) } : w)));       // a door's name is the master's

/** A point on the table, or null. */
export function cleanSpot(raw: any): Point | null {
  if (!raw || typeof raw !== "object") return null;
  const x = clampNumber(raw.x, -LIMITS.pictureSide, LIMITS.pictureSide, null), y = clampNumber(raw.y, -LIMITS.pictureSide, LIMITS.pictureSide, null);
  return x === null || y === null ? null : { x: Math.round(x), y: Math.round(y) };
}

// ---------------------------------------------------------------- a scene saved as a file, to bring back to any table
export const SCENE_FORMAT = "criticaltable-scene";
/** Everything on a map but the players' tokens and what's going on (fights, effects): the master's own .json. */
export type SceneFile = {
  format: typeof SCENE_FORMAT; version: 1; name: string;
  grid: import("./grid").Grid | null; light: import("./vision").Light; lights: import("./vision").MapLight[]; entrance: Point | null;
  pictures: Picture[]; walls: Wall[];
  /** without ids, owners or sheets */
  tokens: Partial<import("./tokens").Token>[];
  drawings: import("./drawings").NewDrawing[];
  fog: import("./fog").Fog | null; shades: import("./fog").PackedShades;
};
export const isSceneFile = (v: unknown): v is SceneFile => !!v && typeof v === "object" && (v as SceneFile).format === SCENE_FORMAT;
