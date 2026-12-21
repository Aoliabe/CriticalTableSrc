// effectMods.ts — what the effects on a token add to or take from one of its sheet's rolls: the master's effects
// (System -> Effects, kept on the table as `system.effects`) are matched by name, and their changes by the roll's name.
import { adds, goalIn, resolveValue, textsIn, type Texts, valueText, type EffectValue, type Resource, type TableEffect, type Vars } from "@criticaltable/shared";
import type { SheetFx } from "./sheet/json";

/** `bonus`: the numbers, added up; `dice`: the dice the effects add ("+1d4", "-1d6"), rolled with the roll. */
export type Bonus = { bonus: number; dice: string[]; from: { name: string; value: EffectValue }[] };

/** What a value is worth, to pick the biggest of a group: a number, or its dice's average ("1d4" is 2.5). */
export function worth(v: EffectValue): number {
  if (typeof v === "number") return v;
  const d = /^([+-]?)(\d*)d(\d+)(?:([+-])(\d+))?$/i.exec(v.replace(/\s/g, ""));
  if (!d) return 0;
  const avg = (Number(d[2] || 1) * (Number(d[3]) + 1)) / 2 + (d[4] ? Number(`${d[4]}${d[5]}`) : 0);
  return d[1] === "-" ? -avg : avg;
}

/**
 * Effects of one stacking group don't add up: of what they give one roll (`key`), only the biggest bonus and the biggest
 * penalty count. `keep(i)`: whether the i-th change counts.
 */
function grouped(changes: { group?: string; key: string; value: EffectValue }[]): (i: number) => boolean {
  const best = new Map<string, number>();
  changes.forEach((c, i) => {
    if (!c.group) return;
    const k = `${c.group.toLowerCase()}|${c.key}|${adds(c.value) ? "+" : "-"}`, had = best.get(k);
    if (had === undefined || Math.abs(worth(c.value)) > Math.abs(worth(changes[had].value))) best.set(k, i);
  });
  return i => { const c = changes[i]; return !c.group || best.get(`${c.group.toLowerCase()}|${c.key}|${adds(c.value) ? "+" : "-"}`) === i; };
}

/**
 * `names`: every name the roll goes by (a damage roll's is said differently in each language). Each effect counts once,
 * however often it's on the token; of effects in one group (System -> Effects), only the biggest bonus and penalty.
 */
export function effectBonus(onToken: { name: string; vars?: Vars; texts?: Texts }[], made: TableEffect[], names: string[]): Bonus {
  const these = new Set(names.map(n => n.trim().toLowerCase()));
  const book = new Map(made.map(e => [e.name.toLowerCase(), e]));
  const seen = new Set<string>(), all: { e: TableEffect; group?: string; key: string; value: EffectValue }[] = [];
  for (const { name, vars, texts } of onToken) {
    const key = name.trim().toLowerCase(), e = textsIn(book.get(key), texts);   // "RD %Elemento": RD fogo
    if (!e || seen.has(key)) continue;
    seen.add(key);
    // a formula ("+%CHA"): with the values of whoever put it on, as they were then
    for (const m of e.mods) if (!m.type && these.has(m.rollable.trim().toLowerCase())) all.push({ e, group: e.group, key: "", value: resolveValue(m.value, vars) });
  }
  const keep = grouped(all), counted = all.filter((_, i) => keep(i));
  const from: Bonus["from"] = [], dice: string[] = [];
  let bonus = 0;
  for (const e of new Set(counted.map(c => c.e))) {
    const mine = counted.filter(c => c.e === e);
    const n = mine.reduce((sum, m) => sum + (typeof m.value === "number" ? m.value : 0), 0);
    const d = mine.flatMap(m => (typeof m.value === "string" ? [m.value] : []));
    bonus += n;
    dice.push(...d.map(valueText));
    if (n) from.push({ name: e.name, value: n });
    for (const x of d) from.push({ name: e.name, value: x });
  }
  return { bonus, dice, from };
}

/** Damage an effect adds to its bearer's attacks, apart from the attack's own: its dice, its type, and the effect's name. */
export type ExtraDamage = { dice: string; type: string; name: string };
/** What the effects on a token add to an attack as damage of their own ("+1d6 Fire"); `names` as in effectBonus. Of one stacking
 *  group, only the biggest of each type. */
export function effectDamage(onToken: { name: string; vars?: Vars; texts?: Texts }[], made: TableEffect[], names: string[]): ExtraDamage[] {
  const these = new Set(names.map(n => n.trim().toLowerCase())), book = new Map(made.map(e => [e.name.toLowerCase(), e])), seen = new Set<string>();
  const all: { name: string; type: string; group?: string; key: string; value: EffectValue }[] = [];
  for (const { name, vars, texts } of onToken) {
    const key = name.trim().toLowerCase(), e = textsIn(book.get(key), texts);
    if (!e || seen.has(key)) continue;
    seen.add(key);
    for (const m of e.mods) {
      const value = m.type && these.has(m.rollable.trim().toLowerCase()) ? resolveValue(m.value, vars) : 0;
      if (value && adds(value)) all.push({ name: e.name, type: m.type!, group: e.group, key: m.type!.toLowerCase(), value });
    }
  }
  const keep = grouped(all);
  return all.filter((_, i) => keep(i)).map(({ name, type, value }) => ({ name, type, dice: String(value).replace(/^\+/, "") }));
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** "1d20+7" with 2 more: "1d20+9"; "2d6" with -1: "2d6-1"; "+3" with -5: "-2". The bonus joins the number the roll ends with.
 *  Against a number, it's what changes: "1d100<=45" is "<=47", "5d10>=8" is 7 dice. */
export function withBonus(roll: string, n: number): string {
  if (!n || !roll.trim()) return roll;
  const r = roll.trim(), alone = /^([+-]?)\s*(\d+)$/.exec(r);
  if (alone) { const v = Number(`${alone[1]}${alone[2]}`) + n; return alone[1] ? signed(v) : String(v); }   // "45" is a number to be under
  const goal = goalIn(r);
  if (goal?.op === "<=") return `${r.replace(/\s*<=?\s*\d+$/, "")}<=${Math.max(0, goal.value + n)}`;
  if (goal) return r.replace(/^\d*/, d => String(Math.max(1, Number(d || 1) + n)));
  const end = /\s*([+-])\s*(\d+)$/.exec(r);
  if (!end || /d\s*$/i.test(r.slice(0, end.index))) return `${r}${signed(n)}`;
  const total = Number(`${end[1]}${end[2]}`) + n;
  return r.slice(0, end.index) + (total ? signed(total) : "");
}

/** "Blessed +2, Slowed −1": what a roll's label tells of it. */
export const bonusText = ({ from }: Bonus) => from.map(f => `${f.name} ${valueText(f.value).replace(/^-/, "−")}`).join(", ");

/** The roll with the effects' numbers and dice: "1d20+7" with +2 and +1d4 is "1d20+9+1d4". Dice don't join a roll against a number. */
export const withEffectsRoll = (roll: string, b: Pick<Bonus, "bonus" | "dice">) =>
  !roll.trim() ? roll : `${withBonus(roll, b.bonus)}${goalIn(roll) ? "" : b.dice.join("")}`;

/**
 * What the effects on a token do to its sheet's entries (json.ts liveSheet): a number one adds to a name (dice join the roll only,
 * when it's rolled), and what one gives a resource while it lasts to the entry of that name (a bar's max; with "both", its now too).
 * `skip`: names that are every roll of a kind ("Attack rolls"), not an entry.
 */
export function sheetFx(onToken: { name: string; vars?: Vars; texts?: Texts; gave?: Record<string, number> }[], made: TableEffect[], resources: Resource[], skip: string[] = []): SheetFx[] {
  const book = new Map(made.map(e => [e.name.toLowerCase(), e])), seen = new Set<string>(), out: SheetFx[] = [];
  const skipped = new Set(skip.map(n => n.trim().toLowerCase()));
  const mods: { ref: string; name: string; group?: string; key: string; value: number }[] = [];
  for (const { name, vars, texts, gave } of onToken) {
    const key = name.trim().toLowerCase(), e = textsIn(book.get(key), texts);
    if (!e || seen.has(key)) continue;
    seen.add(key);
    for (const m of e.mods) {
      const v = resolveValue(m.value, vars), ref = m.rollable.trim().toLowerCase();
      if (!m.type && typeof v === "number" && v && !skipped.has(ref)) mods.push({ ref: m.rollable, name: e.name, group: e.group, key: ref, value: v });
    }
    for (const [id, n] of Object.entries(gave ?? {})) {
      const r = resources.find(x => String(x.id) === id);
      if (!r || !n) continue;
      if (r.kind !== "bar") { out.push({ ref: r.name, part: "value", name: e.name, n }); continue; }
      out.push({ ref: r.name, part: "max", name: e.name, n });
      if (e.res?.some(x => x.resource.toLowerCase() === r.name.toLowerCase() && x.part === "both")) out.push({ ref: r.name, part: "value", name: e.name, n });
    }
  }
  // of one group's effects, only the biggest bonus and penalty to each entry
  const keep = grouped(mods);
  return [...mods.flatMap((m, i) => (keep(i) ? [{ ref: m.ref, part: "value" as const, name: m.name, n: m.value }] : [])), ...out];
}
