// matching.ts — a sheet's entries (spells, powers…) matched to the system's saved actions (System -> Actions) by whoever has the
// sheet: names written by hand, or converted, can't be matched for certain, so the best guesses are offered and the person picks.
// A match is only the entry's `|from` (jsonEdits.ts), so it's undone by taking that out.
import type { LibraryAction, SheetValue } from "@criticaltable/shared";
import { changesText, type PassiveChange } from "./changes";
import { nameKey } from "./formula";
import { libraryNamed, libraryOfKind, type EditedEntry, type EditedSheet } from "./jsonEdits";

type Change = Record<string, SheetValue | null>;
/** An entry not matched yet: its kind, and the guess to start with (none when no name is close enough). */
export type Unmatched = { entry: EditedEntry; kind: string; guess?: string };

const plain = (s: string) => nameKey(s, true).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const pairs = (s: string) => {
  const out = new Map<string, number>(), x = ` ${s} `;
  for (let i = 0; i < x.length - 1; i++) { const p = x.slice(i, i + 2); out.set(p, (out.get(p) ?? 0) + 1); }
  return out;
};
/** How alike two names are, 0 to 1: the pairs of letters they share; also without their notes ("Fireball (3rd level)"). */
export function alike(a: string, b: string): number {
  const one = (x: string, y: string) => {
    if (!x || !y) return 0;
    if (x === y) return 1;
    const p = pairs(x), q = pairs(y);
    let both = 0;
    for (const [k, n] of p) both += Math.min(n, q.get(k) ?? 0);
    return (2 * both) / (x.length + 1 + y.length + 1);
  };
  const bare = (s: string) => plain(s.replace(/\([^()]*\)/g, " "));
  return Math.max(one(plain(a), plain(b)), one(bare(a), bare(b)) * 0.98);
}
const CLOSE = 0.72, NEAR = 0.35;                                   // enough to be picked beforehand; enough to be shown first

/** The system's saved action an entry is, if it's matched. */
export const matchOf = (library: readonly LibraryAction[] | undefined, e: EditedEntry, kind?: string) =>
  e.from && kind ? libraryNamed(library, e.from, kind) : undefined;

/** The names of that kind closest to this one, best first: the one the name says, then the most alike. */
export function guesses(library: readonly LibraryAction[] | undefined, name: string, kind: string, most = 6): { label: string; sure: boolean }[] {
  const named = libraryNamed(library, name, kind);
  const rest = libraryOfKind(library, kind).filter(x => x !== named).map(x => ({ label: x.label, n: alike(name, x.label) }))
    .filter(x => x.n >= NEAR).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
  const all = [...(named ? [{ label: named.label, n: 1 }] : []), ...rest].slice(0, most);
  // two as close as each other: which of them isn't said
  return all.map((x, i) => ({ label: x.label, sure: i === 0 && (!!named || (x.n >= CLOSE && x.n - (all[1]?.n ?? 0) > 0.02)) }));
}

/** Every entry of a kind the system has saved actions of that isn't matched to one. */
export function unmatched(sheet: EditedSheet, library: readonly LibraryAction[] | undefined): Unmatched[] {
  return sheet.sections.flatMap(s => {
    if (!s.kind || !libraryOfKind(library, s.kind).length) return [];
    return s.entries.filter(e => !matchOf(library, e, s.kind)).map(entry => {
      const first = guesses(library, entry.label, s.kind!, 2)[0];
      return { entry, kind: s.kind!, ...(first?.sure ? { guess: first.label } : {}) };
    });
  });
}

/** An entry matched to that saved action. A bonus it brings to the sheet's numbers starts turned off: a sheet already written has
 *  it in its numbers. */
export function matchChange(library: readonly LibraryAction[] | undefined, e: EditedEntry, kind: string, label: string): Change {
  const saved = libraryNamed(library, label, kind), theirs = matchOf(library, e, kind);
  const brings = !!(saved?.passive as { changes?: unknown[] } | undefined)?.changes?.length && (!e.passive?.changes?.length || !!theirs);
  return { [`${e.id}|from`]: label, ...(brings ? { [`${e.id}|on`]: false } : {}) };
}
/** …and no longer matched to any ("" also takes the place of one the file names). */
export const unmatchChange = (e: EditedEntry): Change => ({ [`${e.id}|from`]: "", ...(e.passive?.changes?.length ? { [`${e.id}|on`]: null } : {}) });

/** What puts the values back as they were before that change. */
export const undoOf = (values: Record<string, SheetValue>, change: Change): Change =>
  Object.fromEntries(Object.keys(change).map(k => [k, values[k] ?? null]));

/** What a match changes in an entry, for showing before it's made: "Range: 9 m → 18 m"; its description; what it gives. */
export function matchDiff(was: EditedEntry, now: EditedEntry): { cells: { name: string; was: string; now: string }[]; text: boolean; gives: string } {
  const cell = (e: EditedEntry, k: string) => { const v = e.cellFormulas?.[k] ?? e.cells?.[k]; return v === undefined || v === false ? "" : v === true ? "✓" : String(v); };
  const names = [...new Set([was, now].flatMap(e => [...Object.keys(e.cells ?? {}), ...Object.keys(e.cellFormulas ?? {})]))];
  const gives = changesText(now.passive?.changes as PassiveChange[] | undefined);
  return {
    cells: names.map(name => ({ name, was: cell(was, name), now: cell(now, name) })).filter(c => c.was !== c.now),
    text: (was.text ?? "").trim() !== (now.text ?? "").trim() && !!now.text,
    gives: gives === changesText(was.passive?.changes) ? "" : gives,
  };
}
