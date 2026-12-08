// effectMods.ts — what the effects on a token add to or take from one of its sheet's rolls: the master's effects
// (System -> Effects, kept on the table as `system.effects`) are matched by name, and their changes by the roll's name.
import { resolveValue, valueText, type EffectValue, type Resource, type TableEffect, type Vars } from "@criticaltable/shared";
import type { SheetFx } from "./sheet/json";

/** `bonus`: the numbers, added up; `dice`: the dice the effects add ("+1d4", "-1d6"), rolled with the roll. */
export type Bonus = { bonus: number; dice: string[]; from: { name: string; value: EffectValue }[] };

/**
 * `names`: every name the roll goes by (a damage roll's is said differently in each language). Each effect counts once,
 * however often it's on the token.
 */
export function effectBonus(onToken: { name: string; vars?: Vars }[], made: TableEffect[], names: string[]): Bonus {
  const these = new Set(names.map(n => n.trim().toLowerCase()));
  const book = new Map(made.map(e => [e.name.toLowerCase(), e]));
  const seen = new Set<string>(), from: Bonus["from"] = [], dice: string[] = [];
  let bonus = 0;
  for (const { name, vars } of onToken) {
    const key = name.trim().toLowerCase(), e = book.get(key);
    if (!e || seen.has(key)) continue;
    seen.add(key);
    // a formula ("+%CHA"): with the values of whoever put it on, as they were then
    const mine = e.mods.filter(m => these.has(m.rollable.trim().toLowerCase())).map(m => ({ ...m, value: resolveValue(m.value, vars) }));
    const n = mine.reduce((sum, m) => sum + (typeof m.value === "number" ? m.value : 0), 0);
    const d = mine.flatMap(m => (typeof m.value === "string" ? [m.value] : []));
    bonus += n;
    dice.push(...d.map(valueText));
    if (n) from.push({ name: e.name, value: n });
    for (const x of d) from.push({ name: e.name, value: x });
  }
  return { bonus, dice, from };
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** "1d20+7" with 2 more: "1d20+9"; "2d6" with -1: "2d6-1"; "+3" with -5: "-2". The bonus joins the number the roll ends with. */
export function withBonus(roll: string, n: number): string {
  if (!n || !roll.trim()) return roll;
  const r = roll.trim(), alone = /^([+-]?)\s*(\d+)$/.exec(r);
  if (alone) { const v = Number(`${alone[1]}${alone[2]}`) + n; return alone[1] ? signed(v) : String(v); }   // "45" is a number to be under
  const end = /\s*([+-])\s*(\d+)$/.exec(r);
  if (!end || /d\s*$/i.test(r.slice(0, end.index))) return `${r}${signed(n)}`;
  const total = Number(`${end[1]}${end[2]}`) + n;
  return r.slice(0, end.index) + (total ? signed(total) : "");
}

/** "Blessed +2, Slowed −1": what a roll's label tells of it. */
export const bonusText = ({ from }: Bonus) => from.map(f => `${f.name} ${valueText(f.value).replace(/^-/, "−")}`).join(", ");

/** The roll with the effects' numbers and dice: "1d20+7" with +2 and +1d4 is "1d20+9+1d4". */
export const withEffectsRoll = (roll: string, b: Pick<Bonus, "bonus" | "dice">) =>
  !roll.trim() ? roll : `${withBonus(roll, b.bonus)}${b.dice.join("")}`;

/**
 * What the effects on a token do to its sheet's entries (json.ts liveSheet): a number one adds to a name (dice join the roll only,
 * when it's rolled), and what one gives a resource while it lasts to the entry of that name (a bar's max; with "both", its now too).
 * `skip`: names that are every roll of a kind ("Attack rolls"), not an entry.
 */
export function sheetFx(onToken: { name: string; vars?: Vars; gave?: Record<string, number> }[], made: TableEffect[], resources: Resource[], skip: string[] = []): SheetFx[] {
  const book = new Map(made.map(e => [e.name.toLowerCase(), e])), seen = new Set<string>(), out: SheetFx[] = [];
  const skipped = new Set(skip.map(n => n.trim().toLowerCase()));
  for (const { name, vars, gave } of onToken) {
    const key = name.trim().toLowerCase(), e = book.get(key);
    if (!e || seen.has(key)) continue;
    seen.add(key);
    for (const m of e.mods) {
      const v = resolveValue(m.value, vars);
      if (typeof v === "number" && v && !skipped.has(m.rollable.trim().toLowerCase())) out.push({ ref: m.rollable, part: "value", name: e.name, n: v });
    }
    for (const [id, n] of Object.entries(gave ?? {})) {
      const r = resources.find(x => String(x.id) === id);
      if (!r || !n) continue;
      if (r.kind !== "bar") { out.push({ ref: r.name, part: "value", name: e.name, n }); continue; }
      out.push({ ref: r.name, part: "max", name: e.name, n });
      if (e.res?.some(x => x.resource.toLowerCase() === r.name.toLowerCase() && x.part === "both")) out.push({ ref: r.name, part: "value", name: e.name, n });
    }
  }
  return out;
}
