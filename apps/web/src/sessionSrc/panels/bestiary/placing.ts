// placing.ts — monsters of a bestiary onto the table: each one a token, with a character of its own whose sheet is that monster's
// (the bestiary's file plus its name: there's no file for each).
import { BESTIARY, DEFAULT_CROP, LIMITS, forKind, sizeNamed, type Bestiary, type Character, type Grid, type Monster, type Point, type System } from "@criticaltable/shared";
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

export type Chosen = { monster: Monster; n: number };
type Where = Pick<System, "bestiary" | "bestiaryFile">;

/** The table's bestiary: a master's file, or the one its system links to. Null: it has none. */
export function openBestiary({ bestiary, bestiaryFile: file }: Where, fresh = false): Promise<Bestiary> | null {
  const { sessionId } = table.getState();
  if (file) return keep(`${sessionId} ${file.asset}`, () => api.get<Bestiary>(`/api/session-bestiary/${encodeURIComponent(sessionId)}${fresh ? "?fresh=1" : ""}`)
    .catch(err => ownBestiary(file.asset, file.title).catch(() => { throw err; })), fresh);      // kept only in its owner's browser: here, if it's theirs
  return bestiary ? linkedBestiary(bestiary, fresh) : null;
}

/** "Goblin 3" → "goblin": what a token placed from the bestiary is, by its name. */
export const baseName = (name: string) => name.trim().replace(/\s+\d+$/, "").toLowerCase();

/** The monsters on the map: by the sheet a token brought (when it's yours to know), else by its name. */
export function monstersHere(monsters: Monster[], tokens: { name: string; character?: number | null }[], characters: Character[]): Set<string> {
  const names = new Map(monsters.map(m => [m.name.toLowerCase(), m.name])), part = new Map(characters.map(c => [c.id, c.files.find(f => f.part)?.part]));
  return new Set(tokens.flatMap(t => {
    const from = t.character ? part.get(t.character) : undefined;
    const name = names.get((from ?? t.name).trim().toLowerCase()) ?? names.get(baseName(t.name));
    return name ? [name] : [];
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
async function assetOf({ bestiary, bestiaryFile }: Where, name: string): Promise<number> {
  if (bestiaryFile) return bestiaryFile.asset;
  return addToLibrary({ provider: "link", link: bestiary!, file_type: "json", title: name || titleOfLink(bestiary!), file_extension: getFileExtension(bestiary!) ?? "json", json_kind: "bestiary" });
}

/** Puts them on the table, the big ones first; `placed` hears of each. Returns those whose picture couldn't be had. */
export async function placeMonsters(picks: Chosen[], bestiary: Bestiary, hidden: boolean, placed: (m: Monster) => void): Promise<string[]> {
  const { system, grid, sessionId, tokens } = table.getState(), there = Object.values(tokens).map(t => t.name);
  const asset = await assetOf(system, bestiary.name), missing: string[] = [];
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
        await api.post(`/api/characters/${character.id}/files`, { asset, session: sessionId, part: monster.name.slice(0, BESTIARY.name) });
        const spot = spots[i]!;
        await addToken(file, picture?.lib, { name, ...size, notes: "", res: said.get(monster)!, character: character.id, crop: DEFAULT_CROP, ownBorder: true,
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
