// tokens.rules.ts — what a token's fields may hold, whatever came in.
import { ACTION_RULES, LIMITS, clampNumber, cleanCrop, lendSize, sizeNamed, sizedBy, type ActionRules, type Point, type TableEffect, type Resource, type Token, type TokenPatch } from "@criticaltable/shared";
import { oneLine } from "../../core/clean";

const FAR = 100_000;
const MAX_POINTS = 64;

const num = (v: unknown, min: number, max: number) => clampNumber(v, min, max, null);
const isObject = (v: unknown): v is Record<string, any> => !!v && typeof v === "object";
const empty = (v: unknown) => v === null || v === undefined || v === "";

function cleanResources(raw: Record<string, any>): Token["res"] {
  const res: Token["res"] = {};
  for (const [id, o] of Object.entries(raw).slice(0, LIMITS.resources)) {
    if (!/^\d{1,9}$/.test(id) || !isObject(o)) continue;
    res[id] = { v: empty(o.v) ? null : num(o.v, -99999, 99999), m: empty(o.m) ? null : num(o.m, 0, 99999) };
  }
  return res;
}

/** Copies only the editable fields that are present and valid. Links to a file or a character are checked elsewhere. */
export function cleanPatch(p: unknown): TokenPatch {
  const out: TokenPatch = {};
  if (!isObject(p)) return out;
  if ("name" in p) out.name = oneLine(p.name, LIMITS.tokenName);
  if ("notes" in p) out.notes = oneLine(p.notes, LIMITS.tokenNotes);
  if ("size" in p) { const s = num(p.size, 1, LIMITS.tokenSize); if (s !== null) out.size = Math.round(s); }
  if ("sizeName" in p) out.sizeName = oneLine(p.sizeName ?? "", ACTION_RULES.word);     // what it lends is worked out here (`sized`)
  if ("x" in p) { const x = num(p.x, -FAR, FAR); if (x !== null) out.x = x; }
  if ("y" in p) { const y = num(p.y, -FAR, FAR); if (y !== null) out.y = y; }
  if (isObject(p.res)) out.res = cleanResources(p.res);
  if (isObject(p.crop)) out.crop = cleanCrop(p.crop);
  if (typeof p.ownBorder === "boolean") out.ownBorder = p.ownBorder;
  return out;
}

/** A new token with a size of the system's: its squares, and what it lends the resources it came with. */
export function sized(t: Token, actions: ActionRules, all: Resource[]) {
  if (t.sizeName === undefined) return;
  const size = sizeNamed(actions, t.sizeName);
  if (!size) { delete t.sizeName; return; }
  Object.assign(t, { size: size.cells, sizeName: size.name, ...lendSize(t.res, {}, size.name, actions, all, true) });
}
/**
 * What a change does to a token's size, put into `changes`: another size gives back what the one before lent and lends its own; a
 * plain number of squares takes the name off; a resource that was empty and isn't now is lent what its size gives it.
 * While effects (`book`) move its size, what's picked is the one it goes back to, and they move that one.
 */
export function resized(t: Token, changes: TokenPatch, actions: ActionRules, all: Resource[], book: TableEffect[]) {
  if (t.sizeOwn && (changes.sizeName !== undefined || changes.size !== undefined)) {
    const { size: cells, sizeName: name, ...rest } = changes, size = sizeNamed(actions, name);
    delete changes.size;
    delete changes.sizeName;
    const own = { size: size?.cells ?? cells ?? t.sizeOwn.size, sizeName: size?.name ?? "" };
    Object.assign(changes, { sizeOwn: own }, sizedBy(t, { ...rest, sizeOwn: own }, actions, book, all));
    return;
  }
  const was = t.sizeName ?? "", res = changes.res ?? t.res;
  if (changes.sizeName !== undefined || (was && changes.size !== undefined && changes.size !== t.size)) {
    const size = sizeNamed(actions, changes.sizeName);
    if (size) changes.size = size.cells;
    changes.sizeName = size?.name ?? "";
    Object.assign(changes, lendSize(res, t, changes.sizeName, actions, all, true));
  } else if (was && changes.res) {
    const now = lendSize(res, t, was, actions, all, false), ids = (m?: Record<string, number>) => Object.keys(m ?? {}).sort().join();
    if (ids(now.sizeGave) !== ids(t.sizeGave)) Object.assign(changes, now);
  }
}

/** The points of a ruler. */
export const cleanPoints = (raw: unknown): Point[] =>
  (Array.isArray(raw) ? raw.slice(0, MAX_POINTS) : [])
    .map(p => ({ x: num(p?.x, -FAR, FAR), y: num(p?.y, -FAR, FAR) }))
    .filter((p): p is Point => p.x !== null && p.y !== null);
