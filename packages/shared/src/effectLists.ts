// effectLists.ts — an effect may name one of the system's lists (System -> Actions) where it names a roll, a resource or a part
// of the turn: "Perícias" is each of that list's options (Acrobacia, Atletismo…). The system keeps the list's name, so editing the
// list changes every effect that names it; the table reads effects through `listedEffects`, with the names put out in full.
// A name written on its own wins over the same name from a list ("+2 Perícias, +4 Furtividade": Furtividade gets +4).
import type { ActionList } from "./actionRules";
import { modKey } from "./effectTexts";
import type { TableEffect } from "./system";

/** The options of the list called `name` (any case), or null when no list has that name. */
export function listNames(lists: readonly ActionList[], name: string): string[] | null {
  const k = name.trim().toLowerCase(), l = k && !k.startsWith("@") ? lists.find(x => x.name.toLowerCase() === k) : undefined;
  return l ? l.options.map(o => o.name) : null;
}

/** Each thing of `items` whose `key` names a list, put out as one per option; what's named on its own first, each name once. */
function spread<T>(items: readonly T[] | undefined, key: (x: T) => string, put: (x: T, name: string) => T, lists: readonly ActionList[], same: (x: T) => string = key): T[] | undefined {
  if (!items?.length || !items.some(x => listNames(lists, key(x)))) return items as T[] | undefined;
  const out: T[] = [], seen = new Set<string>();
  const add = (x: T) => { const k = same(x).toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(x); } };
  for (const x of items) if (!listNames(lists, key(x))) add(x);
  for (const x of items) for (const n of listNames(lists, key(x)) ?? []) add(put(x, n));
  return out;
}

/** An effect with the lists it names put out in full: its rolls, resources and turn parts. Itself when it names none. */
export function listedEffect(e: TableEffect, lists: readonly ActionList[]): TableEffect {
  if (!lists.length) return e;
  const mods = spread(e.mods, m => m.rollable, (m, rollable) => ({ ...m, rollable }), lists, modKey)!;
  const res = spread(e.res, m => m.resource, (m, resource) => ({ ...m, resource }), lists);
  const turn = spread(e.turn, m => m.part, (m, part) => ({ ...m, part }), lists);
  return mods === e.mods && res === e.res && turn === e.turn ? e : { ...e, mods, ...(res ? { res } : {}), ...(turn ? { turn } : {}) };
}

const made = new WeakMap<readonly TableEffect[], { lists: readonly ActionList[]; out: TableEffect[] }>();
/** The system's effects as the table plays them: lists named put out in full (`listedEffect`). Kept for as long as both are the same. */
export function listedEffects(effects: readonly TableEffect[] | undefined, lists: readonly ActionList[] | undefined): TableEffect[] {
  if (!effects?.length) return [];
  if (!lists?.length) return effects as TableEffect[];
  const was = made.get(effects);
  if (was?.lists === lists) return was.out;
  const out = effects.map(e => listedEffect(e, lists));
  made.set(effects, { lists, out });
  return out;
}
/** A system's effects as the table plays them. */
export const playEffects = (s: { effects?: readonly TableEffect[]; actions?: { lists?: readonly ActionList[] } }) => listedEffects(s.effects, s.actions?.lists);
