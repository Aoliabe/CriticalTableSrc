// integrations.ts — what this browser knows of the programs beside the table (Beyond20): on or off, whether it's here, the characters it
// told us about, and which token stands for each. Only on this screen; the choices and the characters stay in the browser.
import { createStore } from "zustand/vanilla";
import { mayEdit, table } from "./tableStore";
import type { Token } from "@criticaltable/shared";

/** A character as its sheet elsewhere tells it. Only what's known is there. */
export type OutsideCharacter = {
  /** the same on every message about it */
  key: string; name: string;
  /** a monster's page, or someone in a character's extras */
  monster?: true;
  hp?: number; maxHp?: number; tempHp?: number;
  /** conditions by their English names, "Exhaustion 2" among them */
  conditions?: string[];
  /** numbers by name, in lower case: "ac", "level", "strength" and "str" (the score), "speed" */
  numbers?: Record<string, number>;
  /** what's told of it in words: its class and level, its abilities */
  about?: string;
  /** when it was last heard */
  at?: number;
};
type State = {
  on: boolean;
  /** Beyond20 said hello on this page */
  here: boolean;
  characters: Record<string, OutsideCharacter>;
  /** the token chosen for a character, "" for none; not there: the one with its name */
  links: Record<string, string>;
};
/** What each character said last, so that hearing it again changes nothing. */
type Heard = Record<string, { hp?: string; conditions?: string[] }>;

const ON = "ct-beyond20", OF = (session: string) => `ct-beyond20:${session}`;
const read = (key: string): any => { try { return JSON.parse(localStorage.getItem(key) ?? "null"); } catch { return null; } };
const keep = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* this time only */ } };

export const integrations = createStore<State>(() => ({ on: read(ON) !== false, here: false, characters: {}, links: {} }));

let heard: Heard = {}, of = "";
/** Characters remembered on a reload: the last ones heard. Monsters aren't: they'd pile up, and rolling tells of them again. */
const KEPT = 20;
const keptOf = (all: Record<string, OutsideCharacter>) => Object.values(all).filter(c => !c.monster).sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).slice(0, KEPT);
const savedCharacters = (list: unknown) => Object.fromEntries((Array.isArray(list) ? list as OutsideCharacter[] : [])
  .filter(c => typeof c?.key === "string" && typeof c.name === "string").map(c => [c.key, c]));

/** The table's own part, read once its id is known (never while something is being drawn: it changes the store). */
export function atTable() {
  const id = table.getState().sessionId ?? "";
  if (id === of) return;
  of = id;
  const saved = read(OF(id));
  heard = saved?.heard && typeof saved.heard === "object" ? saved.heard : {};
  integrations.setState(s => ({ links: saved?.links && typeof saved.links === "object" ? saved.links : {}, characters: { ...savedCharacters(saved?.characters), ...s.characters } }));
}
const save = () => { const { links, characters } = integrations.getState(); if (of) keep(OF(of), { links, heard, characters: keptOf(characters) }); };

export const heardOf = (key: string) => { atTable(); return heard[key] ?? {}; };
export function hear(key: string, what: Heard[string]) { atTable(); heard = { ...heard, [key]: { ...heard[key], ...what } }; save(); }

export function turnIntegration(on: boolean) { integrations.setState({ on }); keep(ON, on); }
export function linkToken(key: string, token: string | null) {
  atTable();
  const links = { ...integrations.getState().links };
  if (token === null) delete links[key]; else links[key] = token;
  integrations.setState({ links });
  const { [key]: _, ...rest } = heard;                       // the new token has heard nothing yet
  heard = rest;
  save();
}
/** What's new of a character is added to what was known. */
export function meet(c: OutsideCharacter) {
  atTable();
  integrations.setState(({ characters }) => ({ characters: { ...characters, [c.key]: { ...characters[c.key], ...c, at: Date.now(), numbers: { ...characters[c.key]?.numbers, ...c.numbers } } } }));
  save();
}

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
/** The only token with its name; else the only one with part of it ("Aenan" for "Aenan Silverleaf"). None when there are several. */
export function namedToken<T extends Pick<Token, "id" | "name">>(name: string, tokens: T[]): T | undefined {
  const n = plain(name), named = tokens.filter(t => plain(t.name ?? ""));
  const same = named.filter(t => plain(t.name!) === n);
  if (same.length) return same.length === 1 ? same[0] : undefined;
  const part = named.filter(t => { const x = plain(t.name!); return n.startsWith(`${x} `) || x.startsWith(`${n} `); });
  return part.length === 1 ? part[0] : undefined;
}
/** The tokens on this map this person may change. */
export const myTokens = () => Object.values(table.getState().tokens).filter(t => mayEdit(t) && !t.blur);
/** The token on this map that stands for a character, if this person may change it. */
export function tokenOf(c: Pick<OutsideCharacter, "key" | "name">, links = integrations.getState().links): Token | undefined {
  const link = links[c.key], mine = myTokens();
  if (link === "") return undefined;
  return (link && mine.find(t => t.id === link)) || namedToken(c.name, mine);
}
