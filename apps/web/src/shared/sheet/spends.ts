// spends.ts — what using an entry takes from the sheet's own number columns (its kind's `spends`: an arrow from the row its Munição
// names, a charge, one of the potions), found on the sheet: which cell pays, what it has, and the cell that gets what is left over.
// Nothing here knows of the table. The server takes it (characters.service `spendCells`).
import type { CellSpend, LibraryAction } from "@criticaltable/shared";
import type { Action } from "./action";
import { nameKey, num } from "./formula";
import type { JsonField } from "./json";
import { cellKey, libraryNamed, newEntryId, type EditedEntry, type EditedSheet } from "./jsonEdits";

type Section = EditedSheet["sections"][number];
/** A cell somebody writes a number in: not one a formula works out. */
const counted = (s: Section, e: EditedEntry, name: string): JsonField | undefined =>
  s.fields?.find(f => nameKey(f.name) === nameKey(name) && f.type === "number" && !f.formula && !e.cellFormulas?.[f.name]);
const names = (columns: string) => columns.split(",").map(x => x.trim()).filter(Boolean);
/** The cell that counts an entry: the first of the columns it has a number in, else the last it could have one in (as its `blank`). */
function cellOf(s: Section, e: EditedEntry, columns: string): { key: string; had: number } | undefined {
  const all = names(columns).flatMap(n => { const f = counted(s, e, n); return f ? [{ f, n: num(e.cells?.[f.name]) }] : []; });
  const at = all.find(x => x.n !== undefined) ?? all.at(-1);
  return at && { key: cellKey(e.id, at.f.name), had: Math.max(0, at.n ?? at.f.blank ?? 0) };
}

/** What `action`, used from `entry`, takes from the sheet kept in `file`. One whose row the sheet doesn't have is there with no
 *  `key` (nothing to take it from); one in a section with no such column isn't (the sheet doesn't count it). */
export function cellSpends(sheet: EditedSheet, entry: EditedEntry, action: Action | undefined, file: number, library?: readonly LibraryAction[]): CellSpend[] {
  const rows = sheet.sections.flatMap(s => s.entries.map(e => ({ s, e })));
  return (action?.spend ?? []).flatMap((x): CellSpend[] => {
    const n = x.n;
    if (!n) return [];
    const mine = rows.filter(r => (x.from ? nameKey(r.e.label) === nameKey(x.from) : r.e.id === entry.id));
    const cells = mine.flatMap(r => { const c = cellOf(r.s, r.e, x.column); return c ? [{ ...r, ...c }] : []; });
    const pays = cells.find(c => c.had >= n) ?? cells[0];
    if (!pays) return mine.length || !x.from ? [] : [{ file, key: "", name: x.from, n, had: 0 }];
    return [{ file, key: pays.key, name: pays.e.label, n, had: pays.had, ...leaves(pays.s, pays.e) }];

    function leaves(section: Section, from: EditedEntry): Pick<CellSpend, "leaves"> {
      const name = x.leaves, column = names(x.column).at(-1)!;
      if (!name || nameKey(name) === nameKey(from.label)) return {};
      for (const r of rows) if (nameKey(r.e.label) === nameKey(name)) { const c = cellOf(r.s, r.e, column); if (c) return { leaves: { key: c.key, name: r.e.label, had: c.had } }; }
      const f = section.fields?.find(y => nameKey(y.name) === nameKey(column) && y.type === "number" && !y.formula);
      if (!f) return {};
      const id = newEntryId(section.title), known = section.kind ? libraryNamed(library, name, section.kind) : undefined;
      return { leaves: { key: cellKey(id, f.name), name, had: 0, row: { [`${id}|new`]: "", ...(known ? { [`${id}|from`]: known.label } : {}), [`${id}|label`]: name } } };
    }
  });
}
