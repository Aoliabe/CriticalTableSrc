// effectsBook.ts — a master's effects, kept as one JSON file in their own cloud: every rollable name their tables' sheets showed,
// and each effect made of them (a name, and what it adds to or takes from some of those rolls).

import { LIMITS as TABLE, cleanEffectOptions, cleanEffectValue, type EffectOptions, type EffectValue } from "@criticaltable/shared";

export const FORMAT = "criticaltable-effects";
export const LIMITS = { rollables: 2000, effects: 500, mods: 200, name: 80, value: 999 };

export type Mod = { rollable: string; value: EffectValue };
/** An effect: its name, its options (duration, save roll, the effect left on a save), and what it changes. */
export type Effect = { id: string; name: string; mods: Mod[] } & EffectOptions;
export type Book = { format: typeof FORMAT; version: 1; rollables: string[]; effects: Effect[] };

export const emptyBook = (): Book => ({ format: FORMAT, version: 1, rollables: [], effects: [] });

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const sorted = (names: Iterable<string>) => [...new Set(names)].sort((a, b) => a.localeCompare(b));

/** What's usable in a file someone picked; null when it isn't an effects file at all. */
export function cleanBook(raw: unknown): Book | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.format !== FORMAT) return null;
  const rollables = sorted((Array.isArray(r.rollables) ? r.rollables : []).map(n => text(n, LIMITS.name)).filter(Boolean)).slice(0, LIMITS.rollables);
  const ids = new Set<string>();
  const effects: Effect[] = [];
  for (const e of Array.isArray(r.effects) ? r.effects : []) {
    if (effects.length >= LIMITS.effects || !e || typeof e !== "object") continue;
    const name = text((e as Effect).name, TABLE.effectName);   // the name it gets on a token
    let id = text((e as Effect).id, 40) || newId();
    if (!name) continue;
    while (ids.has(id)) id = newId();
    ids.add(id);
    const mods = new Map<string, EffectValue>();
    for (const m of Array.isArray((e as Effect).mods) ? (e as Effect).mods : []) {
      const rollable = text(m?.rollable, LIMITS.name), value = cleanEffectValue(m?.value, LIMITS.value);
      if (rollable && value !== null && mods.size < LIMITS.mods) mods.set(rollable, value);
    }
    effects.push({ id, name, ...cleanEffectOptions(e), mods: [...mods].map(([rollable, value]) => ({ rollable, value })) });
  }
  return { format: FORMAT, version: 1, rollables, effects };
}

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** The book with these names among its rollables; the same book when it already had them all. */
export function addRollables(book: Book, names: string[]): Book {
  const known = new Set(book.rollables), fresh = names.map(n => text(n, LIMITS.name)).filter(n => n && !known.has(n));
  if (!fresh.length) return book;
  return { ...book, rollables: sorted([...book.rollables, ...fresh]).slice(0, LIMITS.rollables) };
}

/** `other` brought into `book`: its rollables, and its effects (an effect with the same name and the same changes isn't doubled). */
export function mergeBooks(book: Book, other: Book): Book {
  const same = (a: Effect, b: Effect) => a.name === b.name && sameEffect(a, b);
  const ids = new Set(book.effects.map(e => e.id));
  const effects = [...book.effects];
  for (const e of other.effects) {
    if (effects.length >= LIMITS.effects || effects.some(x => same(x, e))) continue;
    const id = ids.has(e.id) ? newId() : e.id;
    ids.add(id);
    effects.push({ ...e, id });
  }
  const rollables = [...other.rollables, ...other.effects.flatMap(e => e.mods.map(m => m.rollable))];
  return { ...addRollables(book, rollables), effects };
}

/** The book with this effect saved (a new one, or in place of the one with its id). */
export function saveEffect(book: Book, effect: Effect): Book {
  const clean = cleanBook({ ...emptyBook(), effects: [effect] })!.effects[0];
  if (!clean) return book;
  const at = book.effects.findIndex(e => e.id === clean.id);
  const effects = at < 0 ? [...book.effects, clean].slice(0, LIMITS.effects) : book.effects.map((e, i) => (i === at ? clean : e));
  return { ...addRollables(book, clean.mods.map(m => m.rollable)), effects };
}

/** The book with a system file's effects: one of the same name takes their mods (and keeps its id), the others are added. */
export function putEffects(book: Book, put: ({ name: string; mods: Mod[] } & EffectOptions)[]): Book {
  const incoming = new Map(put.map(e => [e.name.toLowerCase(), e]));
  const names = new Set(book.effects.map(e => e.name.toLowerCase()));
  const effects = [
    ...book.effects.map(e => { const p = incoming.get(e.name.toLowerCase()); return p ? { id: e.id, name: e.name, ...cleanEffectOptions(p), mods: p.mods } : e; }),
    ...put.filter(e => !names.has(e.name.toLowerCase())).map(e => ({ id: newId(), name: e.name, ...cleanEffectOptions(e), mods: e.mods })),
  ].slice(0, LIMITS.effects);
  return { ...addRollables(book, put.flatMap(e => e.mods.map(m => m.rollable))), effects };
}

/** Whether two effects do the same (their options and changes; not their names or ids). */
export const sameEffect = (a: Omit<Effect, "id" | "name">, b: Omit<Effect, "id" | "name">) =>
  JSON.stringify(a.mods) === JSON.stringify(b.mods) && JSON.stringify(cleanEffectOptions(a)) === JSON.stringify(cleanEffectOptions(b));

export const removeEffect = (book: Book, id: string): Book => ({ ...book, effects: book.effects.filter(e => e.id !== id) });

/** The names a sheet's rollables go by: a damage roll is told apart from its attack. */
export const rollableNames = (rollables: { label: string; kind: string }[], damage: (name: string) => string) =>
  [...new Set(rollables.map(r => (r.kind === "damage" ? damage(r.label) : r.label).trim()).filter(Boolean))];
