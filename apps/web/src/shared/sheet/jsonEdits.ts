// jsonEdits.ts — what a character changed on a JSON sheet (a converted Roll20 export…), kept apart from the file the way a PDF's
// typed fields are (character_sheet_values: field name → text or a ticked box), and laid over the sheet before it's shown or
// rolled from. The file stays as it came: a new export read again keeps the changes made here.
//
// Keys: an entry is "<section title>/<label>" as the file has it ("#2" after a label already seen in that section), or
// "<section title>/+<new id>" for one added here. Then:
//   <entry>|value, |label, |roll, |damage, |text, |max, |threat, |times, |use  text
//   <entry>|gone   true: left out
//   <entry>|check  true: it's a box that can be turned off; false: it isn't one (whatever the file says)
//   <entry>|on     its box: turned on or off
//   <entry>|changes  what it changes in the sheet's numbers while it counts, a line each ("Strength +2", changes.ts); "" is nothing
//   <entry>|one    one at a time: turning it on turns off the others with the same word
//   <entry>|new    on an added entry: its kind ("" or "attack")
//   <entry>|from   on an added entry: the system's saved action it is (System -> Actions, by name): its fields, options, when hit
//                  and text come from there, so a fix to it reaches every sheet; what's typed in a cell still wins. An entry of
//                  the file may name one too (its `from`), or be matched to one here (matching.ts; "" is none): then the saved
//                  action's fields and text take the place of the file's
//   <entry>|picks  what was chosen in what it gives (grants.ts), as JSON: "<level>|<choice>" → the options
//   <entry>|at     its place in its section, a number ("3"): dragged there; those without one keep theirs
//   <entry>|c:<column>  a table cell, by its column's name: text (a number, "=…" a formula, "" empties it), or a box (true/false);
//                  in a section of an action kind, the action's field of that name
//   <entry>|mods   what's put on it (mods.ts): the system's saved actions, by name, a line each; "" is none
//   <entry>|p<n>   a part's number, or its formula ("=floor(%Nível/2)");  |p<n>of the entry it takes its number from;  |p<n>on its box
//   notes|<n>      the notes, in pieces of NOTES_PIECE characters
import type { LibraryAction, SheetValue, SheetValues } from "@criticaltable/shared";
import { cleanPicks, cleanSheet, type JsonEntry, type JsonSection, type JsonSheet, type SheetRules } from "./json";
import { formulaLike, nameKey } from "./formula";
import { cleanMods, resolveMods } from "./mods";
import { grownValues } from "./grown";

export const NOTES_PIECE = 4000;
export const NOTES_PIECES = 10;
export const FIELDS = ["value", "label", "roll", "damage", "text", "max", "threat", "times", "critDamage", "use", "source"] as const;
export type EntryField = (typeof FIELDS)[number];

/** Each entry's key, in the sheet's order (sections, then entries). */
export function entryIds(sheet: JsonSheet): string[][] {
  return sheet.sections.map(s => {
    const seen = new Map<string, number>();
    return s.entries.map(e => {
      const n = (seen.get(e.label) ?? 0) + 1;
      seen.set(e.label, n);
      return `${s.title}/${e.label}${n > 1 ? `#${n}` : ""}`;
    });
  });
}

/** The places of a section's entries after one is dragged before (or, `after`, behind) another. */
export function moveChange(ids: readonly string[], from: string, to: string, after = false): Record<string, SheetValue> {
  const rest = ids.filter(x => x !== from), n = rest.indexOf(to);
  if (n < 0 || from === to) return {};
  rest.splice(after ? n + 1 : n, 0, from);
  return Object.fromEntries(rest.map((id, i) => [`${id}|at`, String(i)]));
}

/** A table cell's key. */
export const cellKey = (id: string, column: string) => `${id}|c:${column}`;

/** A new entry's key in that section. `n`: which of several made at once, as they're listed by key. */
export const newEntryId = (section: string, n?: number) => `${section}/+${Date.now().toString(36)}${n === undefined ? "" : n.toString(36).padStart(2, "0")}${Math.random().toString(36).slice(2, 5)}`;

/** A new entry in that section that is the system's saved action of that name (`|from`). */
export function fromLibraryChange(section: string, label: string, n?: number): Record<string, SheetValue> {
  const id = newEntryId(section, n);
  return { [`${id}|new`]: "", [`${id}|from`]: label, [`${id}|label`]: label };
}
const NOTE = /^(.*?)\s*\(([^()]*)\)\s*$/;                        // "Eclético (Bardo)": the name, and what it says of it
const SMALL = new Set(["a", "o", "as", "os", "de", "da", "do", "das", "dos", "e", "em", "com"]);
/** a name's key loosely: no accents, no small words, no plural s ("Tentáculos de Trevas" = "Tentáculo Trevas") */
const loose = (name: string) => nameKey(name, true).split(/[\s/-]+/).filter(w => w && !SMALL.has(w)).map(w => w.replace(/s$/, "")).join(" ");
type Index = Record<"exact" | "bare" | "base" | "loose", Map<string, LibraryAction[]>>;
const indexes = new WeakMap<readonly LibraryAction[], Index>();
function indexOf(library: readonly LibraryAction[]): Index {
  let ix = indexes.get(library);
  if (ix) return ix;
  ix = { exact: new Map(), bare: new Map(), base: new Map(), loose: new Map() };
  const add = (map: Map<string, LibraryAction[]>, key: string, x: LibraryAction) => { const had = map.get(key) ?? []; if (!had.includes(x)) map.set(key, [...had, x]); };
  for (const x of library) {
    add(ix.exact, nameKey(x.label), x);
    add(ix.bare, nameKey(x.label, true), x);
    const base = NOTE.exec(x.label)?.[1] ?? x.label, tail = /^[^:]+:\s*(.+)$/.exec(base)?.[1];   // "Julgamento Divino: Zelo" is also Zelo
    for (const b of tail ? [base, tail] : [base]) { add(ix.base, nameKey(b, true), x); add(ix.loose, loose(b), x); }
  }
  indexes.set(library, ix);
  return ix;
}
/** The system's saved action of that name: as written, else without accents; else of the name without its note ("Eclético
 *  (Bardo)" → "Eclético"), or past the label's own prefix ("Zelo" → "Julgamento Divino: Zelo"), or loosely ("Tentáculo de
 *  Trevas" → "Tentáculos de Trevas"): the one there is, or, of several, the one whose note says the same ("Conhecimento Mágico
 *  (Clérigo)"). `kind`: only one of that kind, as a section's picker offers only those. */
export function libraryNamed(library: readonly LibraryAction[] | undefined, name: string, kind?: string): LibraryAction | undefined {
  if (!library?.length || !name.trim()) return undefined;
  const ix = indexOf(library), ofKind = (x: LibraryAction) => !kind || typeof x.action.kind !== "string" || nameKey(x.action.kind) === nameKey(kind);
  const sure = ix.exact.get(nameKey(name))?.find(ofKind) ?? ix.bare.get(nameKey(name, true))?.find(ofKind);
  if (sure) return sure;
  const m = NOTE.exec(name), base = m ? m[1]! : name, note = m ? nameKey(m[2]!, true) : "";
  for (const found of [ix.base.get(nameKey(base, true)), ix.loose.get(loose(base))]) {
    const same = (found ?? []).filter(ofKind);
    if (same.length === 1) return same[0];
    const noted = note ? same.find(x => { const n = NOTE.exec(x.label)?.[2]; return !!n && nameKey(n, true).split(/\s*,\s*/).includes(note); }) : undefined;
    if (noted || same.length) return noted;
  }
  return undefined;
}
/** The system's saved actions a kind's section can take: those of its kind. */
export const libraryOfKind = (library: readonly LibraryAction[] | undefined, kind: string | undefined) =>
  !kind ? [] : (library ?? []).filter(x => typeof x.action.kind === "string" && nameKey(x.action.kind) === nameKey(kind));

/** The notes as they're kept: pieces, and nulls for the pieces no longer needed. All erased, the first is "": not the file's again. */
export function notesChange(text: string): Record<string, SheetValue | null> {
  const out: Record<string, SheetValue | null> = {};
  for (let i = 0; i < NOTES_PIECES; i++) out[`notes|${i}`] = text.slice(i * NOTES_PIECE, (i + 1) * NOTES_PIECE) || (i ? null : "");
  return out;
}

/** An edited entry, as it's shown; it keeps its key (`id`). */
export type EditedEntry = JsonEntry & { id: string };
/** What was chosen, by choice (`pickKey` in grants.ts). */
export type Picked = Record<string, string[]>;
function pickedOf(v: string): unknown {
  try { return JSON.parse(v); } catch { return undefined; }
}
export type EditedSheet = Omit<JsonSheet, "sections"> & { sections: (Omit<JsonSection, "entries"> & { entries: EditedEntry[] })[] };

/** An entry's box turned on or off; on, those it can't be on with (`one`: two forms at once) go off. */
export function turnChange(sheet: EditedSheet, id: string, on: boolean): Record<string, SheetValue> {
  const out: Record<string, SheetValue> = { [`${id}|on`]: on }, all = sheet.sections.flatMap(s => s.entries);
  const one = on ? all.find(e => e.id === id)?.passive?.one : undefined;
  if (one) for (const e of all) if (e.id !== id && e.check && e.on && e.passive?.one && nameKey(e.passive.one) === nameKey(one)) out[`${e.id}|on`] = false;
  return out;
}

/** The sheet with the character's changes, over what the system adds to one that says it's `made` here (grown.ts). */
export function withEdits(sheet: JsonSheet, values: SheetValues, rules?: SheetRules & { library?: LibraryAction[] }): EditedSheet {
  return edited(sheet, sheet.made && rules?.library?.length ? { ...grownValues(sheet, { ...rules, library: rules.library }), ...values } : values, rules);
}
/** The sheet with these changes; what doesn't fit (a roll that isn't dice…) is left out as in any sheet.
 *  `rules`: the table's system (cleanSheet). */
export function edited(sheet: JsonSheet, values: SheetValues, rules?: SheetRules & { library?: LibraryAction[] }): EditedSheet {
  const ids = entryIds(sheet);
  const text = (k: string) => (typeof values[k] === "string" ? (values[k] as string) : undefined);
  const cellEdits = new Map<string, [string, SheetValue][]>();
  for (const [k, v] of Object.entries(values)) {
    const i = k.indexOf("|c:");
    if (i < 0 || (typeof v !== "string" && typeof v !== "boolean")) continue;
    const id = k.slice(0, i);
    cellEdits.set(id, [...(cellEdits.get(id) ?? []), [k.slice(i + 3), v]]);
  }
  const edit = (id: string, e: JsonEntry, kind?: string): (JsonEntry & { id: string }) | null => {
    if (values[`${id}|gone`] === true) return null;
    const out: any = { ...e, id, ...(e.formulas ? { formulas: { ...e.formulas } } : {}) };
    const from = text(`${id}|from`) ?? e.from, saved = from ? libraryNamed(rules?.library, from, kind) : undefined;
    if (from) out.from = from; else delete out.from;
    if (saved) {                                                 // the system's action: its fields first, then what's typed
      const a = saved.action as Record<string, unknown>, fields = { ...(a.fields as Record<string, unknown> | undefined) };
      out.action = { ...a, fields };
      if (saved.text) out.text = saved.text;
      // what it gives comes with it, unless the file says its own. The numbers of a file made elsewhere have it in them already:
      // it starts turned off there, and on where it was picked here (or the file is `made` as one is here)
      if (saved.passive && !out.passive) {
        out.passive = saved.passive;
        if (saved.passive.changes && !out.check) { out.check = true; out.on = !!sheet.made || text(`${id}|from`) !== undefined; }
      }
      const theirs = new Set(Object.keys(fields).map(k => nameKey(k)));   // the file's cells of those fields were its guesses
      for (const k of ["cells", "cellFormulas"] as const) {
        if (!out[k]) continue;
        out[k] = Object.fromEntries(Object.entries(out[k]).filter(([name]) => !theirs.has(nameKey(name))));
      }
    }
    for (const f of FIELDS) {
      const v = text(`${id}|${f}`);
      if (v === undefined) continue;
      if (out.formulas) delete out.formulas[f];                  // what's typed takes the formula's place ("=…" makes another)
      if (v.trim() === "" && f !== "label") delete out[f];
      else out[f] = v;
    }
    for (const k of ["changes", "one"] as const) { const v = text(`${id}|${k}`); if (v !== undefined) out.passive = { ...out.passive, [k]: v }; }
    const mods = text(`${id}|mods`), onIt = cleanMods(mods?.split("\n") ?? out.mods);
    if (onIt.length) out.mods = resolveMods(onIt.map(m => e.mods?.find(x => x.label === m.label) ?? m), rules, kind);
    else delete out.mods;
    const check = values[`${id}|check`], on = values[`${id}|on`];
    if (check === true) out.check = true;
    if (check === false) { out.check = false; delete out.on; }        // said, for a kind whose entries have one (cleanSheet)
    if (out.check !== false && typeof on === "boolean") out.on = on;
    if (values[`${id}|pin`] === true) out.pin = true;
    const picks = text(`${id}|picks`);
    if (picks !== undefined) out.picks = cleanPicks(pickedOf(picks));
    for (const [name, v] of cellEdits.get(id) ?? []) {
      out.cells = { ...out.cells }; out.cellFormulas = { ...out.cellFormulas };
      delete out.cells[name]; delete out.cellFormulas[name];
      if (kind && out.action?.fields) {                          // the action's field the cell shows: what's typed takes its place
        out.action = { ...out.action, fields: { ...out.action.fields } };
        for (const k of Object.keys(out.action.fields)) if (nameKey(k) === nameKey(name)) delete out.action.fields[k];
      }
      if (typeof v === "boolean") out.cells[name] = v;
      else if (/^\s*=/.test(v)) out.cellFormulas[name] = v.trim();
      else if (v.trim()) out.cells[name] = v.trim();
    }
    if (e.parts) out.parts = e.parts.map((p, n) => {
      const part = { ...p }, v = text(`${id}|p${n}`), of = text(`${id}|p${n}of`), on = values[`${id}|p${n}on`];
      if (v !== undefined && !part.of) {
        if (formulaLike(v)) part.formula = v.trim();
        else { delete part.formula; part.value = Number(v) || 0; }
      }
      if (of !== undefined && part.of) part.of = of;
      if (typeof on === "boolean" && part.check) part.on = on;
      return part;
    });
    return out;
  };
  const sections = sheet.sections.map((s, i) => {
    const entries = s.entries.map((e, j) => edit(ids[i][j], e, s.kind)).filter((e): e is EditedEntry => !!e);
    const added = Object.keys(values)
      .filter(k => k.startsWith(`${s.title}/+`) && k.endsWith("|new") && k.slice(s.title.length + 1).indexOf("/") < 0)
      .sort()
      .map(k => {
        const id = k.slice(0, -"|new".length);
        return edit(id, { label: "", ...(values[k] === "attack" ? { kind: "attack" as const } : {}) }, s.kind);
      })
      .filter((e): e is EditedEntry => !!e);
    const all = [...entries, ...added], at = (e: EditedEntry, n: number) => { const v = Number(text(`${e.id}|at`)); return Number.isFinite(v) && text(`${e.id}|at`) !== undefined ? v : n; };
    return { ...s, entries: all.map((e, n) => ({ e, n: at(e, n) })).sort((a, b) => a.n - b.n).map(x => x.e) };
  });
  const pieces = Array.from({ length: NOTES_PIECES }, (_, i) => text(`notes|${i}`));
  const notes = pieces.some(p => p !== undefined) ? pieces.map(p => p ?? "").join("") : sheet.notes;
  // Checked as any sheet; keys go back on by position (an entry the checks leave out, an empty label, takes its key with it).
  const raw = { ...sheet, notes, sections };
  const clean = cleanSheet(raw, rules) as unknown as EditedSheet;
  clean.sections.forEach((s, i) => {
    const kept = sections[i].entries.filter(e => e.label.trim());
    s.entries.forEach((e, j) => { e.id = kept[j].id; });
  });
  return clean;
}
