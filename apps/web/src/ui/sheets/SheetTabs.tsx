// SheetTabs.tsx — a JSON sheet's tabs (each section may name its own, `tab`) and the box that finds an entry anywhere in it. The
// same wherever a sheet is shown: the table, the profile, the workshop. A section with no tab is seen on all of them; the notes
// have one of their own, the last. What's typed in the box is looked for in every tab at once.
import { useState, type ReactNode } from "react";
import { t as tr } from "../../i18n/i18n";
import { nameKey } from "../../shared/sheet/formula";
import type { JsonEntry } from "../../shared/sheet/json";
import { FindBox, nameHas } from "../FindBox";

type Found = Pick<JsonEntry, "label" | "source" | "text" | "cells">;
type Paged<E extends Found = Found> = { title: string; tab?: string; entries: E[] };
type Sheet = { sections: Paged[]; notes?: string };

/** A sheet with fewer entries than this and no tabs has no box to find one. */
const FEW = 20;

/** The sheet's tabs, in the order its sections name them; `notes`: one more for the notes, unless a section's has that name. */
export function tabsOf(sheet: Sheet, notes?: string): string[] {
  const out = new Map<string, string>();
  for (const s of sheet.sections) if (s.tab && !out.has(nameKey(s.tab))) out.set(nameKey(s.tab), s.tab);
  if (out.size && notes && !out.has(nameKey(notes))) out.set(nameKey(notes), notes);
  return [...out.values()];
}

/** The section's entries with what's typed in their name, source, cells or description; all of them when its title has it. */
export function foundIn<E extends Found>(s: Paged<E>, typed: string): E[] {
  if (nameHas(s.title, typed)) return s.entries;
  return s.entries.filter(e => [e.label, e.source, e.text, ...Object.values(e.cells ?? {}).map(String)].some(x => !!x && nameHas(x, typed)));
}

export type SheetTabs = {
  /** the tabs and the box, over the sections; nothing on a small sheet without tabs */
  bar: ReactNode;
  /** something is being looked for */
  looking: boolean;
  /** the entries of a section to show now, or null when it isn't on this tab */
  rows<E extends Found>(s: Paged<E>): E[] | null;
  /** whether the notes show now */
  notes: boolean;
  go: (tab: string) => void;
};

/** The tab each sheet was left on, until the page is reloaded. */
const left = new Map<string | number, string>();

/** `id`: what the tab is remembered by when the sheet is closed. `writing`: whoever sees it may write its notes, so they show even while empty. `find`: with the box. */
export function useSheetTabs(sheet: Sheet | null, { id, writing = false, find = true }: { id?: string | number; writing?: boolean; find?: boolean } = {}): SheetTabs {
  const [tab, setTab] = useState(() => (id === undefined ? "" : left.get(id) ?? "")), [typed, setTyped] = useState("");
  const notesTab = tr("sheets.notes"), tabs = sheet ? tabsOf(sheet, writing || sheet.notes ? notesTab : undefined) : [];
  const now = tabs.find(x => nameKey(x) === nameKey(tab)) ?? tabs[0], paged = tabs.length > 1;
  const box = find && !!sheet && (paged || sheet.sections.reduce((n, s) => n + s.entries.length, 0) > FEW);
  const looking = box && typed.trim() !== "";
  const go = (x: string) => { setTyped(""); setTab(x); if (id !== undefined) left.set(id, x); };
  const on = (x?: string) => !paged || !x || nameKey(x) === nameKey(now ?? "");
  const rows = <E extends Found>(s: Paged<E>): E[] | null => {
    if (!looking) return on(s.tab) ? s.entries : null;
    const found = foundIn(s, typed);
    return found.length ? found : null;
  };
  const notes = looking ? nameHas(sheet?.notes ?? "", typed) : on(tabs.length ? notesTab : undefined);
  const none = looking && !notes && !sheet!.sections.some(s => rows(s));
  const bar = (paged || box) && <>
    <div className="sheet-tabs">
      {paged && (
        <nav className="sheet-tab-list" role="tablist">
          {tabs.map(x => <button key={x} type="button" role="tab" aria-selected={!looking && x === now} className={!looking && x === now ? "sheet-tab active" : "sheet-tab"} onClick={() => go(x)}>{x}</button>)}
        </nav>
      )}
      {box && <FindBox value={typed} onChange={setTyped} label={tr("sheets.find")} />}
    </div>
    {none && <p className="sheet-none">{tr("lists.noneFound")}</p>}
  </>;
  return { bar, looking, rows, notes, go };
}
