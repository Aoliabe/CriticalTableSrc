// bestiary.ts — many monsters in one file of their own (docs/bestiary-file.md): each with its whole sheet, a picture, a size and
// the keywords it's found by. A system file names one by link; the file itself never goes into a table's state. No game is named here.
import { cleanFileLink } from "./links";
import { LIMITS } from "./limits";
import { EFFECT_PARAMS } from "./system";

export const BESTIARY_FORMAT = "criticaltable-bestiary";
/** `bytes`: of the file, about four times the biggest there is. */
export const BESTIARY = { bytes: 8 * 1024 * 1024, monsters: 2000, name: LIMITS.characterName, keywords: 20, keyword: 40, size: 30, id: 40, effects: 10, credits: 4000 } as const;

/** An effect it always has (a weakness, a resistance), put on its token as it enters a scene. */
export type MonsterEffect = {
  /** one of its system's effects */
  name: string;
  /** what that effect's parameters are told: numbers, or words for those of words */
  params?: Record<string, number | string>;
  /** players see it too; without this only who runs the table does */
  shown?: true;
};

export type Monster = {
  /** its permanent name in the file (small letters, numbers and dashes): a token finds its monster by it, whatever it's called later */
  id?: string;
  /** each name once in a file: a monster with no id is found by it */
  name: string;
  /** its picture, on the web */
  token?: string;
  /** one of the system's sizes by name, or how many squares it takes across */
  size?: string | number;
  /** what else it's found by: its type, its challenge, a group of the maker's own */
  keywords: string[];
  /** what its token has on from the start */
  effects?: MonsterEffect[];
  /** the JSON sheet itself, checked as one where it's used ("criticaltable-sheet") */
  sheet: Record<string, unknown>;
};
export type Bestiary = { format: typeof BESTIARY_FORMAT; version: 1; name: string; /** the system its sheets are for */ system: string; /** whose work it is, and under which licence */ credits?: string; monsters: Monster[] };

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max).trim() : "");

/** Within limits, each once, however it's cased. */
export function cleanKeywords(raw: unknown): string[] {
  const out = new Map<string, string>();
  for (const k of Array.isArray(raw) ? raw : []) {
    const word = line(typeof k === "number" ? String(k) : k, BESTIARY.keyword), key = word.toLowerCase();
    if (word && !out.has(key) && out.size < BESTIARY.keywords) out.set(key, word);
  }
  return [...out.values()];
}

/** A size's name, or squares across; undefined when it's neither. */
function cleanSize(raw: unknown): string | number | undefined {
  if (typeof raw === "number") return Number.isFinite(raw) ? Math.min(LIMITS.tokenSize, Math.max(1, Math.round(raw))) : undefined;
  return line(raw, BESTIARY.size) || undefined;
}

/** The effects a monster comes with, within limits, each once: a token has one of a name. */
export function cleanMonsterEffects(raw: unknown): MonsterEffect[] {
  const out: MonsterEffect[] = [];
  for (const e of Array.isArray(raw) ? raw : []) {
    const name = line(e?.name, LIMITS.effectName);
    if (!name || out.length >= BESTIARY.effects || out.some(x => x.name.toLowerCase() === name.toLowerCase())) continue;
    const params: Record<string, number | string> = {};
    for (const [k, v] of Object.entries(isObject(e.params) ? e.params : {})) {
      const key = line(k, EFFECT_PARAMS.name).replace(/^%/, "").replace(/[{}%]/g, "");
      if (!key || Object.keys(params).length >= EFFECT_PARAMS.count) continue;
      if (typeof v === "number" && Number.isFinite(v)) params[key] = Math.round(Math.min(EFFECT_PARAMS.value, Math.max(-EFFECT_PARAMS.value, v)));
      else if (typeof v === "string") params[key] = line(v, EFFECT_PARAMS.text);
    }
    out.push({ name, ...(Object.keys(params).length ? { params } : {}), ...(e.shown === true ? { shown: true as const } : {}) });
  }
  return out;
}

/** A monster's id as it's kept; undefined when it isn't one. */
export const cleanMonsterId = (raw: unknown): string | undefined =>
  typeof raw === "string" && raw.length <= BESTIARY.id && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(raw) ? raw : undefined;
/** An id made from a name, that none of `taken` is. */
export function newMonsterId(name: string, taken: ReadonlySet<string>): string {
  const base = plain(name).replace(/[^a-z0-9]+/g, "-").slice(0, BESTIARY.id - 5).replace(/^-+|-+$/g, "") || "monster";
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}
/** The monster with that id; or, none having it, the one of that name. */
export const monsterIn = <M extends Pick<Monster, "id" | "name">>(monsters: M[], name: string, id?: string | null): M | undefined =>
  (id ? monsters.find(m => m.id === id) : undefined) ?? monsters.find(m => m.name.toLowerCase() === name.toLowerCase());

/** Those with no id get one. */
export function withIds(monsters: readonly Monster[]): Monster[] {
  const taken = new Set(monsters.flatMap(m => m.id ?? []));
  return monsters.map(m => {
    if (m.id) return m;
    const id = newMonsterId(m.name, taken);
    taken.add(id);
    return { id, ...m };
  });
}

/** The monsters with a sheet, within limits. An id that's taken is dropped. One whose name is taken gets a number after it ("Goblin 2"). */
export function cleanMonsters(raw: unknown): Monster[] {
  const out: Monster[] = [], taken = new Set<string>(), ids = new Set<string>();
  for (const m of Array.isArray(raw) ? raw : []) {
    if (out.length >= BESTIARY.monsters) break;
    const sheet = m?.sheet;
    if (!isObject(sheet) || sheet.format !== "criticaltable-sheet" || !Array.isArray(sheet.sections)) continue;
    const said = line(m.name, BESTIARY.name) || line(sheet.name, BESTIARY.name);
    if (!said) continue;
    let name = said;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${said.slice(0, BESTIARY.name - 1 - String(n).length)} ${n}`;
    taken.add(name.toLowerCase());
    const token = cleanFileLink(m.token), size = cleanSize(m.size), ownId = cleanMonsterId(m.id), id = ownId && !ids.has(ownId) ? ownId : undefined;
    if (id) ids.add(id);
    const effects = cleanMonsterEffects(m.effects);
    out.push({ ...(id ? { id } : {}), name, ...(token ? { token } : {}), ...(size !== undefined ? { size } : {}), keywords: cleanKeywords(m.keywords), ...(effects.length ? { effects } : {}), sheet });
  }
  return out;
}

/** The bestiary in `text` (JSON, whether the file ends in .json or .txt); null when it isn't one. `fileName` names it when it has no name of its own. */
export function readBestiary(text: string, fileName = ""): Bestiary | null {
  if (text.length > BESTIARY.bytes) return null;
  let raw: unknown;
  try { raw = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { return null; }
  if (!isObject(raw) || raw.format !== BESTIARY_FORMAT || !Array.isArray(raw.monsters)) return null;
  const credits = typeof raw.credits === "string" ? raw.credits.trim().slice(0, BESTIARY.credits) : "";
  return {
    format: BESTIARY_FORMAT, version: 1, name: line(raw.name, LIMITS.systemName) || line(fileName.replace(/\.(json|txt)$/i, ""), LIMITS.systemName),
    system: line(raw.system, LIMITS.systemName), ...(credits ? { credits } : {}), monsters: cleanMonsters(raw.monsters),
  };
}

// ---------------------------------------------------------------- finding them
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const wordsOf = (s: string) => plain(s).split(/[\s,;()]+/).filter(Boolean);

/** Those that have every word of `query` in their name or keywords: the start of a word is enough, a number has to be that one ("CR 1" isn't "CR 10"). */
export function findMonsters<M extends Pick<Monster, "name" | "keywords">>(monsters: M[], query: string): M[] {
  const asked = wordsOf(query);
  if (!asked.length) return monsters;
  return monsters.filter(m => {
    const has = [m.name, ...m.keywords].flatMap(wordsOf);
    return asked.every(a => has.some(w => (/^\d/.test(a) ? w === a : w.startsWith(a))));
  });
}

/**
 * The most likely ones first: those chosen now, those already in the scene, those that share keywords with either (one few monsters
 * have says more than one many have), then the rest by name. `chosen` and `here` hold keys (names, where they have none).
 */
export function orderMonsters<M extends Pick<Monster, "name" | "keywords"> & { key?: string }>(monsters: M[], chosen: ReadonlySet<string>, here: ReadonlySet<string>): M[] {
  const id = (m: M) => m.key ?? m.name, keys = (m: M) => m.keywords.map(plain), count = new Map<string, number>(), near = new Set<string>();
  for (const m of monsters) {
    for (const k of keys(m)) count.set(k, (count.get(k) ?? 0) + 1);
    if (chosen.has(id(m)) || here.has(id(m))) for (const k of keys(m)) near.add(k);
  }
  const worth = (m: M) => keys(m).reduce((sum, k) => sum + (near.has(k) ? Math.log(monsters.length / count.get(k)!) : 0), 0);
  return monsters
    .map(m => ({ m, first: chosen.has(id(m)) ? 2 : here.has(id(m)) ? 1 : 0, worth: near.size ? worth(m) : 0 }))
    .sort((a, b) => b.first - a.first || (a.first ? 0 : b.worth - a.worth) || a.m.name.localeCompare(b.m.name))
    .map(x => x.m);
}
