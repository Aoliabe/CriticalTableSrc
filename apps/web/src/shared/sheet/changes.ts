// changes.ts — what a power changes in the numbers of its own sheet while it counts (Passive.changes, action.ts): "+2 to Strength",
// "Dexterity is 19", "+1d6 damage with every attack", as many as it takes (a wild shape). The sheet's numbers stay as they're
// written: json.ts works the changes out on the sheet as it's played (liveSheet), with those of the token's effects.
import { valueText } from "@criticaltable/shared";
import { withBonus, worth } from "../effectMods";
import { FormulaError, calc, fixedOf, nameKey, num, sumHasDice, sumText, type FormulaWhy } from "./formula";
import type { JsonEntry, SheetFx } from "./json";

/** The part of an entry a change goes to; not said, the one that holds its number (`partFor`). */
export const CHANGE_PARTS = ["value", "max", "roll", "damage"] as const;
export type ChangePart = (typeof CHANGE_PARTS)[number];

/**
 * One change: `to` names an entry, several by commas, a section (all its entries), or a field of the power itself ("%Attribute":
 * the one chosen there). It adds (`"+2"`, `"=floor(%Level/2)"`, `"1d6"` to a roll or damage) or sets (`19`, `"=max(%Int,19)"`: the
 * entry's own name in its change is its number before it).
 */
export type PassiveChange = { to: string; add?: string | number; set?: string | number; part?: ChangePart };
/** A change that couldn't be made: kept on the power, so that whoever wrote it sees why. */
export type ChangeWrong = { to: string; why: FormulaWhy; ref?: string };
export const MAX_CHANGES = 40;

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" && isFinite(v) ? String(v) : "");
/**
 * Changes as they're typed, a line each: "Strength +2", "Dexterity = 19", "HP (max) +10", "Attacks (damage) +1d6". The name goes
 * to the first "=" or sign that touches its number (a "Fight - Sword" keeps its dash).
 */
export function readChanges(lines: string): { to: string; add?: string; set?: string; part?: string }[] {
  return lines.split(/\r?\n/).flatMap(line => {
    const set = /^([^=<>]+?)\s*=\s*(\S.*)$/.exec(line.trim()), tight = /^(.+?)\s+([+-]\S.*)$/.exec(line.trim()), loose = /^(.+)\s+([+-]\s.*)$/.exec(line.trim());
    const add = tight ?? (set ? null : loose), m = set && (!add || set[1]!.length <= add[1]!.length) ? set : add;
    if (!m) return [];
    const part = /^(.*\S)\s*\((\w+)\)$/.exec(m[1]!), known = part && CHANGE_PARTS.find(p => p === part[2]!.toLowerCase());
    return [{ to: known ? part[1]! : m[1]!, ...(m === set ? { set: m[2]! } : { add: m[2]! }), ...(known ? { part: known } : {}) }];
  });
}

/** The changes as written, a list or typed lines; one that names nothing or changes nothing is left out. One alone needs no list. */
export function cleanChanges(raw: unknown): PassiveChange[] {
  if (typeof raw === "string") raw = readChanges(raw);
  const out: PassiveChange[] = [];
  for (const c of (Array.isArray(raw) ? raw : raw && typeof raw === "object" ? [raw] : []).slice(0, MAX_CHANGES) as Record<string, unknown>[]) {
    if (!c || typeof c !== "object") continue;
    const to = text(c.to, 200), set = text(c.set, 300), add = set ? "" : text(c.add, 300);
    if (!to || (!set && !add)) continue;
    const part = CHANGE_PARTS.find(p => p === c.part);
    out.push({ to, ...(set ? { set: num(set) ?? set } : { add }), ...(part ? { part } : {}) });
  }
  return out;
}
/** "Strength +2", "Dexterity = 19": a change as it's told and typed (`readChanges`). */
export function changeText(c: PassiveChange) {
  const to = c.part ? `${c.to} (${c.part})` : c.to, n = String(c.set ?? c.add).replace(/^\s*=\s*/, "").trim();
  return c.set !== undefined ? `${to} = ${n}` : `${to} ${/^[+-]/.test(n) ? n : `+${n}`}`;
}
export const changesText = (all: readonly PassiveChange[] | undefined) => (all ?? []).map(changeText).join("\n");

/** The entries a change goes to. `own` is a field of the power, by name; none is an unknown name. `missed` gets the names of a list ("A, B") that aren't there. */
export function targetsOf(to: string, from: JsonEntry, at: { find: (ref: string) => JsonEntry | undefined; section: (title: string) => JsonEntry[] | undefined; own: (name: string) => string },
  missed: string[] = []): JsonEntry[] {
  const mine = /^%(?:\{([^}]*)\}|"([^"]*)"|([^]+))$/.exec(to.trim());
  const name = mine ? at.own((mine[1] ?? mine[2] ?? mine[3]!).trim()).replace(/^%/, "") : to;
  if (!name.trim()) return [];
  const e = at.find(name);
  if (e) return [e];
  const all = at.section(name);
  if (all) return all.filter(x => x !== from);
  const many = name.split(",").map(x => x.trim()).filter(Boolean);
  if (many.length < 2) return [];
  const each = many.map(n => targetsOf(n, from, at));
  each.forEach((x, i) => { if (!x.length) missed.push(many[i]!); });
  return [...new Set(each.flat())];
}

/** Where a change goes when it doesn't say: an attack's roll, a bar's max, else the value, else the roll. */
export const partFor = (e: JsonEntry): ChangePart =>
  e.kind === "attack" && e.roll ? "roll" : e.max !== undefined ? "max" : e.value !== undefined && e.value !== "" ? "value" : e.roll ? "roll" : "value";

/** A power's change to `e`, worked out: `look` finds the names in it. */
export function workChange(c: PassiveChange, from: string, e: JsonEntry, look: (ref: string) => number, group?: string): SheetFx {
  const only = !!e.roll && (e.value === undefined || e.value === ""), part = c.part && !(c.part === "value" && only) ? c.part : partFor(e), base = { ref: e.label, part, name: from, passive: true as const, ...(group ? { group } : {}), ...(c.part ? {} : { free: true as const }) };
  const written = String(c.set ?? c.add).replace(/^\s*=/, ""), dice = part === "roll" || part === "damage", words = part === "value" && !!e.value && num(e.value) === undefined;
  // a text ("Medium", "9m") can only be set, and to anything
  if (words && c.set !== undefined && typeof c.set !== "number" && !String(c.set).trim().startsWith("=")) return { ...base, n: 0, set: true, text: String(c.set) };
  if (words && c.set === undefined) throw new FormulaError("number", e.label);
  const s = calc(written, look);
  if (sumHasDice(s)) {
    if (!dice) throw new FormulaError("dice", e.label);
    return { ...base, n: 0, text: sumText(s), ...(c.set !== undefined ? { set: true as const } : {}) };
  }
  return { ...base, n: Math.round(s.k * 100) / 100, ...(c.set !== undefined ? { set: true as const } : {}) };
}

/** The slot a change shares with others: an effect on a name that has only a roll joins the roll. */
const slot = (e: JsonEntry, f: SheetFx) => (f.part === "value" && num(e.value) === undefined && e.roll ? "roll" : f.part);
/**
 * Of one stacking group only the biggest bonus and the biggest penalty count, among a sheet's powers and the token's effects:
 * the powers' that count, each with what it gives beyond the group's effect (which is added apart, or when it's rolled).
 */
export function countedChanges(e: JsonEntry, given: SheetFx[], effects: SheetFx[]): SheetFx[] {
  const worthOf = (f: SheetFx) => (f.text ? worth(f.text) : f.n), key = (f: SheetFx) => `${f.group!.toLowerCase()}|${slot(e, f)}|${worthOf(f) < 0 ? "-" : "+"}`;
  const best = new Map<string, SheetFx>(), theirs = new Map<string, number>();
  for (const f of given) if (f.group && !f.set && (!best.has(key(f)) || Math.abs(worthOf(f)) > Math.abs(worthOf(best.get(key(f))!)))) best.set(key(f), f);
  for (const f of effects) if (f.group && !f.set) theirs.set(key(f), Math.max(theirs.get(key(f)) ?? 0, Math.abs(f.n)));
  return given.flatMap(f => {
    if (!f.group || f.set) return [f];
    if (best.get(key(f)) !== f) return [];
    const had = theirs.get(key(f)) ?? 0;
    if (!had) return [f];
    if (Math.abs(worthOf(f)) <= had) return [];
    return f.text ? [f] : [{ ...f, n: f.n - Math.sign(f.n) * had }];
  });
}

const round = (n: number) => Math.round(n * 100) / 100;
/** One change made on an entry: its number, or the roll it's part of (whose dice stay as they are). */
export function makeChange(e: JsonEntry, f: SheetFx) {
  if (f.part === "roll" || f.part === "damage") {
    const was = e[f.part] ?? "";
    if (f.text) e[f.part] = f.set || !was ? f.text : `${was}${valueText(f.text)}`;
    else e[f.part] = !was ? valueText(f.n) : withBonus(was, f.set ? f.n - fixedOf(was) : f.n);
    return;
  }
  if (f.part === "max") {
    if (e.max === undefined && !f.set) return;
    e.max = Math.max(0, (f.passive ? Math.round : round)(f.set ? f.n : e.max! + f.n));
    return;
  }
  if (f.text) { e.value = f.text; return; }
  const was = num(e.value);
  if (was === undefined && e.value !== undefined && e.value !== "" && !f.set) return;
  if (was === undefined && e.roll && !f.passive) {                       // a name with only a roll: what an effect sets it to
    if (f.set) e.roll = withBonus(e.roll, f.n - fixedOf(e.roll));
    return;
  }
  // a roll that is the number itself ("Strength 3, +3") goes with it
  if ((f.free || f.set) && e.roll && was !== undefined && fixedOf(e.roll) === was) e.roll = withBonus(e.roll, f.set ? f.n - was : f.n);
  e.value = round(f.set ? f.n : (was ?? 0) + f.n);
}

/** The power's own field or column by name, as it's written (what "%Attribute" chose). */
export const ownText = (e: JsonEntry, name: string): string => {
  const of = (all?: Record<string, unknown>) => { const k = Object.keys(all ?? {}).find(x => nameKey(x) === nameKey(name) || nameKey(x, true) === nameKey(name, true)); return k === undefined ? undefined : all![k]; };
  const v = of(e.action?.fields) ?? of(e.cells);
  return typeof v === "string" || typeof v === "number" ? String(v) : "";
};
