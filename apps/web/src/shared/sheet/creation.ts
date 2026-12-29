// creation.ts — what the character guide works out for a step (ActionRules.creation): how many boxes the character may tick, by what
// its class, race… give, and which parts of the starting equipment are for it; and the steps themselves, for a sheet nobody wrote any for. It only informs; nothing is blocked by it.
import type { CreationStep, KitPart, LibraryAction, SheetValue } from "@criticaltable/shared";
import { FormulaError, calc, nameKey, num } from "./formula";
import { all, before, boxOf, grantsAt, levelIn, pickKey, placeOf, words } from "./grants";
import { canGrow, liveSheet, numberOnSheet } from "./json";
import { libraryOfKind, type EditedEntry, type EditedSheet } from "./jsonEdits";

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

/** A roll that's only a bonus ("+0"): a number to write. */
export const plainRoll = (e: EditedEntry) => e.value === undefined && !e.formulas?.roll && /^[+-]\d+$/.test(e.roll ?? "");
/** Whether the entry has something of the character's to write: not one that's worked out, nor one that's only rolled. */
function toWrite(e: EditedEntry): boolean {
  if (e.kind === "attack") return false;
  if (e.parts) return e.parts.some(p => p.check || (!p.of && !p.formula));
  if (e.value !== undefined && !e.formulas?.value) return true;
  if (e.max !== undefined && !e.formulas?.max) return true;
  return plainRoll(e) || (e.value === undefined && e.max === undefined && !e.formulas?.value && !e.formulas?.max && !e.roll && !e.damage && !e.use && !e.text);
}

const MOST_STEPS = 20;
type Auto = CreationStep & { tab: string; size: number };
/**
 * The guide of a sheet with no steps of its own: a step for each section with something to write, in the sheet's order, and one
 * for a tab's lists to pick or add to (the spells' levels go together). What came with the sheet decides, not what was added since.
 */
export function autoSteps(sheet: EditedSheet, library: readonly LibraryAction[]): CreationStep[] {
  const out: Auto[] = [];
  for (const s of sheet.sections) {
    if (!s.title) continue;
    const tab = s.tab ?? "", own = s.entries.filter(e => !e.id.startsWith(`${s.title}/+`)), last = out[out.length - 1];
    if (!s.kind && own.some(toWrite)) out.push({ title: s.title, fill: [s.title], tab, size: own.length });
    else if (!(s.kind ? libraryOfKind(library, s.kind).length || canGrow(sheet, s) : canGrow(sheet, s) && !own.length)) continue;
    else if (last?.to && tab && last.tab === tab && last.to.length < MOST_STEPS) { last.to.push(s.title); last.title = out.some(x => x !== last && x.title === tab) ? `${last.title}, ${s.title}`.slice(0, 80) : tab; last.size += 5; }
    else out.push({ title: s.title, to: [s.title], tab, size: 5 });
  }
  while (out.length > MOST_STEPS) {                     // too many: the two neighbours that ask for the least become one
    let at = 0;
    const cost = (i: number) => out[i]!.size + out[i + 1]!.size + (out[i]!.tab === out[i + 1]!.tab ? 0 : 50);
    for (let i = 1; i < out.length - 1; i++) if (cost(i) < cost(at)) at = i;
    const a = out[at]!, b = out[at + 1]!, to = [...(a.to ?? []), ...(b.to ?? [])], fill = [...(a.fill ?? []), ...(b.fill ?? [])];
    out.splice(at, 2, { title: a.tab && a.tab === b.tab ? a.tab : `${a.title}, ${b.title}`.slice(0, 80), ...(to.length ? { to } : {}), ...(fill.length ? { fill } : {}), tab: a.tab, size: a.size + b.size });
  }
  return out.map(({ tab: _, size: _s, ...step }) => step);
}

/** The steps a sheet is created by: its own; its system's, on a sheet `made` here; else the ones worked out from it. */
export function stepsOf(sheet: EditedSheet, rules: { library?: LibraryAction[]; creation?: CreationStep[] } | undefined, made = true): { steps: CreationStep[]; from: "sheet" | "system" | "auto" } {
  if (sheet.creation?.length) return { steps: sheet.creation, from: "sheet" };
  if (rules?.creation?.length) return { steps: made ? rules.creation : [], from: "system" };
  return { steps: autoSteps(sheet, rules?.library ?? []), from: "auto" };
}
