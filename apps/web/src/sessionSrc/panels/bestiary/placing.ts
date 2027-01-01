// placing.ts — monsters of the bestiaries onto the table: each one a token, with a character of its own whose sheet is that monster's
// (the bestiary's file plus its name: there's no file for each).
import { BESTIARY, DEFAULT_CROP, LIMITS, bestiaryKey, forKind, sizeNamed, type Bestiary, type BestiarySource, type Character, type Grid, type Monster, type Point, type System } from "@criticaltable/shared";
import { api } from "../../../shared/api";
import { isPictureLink, keep, linkedBestiary, ownBestiary } from "../../../shared/bestiaryFile";
import { libFile } from "../../../shared/libCache";
import { addToLibrary, titleOfLink } from "../../../shared/library";
import { getFileExtension } from "../../../shared/filetype";
import { between, cellOf, centerOf, step } from "../../engine/cells";
import { placeAt } from "../../engine/tokens/tokens";
import { addToken } from "../../store/actions";
import { table } from "../../store/tableStore";
import { readJsonSheet, valuesOn } from "../sheets/sheetValues";
import { aChicken } from "../tokens/NewToken";
import { myCharacters } from "../tokens/myCharacters";

/** A bestiary of the table, as it was read. */
export type Opened = { from: BestiarySource; file: Bestiary };
/** A monster among those of all the table's bestiaries; `key`: its own there. */
export type Found = Monster & { key: string; at: Opened };
export type Chosen = { monster: Found; n: number };

/** One of the table's bestiaries: behind a link, or a master's file. */
export function openBestiary(from: BestiarySource, fresh = false): Promise<Bestiary> {
  if ("link" in from) return linkedBestiary(from.link, fresh);
  const { sessionId } = table.getState();
  return keep(`${sessionId} ${from.asset}`, () => api.get<Bestiary>(`/api/session-bestiary/${encodeURIComponent(sessionId)}?asset=${from.asset}${fresh ? "&fresh=1" : ""}`)
    .catch(err => ownBestiary(from.asset, from.title).catch(() => { throw err; })), fresh);      // kept only in its owner's browser: here, if it's theirs
}

/** The monsters of them all, each with a key of its own (a name is there once in a file, maybe in several files). */
export const monstersOf = (opened: Opened[]): Found[] =>
  opened.flatMap(at => at.file.monsters.map(m => ({ ...m, key: `${bestiaryKey(at.from)} ${m.name}`, at })));
/** The names more than one of them has. */
export function repeated(monsters: Pick<Monster, "name">[]): Set<string> {
  const once = new Set<string>(), again = new Set<string>();
  for (const { name } of monsters) { const n = name.toLowerCase(); if (once.has(n)) again.add(n); once.add(n); }
  return again;
}

/** "Goblin 3" → "goblin": what a token placed from the bestiary is, by its name. */
export const baseName = (name: string) => name.trim().replace(/\s+\d+$/, "").toLowerCase();

/** The monsters on the map, by key: by the sheet a token brought (when it's yours to know), else by its name; one several files have is there in each. */
export function monstersHere(monsters: (Pick<Monster, "id" | "name"> & { key: string })[], tokens: { name: string; character?: number | null }[], characters: Character[]): Set<string> {
  const by = (of: (m: Pick<Monster, "id" | "name">) => string | undefined) => {
    const all = new Map<string, string[]>();
    for (const m of monsters) { const k = of(m); if (k) all.set(k, [...(all.get(k) ?? []), m.key]); }
    return all;
  };
  const names = by(m => m.name.toLowerCase()), ids = by(m => m.id);
  const files = new Map(characters.map(c => [c.id, c.files.find(f => f.part)]));
  return new Set(tokens.flatMap(t => {
    const from = t.character ? files.get(t.character) : undefined;
    return (from?.partId ? ids.get(from.partId) : undefined) ?? names.get((from?.part ?? t.name).trim().toLowerCase()) ?? names.get(baseName(t.name)) ?? [];
  }));
}

/** Names for `n` more of `name`: numbered after those there; the only one there is keeps its name. */
export function namesFor(name: string, n: number, there: string[]): string[] {
  const same = there.filter(x => x.trim().toLowerCase() === name.toLowerCase() || baseName(x) === name.toLowerCase());
  if (n === 1 && !same.length) return [name.slice(0, LIMITS.tokenName)];
  const last = Math.max(0, ...same.map(x => Number(/\s(\d+)$/.exec(x.trim())?.[1] ?? 1)));
  return Array.from({ length: n }, (_, i) => `${name.slice(0, LIMITS.tokenName - String(last + n).length - 1)} ${last + i + 1}`);
}

const AROUND = 20;     // squares each way it looks for room in
type Taken = { x: number; y: number; size: number };

/** Where each goes, for these sizes in squares: the free squares nearest `from` (a token's corner), or right there when there's no room. */
export function freeSpots(grid: Grid, sizes: number[], from: Point, tokens: Taken[]): Point[] {
  const taken = [...tokens], offsets = Array.from({ length: 2 * AROUND + 1 }, (_, i) => i - AROUND);
  const covers = (a: Taken, b: Taken) => {
    const mid = centerOf(grid, a, a), other = centerOf(grid, b, b), room = (a.size + b.size) / 2;
    if (grid.type === "hex") return Math.hypot(other.x - mid.x, other.y - mid.y) < room * cellOf(grid).w * 0.85;     // rows of hexagons are closer than a hexagon's width
    const d = between(grid, mid, other);
    return Math.max(Math.abs(d.x), Math.abs(d.y)) < room - 0.01;
  };
  return sizes.map(size => {
    const off = (Math.max(1, size) - 1) / 2;
    const near = offsets.flatMap(dx => offsets.map(dy => ({ dx, dy, far: (dx + off) ** 2 + (dy + off) ** 2 }))).sort((a, b) => a.far - b.far);
    for (const { dx, dy } of near) {
      const spot = { ...step(grid, { size }, from, dx, dy), size };
      if (taken.some(t => covers(spot, t))) continue;
      taken.push(spot);
      return { x: spot.x, y: spot.y };
    }
    return from;
  });
}

/** The size of its token: the system's own by that name, or its squares. */
export function sizeOf(m: Monster, actions: System["actions"]): { size: number; sizeName?: string } {
  const own = typeof m.size === "string" ? sizeNamed(actions, m.size) : undefined;
  return own ? { size: own.cells, sizeName: own.name } : { size: typeof m.size === "number" ? m.size : 1 };
}

const pictures = new Map<string, Promise<{ file: File; lib: number } | null>>();
/** Its picture, as an item of your library behind the same link; null when it can't be had. */
function pictureOf(m: Monster): Promise<{ file: File; lib: number } | null> {
  const link = m.token;
  if (!link) return Promise.resolve(null);
  let p = pictures.get(link);
  if (!p) {
    p = (async () => {
      const kind = await isPictureLink(link);
      if (!kind) return null;
      const lib = await addToLibrary({ provider: "link", link, file_type: kind, title: m.name, file_extension: getFileExtension(link) });
      return { file: await libFile(lib, m.name), lib };
    })().catch(err => { console.warn(`The picture of ${m.name}:`, err); return null; });
    pictures.set(link, p);
    void p.then(got => { if (!got) pictures.delete(link); });
  }
  return p;
}

/** The library item its sheets come from. */
async function assetOf({ from, file }: Opened): Promise<number> {
  if (!("link" in from)) return from.asset;
  return addToLibrary({ provider: "link", link: from.link, file_type: "json", title: file.name || titleOfLink(from.link), file_extension: getFileExtension(from.link) ?? "json", json_kind: "bestiary" });
}

/** Puts them on the table, the big ones first; `placed` hears of each. Returns those whose picture couldn't be had. */
export async function placeMonsters(picks: Chosen[], hidden: boolean, placed: (m: Found) => void): Promise<string[]> {
  const { system, grid, sessionId, tokens } = table.getState(), there = Object.values(tokens).map(t => t.name);
  const assets = new Map<Opened, number>(), missing: string[] = [];
  for (const { monster: { at } } of picks) if (!assets.has(at)) assets.set(at, await assetOf(at));
  const all = picks.map(p => ({ ...p, size: sizeOf(p.monster, system.actions) })).sort((a, b) => b.size.size - a.size.size)
    .flatMap(p => namesFor(p.monster.name, p.n, there).map(name => ({ name, monster: p.monster, size: p.size })));
  const spots = freeSpots(grid, all.map(x => x.size.size), placeAt(1), Object.values(tokens));
  const said = new Map<Monster, ReturnType<typeof valuesOn>>();
  try {
    for (const [i, { name, monster, size }] of all.entries()) {
      const picture = await pictureOf(monster), file = picture?.file ?? await aChicken();
      if (monster.token && !picture && !missing.includes(monster.name)) missing.push(monster.name);
      if (!said.has(monster)) {
        const resources = forKind(table.getState().resources, "monster");
        said.set(monster, valuesOn([{ fields: [], words: [], json: await readJsonSheet(JSON.stringify(monster.sheet), "monster") }], resources));
      }
      const { character } = await api.post<{ character: Character }>("/api/characters", { name, portrait: picture?.lib ?? null, forToken: true });
      try {
        await api.post(`/api/characters/${character.id}/files`, { asset: assets.get(monster.at), session: sessionId, part: monster.name.slice(0, BESTIARY.name), partId: monster.id });
        const spot = spots[i]!;
        await addToken(file, picture?.lib, { name, ...size, ...(monster.effects ? { effects: monster.effects } : {}), notes: "", res: said.get(monster)!, character: character.id, crop: DEFAULT_CROP, ownBorder: true,
          x: spot.x, y: spot.y, kind: "monster", ...(hidden ? { hidden } : {}) });
      } catch (err) {
        await api.delete(`/api/characters/${character.id}`).catch(() => undefined);     // it has no token to go with
        throw err;
      }
      placed(monster);
    }
  } finally { void myCharacters(true); }
  return missing;
}
