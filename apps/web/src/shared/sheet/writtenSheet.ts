// writtenSheet.ts — a sheet edited in the form (jsonEdits.ts) written back as a file: what's typed goes in its place, and what
// was only worked out (a formula's result, an action's rolls…) goes back to what it was worked out from. The bestiary workshop
// keeps its monsters this way.
import type { LibraryAction, SheetValues } from "@criticaltable/shared";
import { cleanAction } from "./action";
import { SHEET_FORMAT, sectionFields, type JsonField, type JsonSection, type JsonSheet, type SheetRules } from "./json";
import { entryIds, libraryNamed, withEdits, type EditedEntry, type EditedSheet } from "./jsonEdits";
import { nameKey } from "./formula";

type Rules = SheetRules & { library?: LibraryAction[] };
const some = (o: object | undefined) => !!o && Object.keys(o).length > 0;

/** An entry as a file writes it. */
function writtenEntry(e: EditedEntry, s: Pick<JsonSection, "kind" | "fields">): Record<string, unknown> {
  const { id: _i, formulas, cells: _c, cellFormulas, cellWrong: _cw, written, wrong: _w, offs: _o, changeWrong: _ch, action, cost, parts, ...rest } = e;
  const out: Record<string, unknown> = { ...rest, ...formulas };
  const columns = s.fields ?? [], cells: Record<string, unknown> = {};
  for (const [name, v] of Object.entries({ ...e.cells, ...cellFormulas, ...written })) {
    const f = columns.find(x => x.name === name);
    if (f && !f.formula && v !== "") cells[name] = v;
  }
  if (some(cells)) out.cells = cells;
  const a = cleanAction(action);
  if (a) {
    // in a kind's section the cells are the action's fields: only the others are the action's to say
    const fields = Object.fromEntries(Object.entries(a.fields ?? {}).filter(([k, v]) => {
      const f = s.kind ? columns.find(x => nameKey(x.name) === nameKey(k)) : undefined;
      if (!f || !(f.name in cells)) return true;
      if (f.type !== "choice" || f.list || f.row || f.options?.some(o => o.toLowerCase() === String(v).toLowerCase())) return false;
      delete cells[f.name];                                      // not among what the column offers: the action keeps it
      return true;
    }));
    const { fields: _f, steps, kind, ...more } = a;
    const said = { ...(kind && kind !== s.kind ? { kind } : {}), ...(some(fields) ? { fields } : {}), ...(steps.length ? { steps } : {}), ...more };
    if (some(said)) out.action = said;
    if (!some(cells)) delete out.cells;
  }
  if (cost && !a?.cost) out.cost = cost;
  if (parts) out.parts = parts.map(({ formula, wrong: _pw, ...p }) => (formula ? { ...p, value: formula } : p.of ? { ...p, value: undefined } : p));
  return out;
}

/** The sheet's columns with those of its kind that something was typed in, so that the file keeps what's in them. */
function withTyped(sheet: JsonSheet, values: SheetValues, rules?: Rules): JsonSheet {
  const ids = entryIds(sheet), typed = Object.keys(values).filter(k => k.includes("|c:"));
  return { ...sheet, sections: sheet.sections.map((s, i) => {
    if (!s.kind || !rules) return s;
    const mine = new Set(typed.filter(k => { const id = k.slice(0, k.indexOf("|c:")); return ids[i]!.includes(id) || id.startsWith(`${s.title}/+`); }).map(k => nameKey(k.slice(k.indexOf("|c:") + 3))));
    if (!mine.size) return s;
    const own = s.fields ?? [], all = sectionFields(own, s.kind, rules), has = (f: JsonField) => own.find(x => nameKey(x.name) === nameKey(f.name));
    return { ...s, fields: all.flatMap(f => (mine.has(nameKey(f.name)) ? [f.list ? { ...f, options: has(f)?.options ?? [] } : f] : has(f) ?? [])) };
  }) };
}

/**
 * The file (docs/character-sheet-json.md) of `sheet`, as it was read without a system, with these changes. `rules`: the system
 * they were made with, which stays out of the file but for what it was asked for: an entry picked from it is named (`from`), and
 * written whole when something of it was changed here, since a table puts the system's words in place of the file's.
 */
export function writtenSheet(sheet: JsonSheet, values: SheetValues = {}, rules?: Rules): Record<string, unknown> {
  const wide = withTyped(sheet, values, rules), plain = withEdits(wide, values);
  let full: EditedSheet | undefined;
  const entry = (e: EditedEntry, s: EditedSheet["sections"][number], i: number): Record<string, unknown> => {
    const saved = e.from ? libraryNamed(rules?.library, e.from, s.kind) : undefined;
    if (!saved) return writtenEntry(e, s);
    const theirs = new Set(Object.keys((saved.action.fields ?? {}) as object).map(k => nameKey(k)));
    const changed = Object.keys(values).some(k => k.startsWith(`${e.id}|`) && (k === `${e.id}|text` || (k.startsWith(`${e.id}|c:`) && theirs.has(nameKey(k.slice(e.id.length + 3))))));
    if (changed) {
      full ??= withEdits(wide, values, { lists: rules!.lists, kinds: [], library: rules!.library });   // without what the kinds fill in
      const whole = full.sections[i]!.entries.find(x => x.id === e.id);
      if (whole) { const { from: _, ...out } = writtenEntry(whole, s); return out; }
    }
    const out = writtenEntry(e, s);
    // picked here, what it gives counts from the start; a file's `from` starts turned off (jsonEdits.ts)
    if (`${e.id}|from` in values && saved.passive?.changes && !e.passive && e.check === undefined) Object.assign(out, { check: true, on: values[`${e.id}|on`] !== false });
    return out;
  };
  const { sections, missing: _, ...rest } = plain;
  // through JSON: nothing left undefined
  return JSON.parse(JSON.stringify({ format: SHEET_FORMAT, ...rest, sections: sections.map(({ entries, totals: _t, ...s }, i) => ({ ...s, entries: entries.map(e => entry(e, { ...s, entries }, i)) })) }));
}
