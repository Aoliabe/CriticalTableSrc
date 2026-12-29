// A sheet of an example system, filled as a player would through what a class or a race gives.
import { readFileSync } from "node:fs";
import { expect } from "vitest";
import { readSystemFile, type LibraryAction, type SheetValues } from "@criticaltable/shared";
import { parseSheetJson, liveSheet, type JsonSheet } from "../src/shared/sheet/json";
import { fromLibraryChange, libraryNamed, withEdits, type EditedEntry } from "../src/shared/sheet/jsonEdits";
import { grantsChange, grantsOf, levelOf } from "../src/shared/sheet/grants";
import { nameKey } from "../src/shared/sheet/formula";

/** An example system with its first model sheet. */
export const exampleSystem = (file: string) => {
  const text = readFileSync(new URL(`../../../docs/examples/${file}`, import.meta.url), "utf8");
  const system = readSystemFile(text, file)!, library = system.actions!.library as LibraryAction[];
  const raw = JSON.parse(text), model = parseSheetJson(JSON.stringify(raw.models[0].sheet)) as JsonSheet;

  /** A sheet being filled: picks from the system, then confirms what's ticked. */
  const player = (start: Record<string, unknown> = {}) => {
    let values = { ...start } as SheetValues, n = 0;
    const sheet = () => withEdits(model, values, system.actions as never);
    const put = (c: Record<string, unknown>) => { values = Object.fromEntries(Object.entries({ ...values, ...c }).filter(([, v]) => v !== null)) as SheetValues; };
    const entry = (id: string) => sheet().sections.flatMap(s => s.entries).find(e => e.id === id)!;
    const by = (label: string) => sheet().sections.flatMap(s => s.entries).find(e => nameKey(e.label) === nameKey(label));
    const offer = (id: string, level?: number, made = true) => {
      const e = entry(id), g = libraryNamed(library, e.from!, "Feature")!.grants!, at = level ?? levelOf(sheet(), library, g, e);
      return { ...grantsOf(sheet(), library, g, e, at, made), g, at };
    };
    return {
      sheet, entry, by, offer, values: () => values,
      pick: (section: string, label: string) => {
        const c = fromLibraryChange(section, label), old = Object.keys(c)[0]!.slice(0, -4), id = `${section}/+a${n++}`;      // a steady order
        put(Object.fromEntries(Object.entries(c).map(([k, v]) => [k.replace(old, id), v])));
        return id;
      },
      put,
      /** `picks`: by the choice's title */
      take: (id: string, level?: number, picks: Record<string, string[]> = {}, made = true) => {
        const o = offer(id, level, made), chosen: Record<string, string[]> = {};
        for (const [title, list] of Object.entries(picks)) {
          const p = o.picks.find(x => x.pick.title === title || x.key === title)!;
          expect(p, title).toBeTruthy();
          for (const x of list) if (p.pick.does !== "word") expect(p.options.map(y => y.name), title).toContain(x);
          chosen[p.key] = list;
        }
        put(grantsChange(sheet(), library, o.g, entry(id), { rows: o.rows.filter(r => r.fresh), picks: o.picks }, o.at, chosen));
      },
      live: (label: string) => liveSheet(sheet(), []).sheet.sections.flatMap(s => s.entries).find(e => e.label === label)!,
    };
  };
  return { text, system, library, raw, model, player };
};
