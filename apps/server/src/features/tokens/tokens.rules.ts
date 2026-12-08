// tokens.rules.ts — what a token's fields may hold, whatever came in.
import { LIMITS, clampNumber, cleanCrop, type Point, type Token, type TokenPatch } from "@criticaltable/shared";
import { oneLine } from "../../core/clean";

const FAR = 100_000;
const MAX_RESOURCES = 12;
const MAX_POINTS = 64;

const num = (v: unknown, min: number, max: number) => clampNumber(v, min, max, null);
const isObject = (v: unknown): v is Record<string, any> => !!v && typeof v === "object";
const empty = (v: unknown) => v === null || v === undefined || v === "";

function cleanResources(raw: Record<string, any>): Token["res"] {
  const res: Token["res"] = {};
  for (const [id, o] of Object.entries(raw).slice(0, MAX_RESOURCES)) {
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
  if ("x" in p) { const x = num(p.x, -FAR, FAR); if (x !== null) out.x = x; }
  if ("y" in p) { const y = num(p.y, -FAR, FAR); if (y !== null) out.y = y; }
  if (isObject(p.res)) out.res = cleanResources(p.res);
  if (isObject(p.crop)) out.crop = cleanCrop(p.crop);
  return out;
}

/** The points of a ruler. */
export const cleanPoints = (raw: unknown): Point[] =>
  (Array.isArray(raw) ? raw.slice(0, MAX_POINTS) : [])
    .map(p => ({ x: num(p?.x, -FAR, FAR), y: num(p?.y, -FAR, FAR) }))
    .filter((p): p is Point => p.x !== null && p.y !== null);
