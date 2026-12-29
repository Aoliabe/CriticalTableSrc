// creation.ts — what the character guide works out for a step (ActionRules.creation): how many boxes the character may tick, by what
// its class, race… give, and which parts of the starting equipment are for it. It only informs; nothing is blocked by it.
import type { CreationStep, KitPart, LibraryAction, SheetValue } from "@criticaltable/shared";
import { FormulaError, calc, nameKey, num } from "./formula";
import { all, before, boxOf, grantsAt, levelIn, pickKey, placeOf, words } from "./grants";
import { liveSheet, numberOnSheet } from "./json";
import type { EditedEntry, EditedSheet } from "./jsonEdits";

/** `done` ticked, `n` given, and by what (`from`; the step's own formula has no label). */
export type BoxCount = { done: number; n: number; from: { label?: string; n: number }[] };

/** The boxes of a step's `count`, among the entries it fills in. A choice whose number is shared counts what the others left of it. */
export function boxCount(sheet: EditedSheet, library: readonly LibraryAction[], count: NonNullable<CreationStep["count"]>, entries: readonly EditedEntry[]): BoxCount {
  const box = nameKey(count.box), here = new Set(entries.map(e => nameKey(e.label))), from: BoxCount["from"] = [];
  const given = all(sheet).flatMap(({ e, s }) => { const g = grantsAt(library, e, s.kind); return g ? [{ e, g }] : []; });
  for (const { e, g } of given) {
    const level = Math.max(1, levelIn(e));
    const first = !g.per || given.every(o => o.e.id === e.id || !o.g.per || nameKey(o.g.per) !== nameKey(g.per!) || before(sheet, e.id, o.e.id));
    let n = 0;
    for (const s of g.steps) {
      if ((s.level ?? 1) > level || (s.first !== undefined && s.first !== first)) continue;
      n += (s.check ?? []).filter(c => { const m = /^(.*\S)\s*\(([^()]+)\)$/.exec(c); return !!m && nameKey(m[2]!) === box && here.has(nameKey(m[1]!)); }).length;
      const picks = s.pick ?? [], taken = picks.filter(p => p.shared && p.does !== "box").reduce((sum, p) => sum + (e.picks?.[pickKey(s.level ?? 1, p)]?.length ?? 0), 0);
      for (const p of picks) if (p.does === "box" && (!p.to || nameKey(p.to) === box)) n += Math.max(0, (p.n ?? 1) - (p.shared ? taken : 0));
    }
    if (n) from.push({ label: e.label, n });
  }
  if (count.extra) {
    const live = liveSheet(sheet, []).sheet;
    try {
      const n = Math.floor(calc(count.extra, ref => { const v = numberOnSheet(live, ref); if (v === undefined) throw new FormulaError("name"); return v; }).k);
      if (n > 0) from.push({ n });
    } catch { /* a formula this sheet can't work out adds nothing */ }
  }
  return { done: entries.filter(e => boxOf(e, count.box)?.on).length, n: from.reduce((sum, x) => sum + x.n, 0), from };
}

/** The parts of the starting equipment for this character, by the words on its sheet: its entries' names, and the lists written in them. */
export function kitOf(sheet: EditedSheet, kit: readonly KitPart[]): KitPart[] {
  const has = new Set(all(sheet).flatMap(({ e }) => [e.label, ...words(String(e.value ?? "")), ...Object.values(e.cells ?? {}).flatMap(v => (typeof v === "string" ? words(v) : []))]).map(w => nameKey(w)));
  const any = (list: string[]) => list.some(w => has.has(nameKey(w)));
  return kit.filter(p => (!p.when || any(p.when)) && !(p.unless && any(p.unless)));
}

/** A rolled amount added to what's there, in the place of the one rolled before it (`last`). */
export function rolledChange(sheet: EditedSheet, to: string, n: number, last = 0): Record<string, SheetValue> | null {
  const place = placeOf(sheet, to);
  return !place || place.formula ? null : { [place.key]: String((num(place.now) ?? 0) - last + n) };
}
