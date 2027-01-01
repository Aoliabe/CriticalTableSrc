// effectResources.ts — what an effect does to its bearer's resources (Game master panel -> System -> Effects).
// "while": given when it's put on and taken back when it ends (a shield as temporary HP, +2 Defense, +10 max HP).
// "turn": at the end of each of its bearer's turns (a healing aura, mana coming back, poison).
// Plain values only: the server puts them on tokens, and the tests try them here.
import type { Effect } from "./fight";
import type { Resource, ResourceValue } from "./tokens";
import { textsIn, type Texts } from "./effectTexts";
import { mathOf, mathRefs } from "./formula";

export const EFFECT_RES_WHEN = ["while", "turn"] as const;
export type EffectResWhen = (typeof EFFECT_RES_WHEN)[number];
/**
 * Which part of a bar it changes: what it has now, its most, or both. None (as before): "while" grows both (a shield),
 * "turn" changes what it has. "now" on a "while" effect is given once when it's put on (a heal) and isn't taken back.
 */
export const EFFECT_RES_PART = ["now", "max", "both"] as const;
export type EffectResPart = (typeof EFFECT_RES_PART)[number];
/** A resource an effect changes, by the resource's name (so a saved system file works at another table). */
export type EffectRes = { resource: string; value: EffectValue; when: EffectResWhen; part?: EffectResPart;
  /** what it takes each turn is damage of this type or element: the bearer's rules and the damage order count (targets.ts turnDamage) */ type?: string };
/** The part of a bar it changes, also for those saved before it could be picked. */
export const partOf = (m: Pick<EffectRes, "when" | "part">): EffectResPart => m.part ?? (m.when === "while" ? "both" : "now");
export const EFFECT_RES = { count: 8, value: 9999, type: 40 } as const;

/**
 * What an effect adds or takes: a number (+2, -1; to a resource up to 2 decimals, -1.5) or dice ("1d4", "-1d6+1"), rolled when it acts; or a formula with the
 * caster's values ("5+%CHA", "1d4+%Strength", "-%{Armor class}"), worked out once, when it's put on.
 */
export type EffectValue = number | string;
const EFFECT_DICE = /^([+-]?)(\d{0,2})d(\d{1,3})(?:([+-])(\d{1,3}))?$/i;
/** Up to 2 decimals: 7.5 m, and none of 0.1 + 0.2's dust. */
const cents = (n: number) => Math.round(n * 100) / 100 + 0;
/** A number within ±max that isn't 0, dice as above, or a formula; anything else: null. Whole, unless it's of a resource (`decimals`). */
export function cleanEffectValue(raw: unknown, max: number, decimals = false): EffectValue | null {
  if (typeof raw === "string" && raw.includes("%")) return cleanFormula(raw);
  if (typeof raw === "string") {
    const s = raw.replace(/\s/g, "").toLowerCase();
    const d = EFFECT_DICE.exec(s);
    if (d && Number(d[3]) > 0 && (d[2] === "" || Number(d[2]) > 0)) return s.replace(/^\+/, "");
    if (!(decimals ? /^[+-]?\d+([.,]\d+)?$/ : /^[+-]?\d+$/).test(s)) return null;
    raw = s.replace(",", ".");
  }
  const n = decimals ? cents(Number(raw)) : Math.trunc(Number(raw));
  return Number.isFinite(n) && n !== 0 && raw !== "" && raw !== null && typeof raw !== "boolean" ? Math.max(-max, Math.min(max, n)) : null;
}
// ---------------------------------------------------------------- formulas: the caster's values, by name
/** One term of a formula: a number, dice, or a value of the caster's (a resource, or a sheet roll's fixed part); a number or a
 *  value may be times or over others ("%Imagens*2", "%Nível/2": over rounds down). */
type Factor = { div: boolean; n?: number; ref?: string };
type Term = { minus: boolean; n?: number; dice?: { n: number; s: number }; ref?: string; by?: Factor[] };
export const FORMULA = { terms: 8, ref: 40, text: 120, factors: 2 } as const;
const TERM = /\s*([+-])?\s*(?:(\d{0,2})d(\d{1,3})(?![\p{L}\p{N}_])|(\d{1,4}(?:[.,]\d{1,2})?)(?![\p{L}\p{N}_])|%\{\s*([^{}%]{1,40}?)\s*\}|%([\p{L}\p{N}_]{1,40}))\s*/iuy;
const FACTOR = /\s*([*/])\s*(?:(\d{1,4}(?:[.,]\d{1,2})?)(?![\p{L}\p{N}_])|%\{\s*([^{}%]{1,40}?)\s*\}|%([\p{L}\p{N}_]{1,40}))\s*/iuy;

const written = (n: string) => Number(n.replace(",", "."));
function termsOf(raw: string): Term[] | null {
  if (raw.length > FORMULA.text) return null;
  const out: Term[] = [];
  TERM.lastIndex = 0;
  while (TERM.lastIndex < raw.length) {
    const at = TERM.lastIndex, m = TERM.exec(raw);
    if (!m || (out.length && !m[1]) || TERM.lastIndex === at || out.length >= FORMULA.terms) return null;
    const minus = m[1] === "-";
    if (m[3]) { if (Number(m[3]) < 1 || m[2] === "0" || m[2] === "00") return null; out.push({ minus, dice: { n: Number(m[2]) || 1, s: Number(m[3]) } }); continue; }
    const t: Term = m[4] ? { minus, n: written(m[4]) } : { minus, ref: (m[5] ?? m[6])!.replace(/\s+/g, " ") };
    // times or over: "*2", "/%Nível"
    for (FACTOR.lastIndex = TERM.lastIndex; FACTOR.lastIndex < raw.length;) {
      const f = FACTOR.exec(raw);
      if (!f) break;
      if ((t.by ??= []).length >= FORMULA.factors) return null;
      t.by.push({ div: f[1] === "/", ...(f[2] ? { n: written(f[2]) } : { ref: (f[3] ?? f[4])!.replace(/\s+/g, " ") }) });
      TERM.lastIndex = FACTOR.lastIndex;
    }
    out.push(t);
  }
  return out.length && out.filter(t => t.dice).length <= 1 ? out : null;
}
/** How a value is called in a formula: %CHA, or %{Armor class} with spaces. */
export const refText = (name: string) => (/^[\p{L}\p{N}_]+$/u.test(name) ? `%${name}` : `%{${name}}`);
const termRefs = (t: Term) => [...(t.ref ? [t.ref] : []), ...(t.by ?? []).flatMap(f => (f.ref ? [f.ref] : []))];
/** A formula as it's kept: "5+%CHA", "-%{Armor class}", "%Imagens*2"; null when it isn't one (no value of the caster's in it). */
export function cleanFormula(raw: string): string | null {
  const terms = termsOf(raw);
  if (!terms?.some(t => termRefs(t).length)) return null;
  const one = (x: { n?: number; ref?: string }) => (x.ref ? refText(x.ref) : String(x.n));
  return terms.map((t, i) => `${t.minus ? "-" : i ? "+" : ""}${t.dice ? `${t.dice.n}d${t.dice.s}` : one(t)}${(t.by ?? []).map(f => `${f.div ? "/" : "*"}${one(f)}`).join("")}`).join("");
}
export const isFormula = (v: EffectValue | null | undefined): v is string => typeof v === "string" && v.includes("%");
/** The caster's values a formula asks for, as written ("CHA", "Armor class"). */
export const refsOf = (v: EffectValue | null | undefined): string[] => (isFormula(v) ? (termsOf(v) ?? []).flatMap(termRefs) : []);
/** The caster's values, by name in lower case. */
export type Vars = Record<string, number>;
export const varKey = (name: string) => name.trim().replace(/\s+/g, " ").normalize("NFC").toLowerCase();

/**
 * A formula with the caster's values: a number, or dice with what's added ("1d4+9"). A value the caster hasn't counts 0.
 * Anything else is itself. Whole, unless it's of a resource (`decimals`).
 */
export function resolveValue(v: EffectValue, vars: Vars | undefined, decimals = false): EffectValue {
  const max = EFFECT_RES.value;
  if (!isFormula(v)) return v;
  let k = 0, dice: Term["dice"], minus = false;
  const of = (x: { n?: number; ref?: string }) => (x.ref ? vars?.[varKey(x.ref)] ?? 0 : x.n ?? 0);
  for (const t of termsOf(v) ?? []) {
    let n = of(t);
    for (const f of t.by ?? []) { const d = of(f); n = f.div ? (d ? Math.floor(n / d) : 0) : n * d; }
    if (t.dice) { dice = t.dice; minus = t.minus; } else k += t.minus ? -n : n;
  }
  k = Math.max(-max, Math.min(max, dice || !decimals ? Math.trunc(cents(k)) : cents(k)));
  if (!dice) return k;
  const plus = Math.max(-999, Math.min(999, minus ? -k : k));         // "-1d6+2" is -(1d6+2): the rest goes in with the dice
  return `${minus ? "-" : ""}${dice.n}d${dice.s}${plus ? (plus > 0 ? `+${plus}` : `${plus}`) : ""}`;
}
/** "+5+%CHA = +9", or the value alone when it isn't a formula. */
export const resolvedText = (v: EffectValue, vars: Vars | undefined, decimals = false) => (isFormula(v) ? `${valueText(v)} = ${valueText(resolveValue(v, vars, decimals))}` : valueText(v));
/** A sheet roll's fixed part: "1d20+5" is 5, "+3" is 3, "2d6" is 0. */
export function fixedPart(roll: string): number {
  const s = roll.replace(/\s/g, "").replace(/[+-]?\d*d\d+/gi, "");
  return (s.match(/[+-]?\d+/g) ?? []).reduce((sum, n) => sum + Number(n), 0);
}
/** Every value of a master's effect that may be a formula: what it adds to rolls, and to resources; and its number parameters (its rules may read them). */
export const formulasOf = (made: { mods?: { value: EffectValue }[]; res?: EffectRes[]; count?: string; on?: { if?: string; save?: { dc?: string } }[]; params?: { name: string; text?: string }[] } | undefined): EffectValue[] =>
  [...(made?.mods ?? []), ...(made?.res ?? [])].map(m => m.value)
    .concat([made?.count, ...(made?.on ?? []).flatMap(x => [x.if, ...savesOwn(x.save, made?.params)]), ...(made?.params ?? []).filter(p => p.text === undefined).map(p => p.name)].flatMap(n => (n ? [refText(n)] : [])));        // its count, and what its triggers ask
/** The names in a trigger's save DC that are the effect's own parameters: the others are read on its bearer as it's asked. */
const savesOwn = (save: { dc?: string } | undefined, params: { name: string }[] | undefined) =>
  (save?.dc ? mathRefs(save.dc) : []).filter(n => params?.some(p => varKey(p.name) === varKey(n)));
/** A number something is set to: "19", not "+19". */
export const setText = (v: EffectValue) => valueText(v).replace(/^\+/, "");
/** What a master's effect's formulas came to, with the caster's values: "+5+%CHA = +9 HP each turn". */
export const formulasText = (made: { mods?: { rollable: string; value: EffectValue; type?: string; set?: true }[]; res?: EffectRes[] } | undefined, vars: Vars | undefined) => [
  ...(made?.mods ?? []).filter(m => isFormula(m.value)).map(m => m.set ? `${m.rollable} = ${setText(resolveValue(m.value, vars))}` : `${resolvedText(m.value, vars)}${m.type ? ` ${m.type}` : ""} ${m.rollable}`),
  ...(made?.res ?? []).filter(m => isFormula(m.value)).map(m => `${resolvedText(m.value, vars, true)} ${m.resource}${m.type ? ` (${m.type})` : ""}${m.when === "turn" ? " each turn" : ""}`),
].join(", ");
/** The caster's values the formulas ask for, cleaned: numbers within ±max (up to 2 decimals), only those asked. */
export function cleanVars(raw: unknown, wanted: readonly string[], max = EFFECT_RES.value): Vars | undefined {
  const keys = new Set(wanted.map(varKey)), out: Vars = {};
  if (!raw || typeof raw !== "object") return undefined;
  for (const [name, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = varKey(name), n = cents(Number(v));
    if (keys.has(key) && typeof v === "number" && Number.isFinite(n)) out[key] = Math.max(-max, Math.min(max, n));
  }
  return Object.keys(out).length ? out : undefined;
}

/** The caster's values with each of the effects' parameters that none gave at its default (Bênção: %Bônus 1). A count is whole. */
export function withParams(vars: Vars | undefined, made: readonly ({ count?: string; params?: { name: string; default?: number }[] } | undefined)[]): Vars | undefined {
  let out = vars;
  for (const p of made.flatMap(m => m?.params ?? [])) {
    const k = varKey(p.name);
    if (p.default !== undefined && out?.[k] === undefined) out = { ...out, [k]: p.default };
  }
  for (const m of made) {
    const k = m?.count && varKey(m.count), n = k ? out?.[k] : undefined;
    if (k && n !== undefined && !Number.isInteger(n)) out = { ...out, [k]: Math.trunc(n) };
  }
  return out && Object.keys(out).length ? out : undefined;
}

/** Rolls dice values (each time it's asked); a number is itself; a formula, with the caster's values. `seen`: told what the dice
 *  showed, "2d6 (3, 4) + 1 = 8" (without the value's sign). */
export function rollValue(v: EffectValue, random: () => number = Math.random, vars?: Vars, seen?: (dice: string) => void): number {
  v = resolveValue(v, vars, true);
  if (typeof v === "number") return v;
  const d = EFFECT_DICE.exec(v);
  if (!d) return 0;
  const shown = Array.from({ length: Number(d[2]) || 1 }, () => 1 + Math.floor(random() * Number(d[3])));
  const sum = shown.reduce((n, x) => n + x, 0) + (d[4] ? Number(`${d[4]}${d[5]}`) : 0);
  seen?.(`${shown.length}d${d[3]} (${shown.slice(0, 20).join(", ")}${shown.length > 20 ? "…" : ""})${d[4] ? ` ${d[4]} ${d[5]}` : ""} = ${sum}`);
  return d[1] === "-" ? -sum : sum;
}
/** Adds rather than takes (a shield gives): +2, 1d4. */
export const adds = (v: EffectValue) => (typeof v === "number" ? v > 0 : !v.startsWith("-"));
/**
 * What a value gives or takes of what a bar has, once or on a turn: the first sign written says which, and it never turns into the
 * other ("-1d6-3" takes 0 at the least, "1d4-3" gives 0). What lasts (a bonus, a bar's most) goes by its number alone: it may cross.
 */
export function rollSided(v: EffectValue, random?: () => number, vars?: Vars, seen?: (dice: string) => void): number {
  const n = rollValue(v, random, vars, seen);
  return (adds(v) ? Math.max(0, n) : Math.min(0, n)) || 0;
}
/** The least and the most a value may take (of a loss) or give, as `rollSided` counts it: "-1d6+3" is 4 to 9. Dice only: a
 *  formula is known once its caster is. */
export function sidedRange(v: EffectValue): { least: number; most: number } | null {
  if (typeof v !== "string" || isFormula(v) || !/d/i.test(v)) return null;
  const a = Math.abs(rollSided(v, () => 0)), b = Math.abs(rollSided(v, () => 1 - 1e-9));
  return { least: Math.min(a, b), most: Math.max(a, b) };
}
/** "+2", "-1", "+1d4", "-1d6" */
export const valueText = (v: EffectValue) => (typeof v === "number" ? (v > 0 ? `+${v}` : `${v}`) : /^-/.test(v) ? v : `+${v}`);

/** Durations that aren't counted in turns: until the fight ends, or until the token leaves the scene. */
export const EFFECT_UNTIL = ["fight", "scene"] as const;
export type EffectUntil = (typeof EFFECT_UNTIL)[number];
export const isUntil = (v: unknown): v is EffectUntil => (EFFECT_UNTIL as readonly unknown[]).includes(v);

type Res = Record<string, ResourceValue>;
type Kinds = Pick<Resource, "id" | "name" | "kind">[];

/** The resource changes of an effect, within limits: a known way, a value that isn't 0, each resource and way once. */
export function cleanEffectRes(raw: unknown, nameMax: number): EffectRes[] {
  const out: EffectRes[] = [];
  for (const r of Array.isArray(raw) ? raw : []) {
    const resource = typeof r?.resource === "string" ? r.resource.replace(/\s+/g, " ").trim().slice(0, nameMax) : "";
    const value = cleanEffectValue(r?.value, EFFECT_RES.value, true), when: EffectResWhen = r?.when === "turn" ? "turn" : "while";
    const part = (EFFECT_RES_PART as readonly unknown[]).includes(r?.part) ? (r.part as EffectResPart) : undefined;
    if (!resource || value === null || out.length >= EFFECT_RES.count) continue;
    if (out.some(x => x.when === when && x.part === part && x.resource.toLowerCase() === resource.toLowerCase())) continue;
    // only what it takes from what the bearer has is damage
    const type = typeof r?.type === "string" && partOf({ when, part }) === "now" && when === "turn" && !adds(value) ? r.type.replace(/\s+/g, " ").trim().slice(0, EFFECT_RES.type).trim() : "";
    out.push({ resource, value, when, ...(part ? { part } : {}), ...(type ? { type } : {}) });
  }
  return out;
}

/** A bar's most changes before what it has, so what it has may fill what was just added (a shield on an empty bar). */
const maxFirst = (mods: EffectRes[] | undefined) => [...(mods ?? [])].sort((a, b) => Number(partOf(a) === "now") - Number(partOf(b) === "now"));
const find = (all: Kinds, name: string) => all.find(r => r.name.toLowerCase() === name.toLowerCase());
const num = (n: number | null | undefined) => (typeof n === "number" && Number.isFinite(n) ? n : 0);

/**
 * Gives what an effect gives while it lasts. A bar grows (its most and what it has: a shield of 10 on an empty Temp HP is 10/10);
 * a value goes up or down. Returns the resources changed and what was given, by resource id, to take back later; `took`: what a
 * penalty (Defense -5) really took from what a bar had, which comes back too.
 */
export function give(res: Res, mods: EffectRes[] | undefined, all: Kinds, random?: () => number, vars?: Vars, once?: SheetChange): { res: Res; gave: Record<string, number>; took: Record<string, number> } {
  const out = { ...res }, gave: Record<string, number> = {}, took: Record<string, number> = {};
  for (const mod of maxFirst(mods)) {
    const r = mod.when === "while" ? find(all, mod.resource) : undefined;
    if (!r) continue;
    const id = String(r.id), was = out[id] ?? { v: null, m: null }, part = partOf(mod);
    const m = { value: (r.kind === "bar" && part === "now" ? rollSided : rollValue)(mod.value, random, vars) };   // dice: rolled once, when it's put on
    if (!m.value) continue;
    if (r.kind === "bar" && part === "now") {                         // a heal: given once, not taken back
      out[id] = { ...was, v: cents(Math.max(0, was.m === null ? num(was.v) + m.value : Math.min(num(was.m), num(was.v) + m.value))) };
      if (once) addTo(once, id, "v", num(out[id]!.v) - num(was.v));
      continue;
    }
    if (r.kind === "bar") {
      const max = cents(Math.max(0, num(was.m) + m.value)), v = cents(Math.max(Math.min(0, num(was.v)), Math.min(max, num(was.v) + (part === "both" ? m.value : 0))));
      out[id] = { m: max, v };
      if (part === "both" && v < num(was.v)) took[id] = cents((took[id] ?? 0) + num(was.v) - v);
      if (max !== num(was.m)) gave[id] = cents((gave[id] ?? 0) + max - num(was.m));          // a bar of 3 can't lose 5
      continue;
    }
    out[id] = { ...was, v: cents(num(was.v) + m.value) };
    gave[id] = cents((gave[id] ?? 0) + m.value);
  }
  return { res: out, gave, took };
}

/** Takes back what an effect gave. A bar loses its most, and what it has only down to that (what was used up stays used); what a
 *  penalty took from it comes back. */
export function takeBack(res: Res, { gave, took }: Pick<Effect, "gave" | "took">, all: Kinds): Res {
  const out = { ...res };
  for (const [id, n] of Object.entries(gave ?? {})) {
    const r = all.find(x => String(x.id) === id), was = out[id];
    if (!r || !was) continue;
    if (r.kind === "bar") {
      const max = cents(Math.max(0, num(was.m) - n));
      out[id] = { m: max, v: Math.min(max, cents(num(was.v) + num(took?.[id]))) };
    } else out[id] = { ...was, v: cents(num(was.v) - n) };
  }
  return out;
}

/** Damage with a type an effect deals each turn: `max`, the most its dice could; `res`, its bearer's resources by then. */
export type TurnHurt = { resource: string; amount: number; max: number; type: string; res: Res };
/**
 * What an effect does at the end of its bearer's turn: a bar stays between 0 and its most. Damage with a type goes through `hurt`
 * (targets.ts turnDamage: what each resource loses; with no floor, as a roll's). Returns what really changed, and each change to say
 * (`dice`: what its dice showed, on the first of a value's changes).
 */
export function eachTurn(res: Res, mods: EffectRes[] | undefined, all: Kinds, random?: () => number, vars?: Vars, hurt?: (d: TurnHurt) => Record<string, number>):
  { res: Res; changed: Record<string, number>; lines: { id: string; n: number; type?: string; dice?: string }[] } {
  const out = { ...res }, changed: Record<string, number> = {}, lines: { id: string; n: number; type?: string; dice?: string }[] = [];
  let dice = "";
  const say = (id: string, n: number, type?: string) => { if (n) changed[id] = cents((changed[id] ?? 0) + n); lines.push({ id, n, ...(type ? { type } : {}), ...(dice ? { dice } : {}) }); dice = ""; };
  for (const mod of maxFirst(mods)) {
    const r = mod.when === "turn" ? find(all, mod.resource) : undefined;
    if (!r) continue;
    const id = String(r.id), was = out[id] ?? { v: null, m: null }, from = num(was.v), part = r.kind === "bar" ? partOf(mod) : "now";
    const sided = r.kind === "bar" && part === "now", m = { value: ((dice = ""), (sided ? rollSided : rollValue)(mod.value, random, vars, d => { dice = d; })) };   // dice: rolled each turn
    if (sided && !m.value) { if (was.v !== null || was.m !== null) say(id, 0, mod.type); continue; }      // it came to nothing: said, as damage all resisted is
    if (mod.type && hurt && m.value < 0 && part === "now") {
      if (was.v === null && was.m === null) continue;                 // nothing there to lose
      const loses = Object.entries(hurt({ resource: r.name, amount: -m.value, max: Math.max(-m.value, -rollSided(mod.value, () => 1 - 1e-9, vars)), type: mod.type, res: out })).filter(([, n]) => n > 0);
      for (const [k, n] of loses) { const x = out[k]!; out[k] = { ...x, v: cents((x.v ?? x.m ?? 0) - n) }; say(k, -n, mod.type); }
      if (!loses.length) say(id, 0, mod.type);                         // all of it resisted: said, so nobody wonders
      continue;
    }
    const most = part === "now" || was.m === null ? was.m : cents(Math.max(0, num(was.m) + m.value));
    const grown = part === "max" ? from : cents(from + m.value);
    const to = r.kind === "bar" ? Math.max(Math.min(0, from), most === null ? grown : Math.min(num(most), grown)) : grown;
    if (to === from && most === was.m) continue;
    out[id] = { ...was, v: to, ...(most !== was.m ? { m: most } : {}) };
    if (to !== from) say(id, cents(to - from));
  }
  return { res: out, changed, lines };
}

/** An effect that ends once what it gave is used up (a shield): all its bars are empty. Nothing given: never. */
export function usedUp(res: Res, gave: Record<string, number> | undefined, all: Kinds): boolean {
  const bars = Object.entries(gave ?? {}).filter(([id, n]) => n > 0 && all.find(x => String(x.id) === id)?.kind === "bar");
  return bars.length > 0 && bars.every(([id]) => num(res[id]?.v) <= 0);
}

/** "+5 HP each turn, +10 Temp HP"; with the caster's values, what the formulas came to. */
export function effectResText(mods: EffectRes[] | undefined, vars?: Vars): string {
  return (mods ?? []).map(m => `${valueText(vars ? resolveValue(m.value, vars, true) : m.value)} ${m.part === "max" ? "max " : ""}${m.resource}${m.type ? ` (${m.type})` : ""}${m.when === "turn" ? " each turn" : ""}`).join(", ");
}

/** `e` with what it gave its bearer. */
function withGiven(e: Effect, { gave, took }: Pick<ReturnType<typeof give>, "gave" | "took">, made: EffectMade): Effect {
  const { gave: _g, took: _t, spent: _s, ...plain } = e, any = (x: object) => Object.keys(x).length > 0;
  return { ...plain, ...(any(gave) ? { gave } : {}), ...(any(took) ? { took } : {}), ...(any(gave) && made?.spent ? { spent: true } : {}) };
}

/** A token's resources and effects, as they're being changed. */
export type Bearer = { res: Res; effects: Effect[] };
/** What the master's effect of that name changes (none: it changes no resource). */
export type EffectMade = { res?: EffectRes[]; spent?: boolean } | undefined;

/**
 * Puts `e` on: the same one again starts over (what it gave goes back first), and it gives what the master's effect gives.
 * `once`: what it gives once (a heal) is added there, for the sheet.
 */
export function putOn(b: Bearer, e: Effect, made: EffectMade, all: Kinds, once?: SheetChange): Bearer {
  made = textsIn(made, e.texts);
  const same = b.effects.filter(x => x.name.toLowerCase() === e.name.toLowerCase());
  const back = takeOff(b, x => same.includes(x), all), given = give(back.res, made?.res, all, undefined, e.vars, once);
  return { res: given.res, effects: [...back.effects, withGiven(e, given, made)] };
}

/** What putting an effect on needs of the master's effect of that name. */
export type EffectBookEntry = EffectMade & EffectCalled & { name: string; includes?: string[]; repeat?: string };
/** How others may call an effect besides its name: its tags ("Magic", "Fear"); and the names and tags its bearer is immune to. */
export type EffectCalled = { tags?: string[]; immune?: string[] };
export const EFFECT_WORDS = { tags: 8, words: 12 } as const;
/** Names or tags, each once in any case, within `max`; from a list, or words apart by commas ("Fear, Charm"). */
export function cleanWords(raw: unknown, length: number, max: number = EFFECT_WORDS.words): string[] {
  const out: string[] = [];
  for (const x of Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : []) {
    const w = typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, length).trim() : "";
    if (w && out.length < max && !out.some(y => y.toLowerCase() === w.toLowerCase())) out.push(w);
  }
  return out;
}
/** Whether an effect is called by one of these words: its name, or a tag the master's effect of that name has. */
export function calledBy(name: string, words: readonly string[] | undefined, find: (name: string) => EffectCalled | undefined): boolean {
  if (!words?.length) return false;
  const mine = [name, ...(find(name)?.tags ?? [])].map(x => x.toLowerCase());
  return words.some(w => mine.includes(w.toLowerCase()));
}
/** The effect that keeps one called `name` off a bearer (another, immune to it); none: it may go on. */
export const immuneBy = (effects: readonly Effect[] | undefined, name: string, find: (name: string) => EffectCalled | undefined): Effect | undefined =>
  (effects ?? []).find(e => e.name.toLowerCase() !== name.toLowerCase() && calledBy(name, find(e.name)?.immune, find));
/** Takes off the effects these words call, and what they brought. */
export const takeCalled = (b: Bearer, words: readonly string[] | undefined, find: (name: string) => EffectCalled | undefined, all: Kinds) =>
  takeOff(b, e => calledBy(e.name, words, find), all);
/**
 * Puts `e` on as the master's effects say: on a token that has it already it may turn into its "on repeat" effect (Shaken twice:
 * Frightened); the effects it includes come with it, tied to it (they end with it), unless the token has them already.
 * `newId`: ids for those; `max`: the most effects a token may have. Returns what's put, the first being `e` (or what it turned into).
 * One its bearer is immune to isn't put (`put` empty, `by`: the effect that keeps it off), nor brought. One that makes its bearer
 * immune ends those that are on (`off`, as they were). `more`: effects that go on along with it as if it included them (an
 * action's option puts them on).
 */
export function putWith(b: Bearer, e: Effect, find: (name: string) => EffectBookEntry | undefined, all: Kinds, newId: () => string,
  once?: SheetChange, max = Infinity, more: readonly string[] = []): Bearer & { put: Effect[]; off: Effect[]; by?: Effect } {
  const same = (a: string, z: string) => a.toLowerCase() === z.toLowerCase(), off: Effect[] = [];
  const by = immuneBy(b.effects, e.name, find);
  if (by) return { ...b, put: [], off, by };
  // what it makes its bearer immune to ends, but for itself and what it's tied to
  const clear = (p: Effect) => {
    const words = find(p.name)?.immune;
    if (!words) return;
    const s = takeOff(b, x => x.id !== p.id && x.id !== p.from && !same(x.name, p.name) && calledBy(x.name, words, find), all);
    b = { res: s.res, effects: s.effects };
    off.push(...s.off);
  };
  let made = find(e.name);
  const up = made?.repeat ? find(made.repeat) : undefined;
  if (up && !immuneBy(b.effects, up.name, find) && b.effects.some(x => same(x.name, e.name))) {
    b = takeOff(b, x => same(x.name, e.name), all);
    e = { ...e, name: up.name };
    made = up;
  }
  b = putOn(b, e, made, all, once);
  const put = [b.effects[b.effects.length - 1]!];
  clear(put[0]!);
  // what it brings, and what that brings (not round and round)
  const seen = new Set([e.name.toLowerCase()]);
  const bring = (parent: Effect, names: readonly string[] | undefined, depth: number) => {
    for (const name of names ?? []) {
      if (depth > 3 || seen.has(name.toLowerCase()) || b.effects.length >= max) continue;
      seen.add(name.toLowerCase());
      if (b.effects.some(x => same(x.name, name)) || immuneBy(b.effects, name, find)) continue;
      const m = find(name);
      const child: Effect = { id: newId(), name: m?.name ?? name, turns: null, by: parent.by, from: parent.id, ...(parent.src ? { src: parent.src } : {}), ...(parent.vars ? { vars: parent.vars } : {}),
        ...(parent.texts ? { texts: parent.texts } : {}), ...(parent.within ? { within: parent.within } : {}), ...(parent.dc !== undefined ? { dc: parent.dc } : {}) };
      b = putOn(b, child, m, all, once);
      const kept = b.effects[b.effects.length - 1]!;
      put.push(kept);
      clear(kept);
      bring(kept, textsIn(m, kept.texts)?.includes, depth + 1);
    }
  };
  bring(put[0]!, [...(textsIn(made, e.texts)?.includes ?? []), ...more], 1);
  return { ...b, put: put.filter(p => b.effects.some(x => x.id === p.id)), off };
}

/** The biggest miss chance (%) a token's effects give: on the attacks it makes (`by`), or on those made at it (`at`). */
export function missOf(effects: Effect[] | undefined, book: { name: string; miss?: { by?: number; at?: number } }[], way: "by" | "at"): number {
  let n = 0;
  for (const e of effects ?? []) n = Math.max(n, book.find(x => x.name.toLowerCase() === e.name.toLowerCase())?.miss?.[way] ?? 0);
  return n;
}

/**
 * How many of the effects on a token make a roll better, and worse: `counts` picks their changes. Each effect once, however often
 * it's on the token; of one stacking group, once each way.
 */
export function luckOf(effects: { name: string; texts?: Texts; src?: string }[] | undefined, book: { name: string; group?: string; mods: { rollable: string; luck?: "better" | "worse"; at?: true; mine?: true }[] }[], counts: (m: { rollable: string; at?: true; mine?: true }, src?: string) => boolean): { better: number; worse: number } {
  const got = { better: new Set<string>(), worse: new Set<string>() };
  for (const x of effects ?? []) {
    const name = x.name.trim().toLowerCase(), made = textsIn(book.find(y => y.name.toLowerCase() === name), x.texts);
    for (const m of made?.mods ?? []) if (m.luck && counts(m, x.src)) got[m.luck].add(made!.group ? `|${made!.group.toLowerCase()}` : name);
  }
  return { better: got.better.size, worse: got.worse.size };
}
/** Whether an effect's change is about an attack at its bearer: every one, or with the tag it names, or only of whoever put it on (`src`). */
export const against = (m: { rollable: string; at?: true; mine?: true }, tags: readonly string[], roller: string | undefined, src: string | undefined) =>
  !!m.at && (!m.rollable || tags.some(x => x.toLowerCase() === m.rollable.toLowerCase())) && (!m.mine || (!!src && src === roller));
/** What the effects on a target do to the attacks (of `roller`) made at it: all, or those with the attack tag they name. */
export const luckAt = (effects: Parameters<typeof luckOf>[0], book: Parameters<typeof luckOf>[1], tags: readonly string[], roller?: string) =>
  luckOf(effects, book, (m, src) => against(m, tags, roller, src));

/** Takes off the effects `off` picks, giving back what they gave; and the effects they brought with them. */
export function takeOff(b: Bearer, off: (e: Effect) => boolean, all: Kinds): Bearer & { off: Effect[] } {
  const gone = b.effects.filter(off);
  for (let i = 0; i < gone.length; i++) for (const e of b.effects) if (e.from === gone[i]!.id && !gone.includes(e)) gone.push(e);
  let res = b.res;
  for (const e of gone) if (e.gave) res = takeBack(res, e, all);
  return { res, effects: b.effects.filter(e => !gone.includes(e)), off: gone };
}

/** Whether an effect is a shield that's used up. */
export const isSpent = (e: Effect, res: Res, all: Kinds) => !!e.spent && usedUp(res, e.gave, all);
/** Takes off the effects whose shields are used up. */
export const takeSpent = (b: Bearer, all: Kinds) => takeOff(b, e => isSpent(e, b.res, all), all);

// ---------------------------------------------------------------- a count an effect keeps, and what it does by itself
/** When an effect acts by itself: its bearer hit or missed by an attack, hurt (damage that got through), its turn starting or ending. */
export const EFFECT_WHEN = ["hit", "missed", "damage", "turn", "end"] as const;
export type EffectWhen = (typeof EFFECT_WHEN)[number];
/**
 * What it does then: its count moves (-1 image), another of the master's effects goes on (on the attacker when hit or missed; else on its
 * bearer), it ends, or it ends others on its bearer (`remove`: their names or tags). `if`: only while that parameter of it isn't 0 (an option of the action that put it on set it).
 * `save`: a saving throw is asked first, and that happens only to who fails it.
 */
export type EffectTrigger = { when: EffectWhen; count?: number; put?: string; end?: true; remove?: string[]; if?: string; save?: TriggerSave };
/**
 * A trigger's saving throw. `name`: the sheet roll; `dc`: none for the DC of the action that put the effect on, or a formula (formula.ts) of the effect's own values (%Name), else its bearer's
 * resources; any other name is the damage taken ("max(10, %Damage/2)"). `made`: it happens to who makes it instead (shaking it off).
 */
export type TriggerSave = { name: string; dc?: string; made?: true };
export const EFFECT_TRIGGERS = { count: 4, step: 99 } as const;
/** What counting and triggers need of the master's effect. */
export type EffectCounted = EffectMade & EffectCalled & { name: string; count?: string; step?: number; keep?: boolean; on?: EffectTrigger[] };

/** The count an effect keeps (its master's effect's "count" parameter); null: it keeps none. */
export const countOf = (e: Pick<Effect, "vars">, made: { count?: string } | undefined): number | null =>
  made?.count ? e.vars?.[varKey(made.count)] ?? 0 : null;
/** Whether what an effect gives while it lasts goes by its count ("%Bônus"): then it's given again when the count moves. */
const byCount = (made: EffectCounted | undefined) =>
  !!made?.count && (made.res ?? []).some(r => refsOf(r.value).some(n => varKey(n) === varKey(made.count!)));

/**
 * Sets the values of effect `id` (its count moved): what it gives while it lasts goes back and is given again, when it goes by
 * the count (once-only heals aren't). Not there: put back as `e` was (a roll taken back).
 */
export function recount(b: Bearer, e: Effect, made: EffectCounted | undefined, all: Kinds): Bearer {
  made = textsIn(made, e.texts);
  const at = b.effects.findIndex(x => x.id === e.id), now = at >= 0 ? b.effects[at]! : undefined;
  if (now && !byCount(made)) return { ...b, effects: b.effects.map((x, i) => (i === at ? { ...e, ...(now.gave ? { gave: now.gave } : {}), ...(now.took ? { took: now.took } : {}), ...(now.spent ? { spent: true } : {}) } : x)) };
  const res = now?.gave ? takeBack(b.res, now, all) : b.res;
  const given = give(res, made?.res?.filter(r => partOf(r) !== "now"), all, undefined, e.vars);
  const put = withGiven(e, given, made);
  return { res: given.res, effects: now ? b.effects.map((x, i) => (i === at ? put : x)) : [...b.effects, put] };
}

/** Moves effect `e`'s count by `by`; at 0 or under it ends, unless it keeps (then it stays at 0). Returns its count, and what ended. */
export function stepCount(b: Bearer, e: Effect, by: number, made: EffectCounted | undefined, all: Kinds): Bearer & { n: number; off: Effect[] } {
  if (!made?.count) return { ...b, n: 0, off: [] };
  const k = varKey(made.count), n = Math.max(made.keep ? 0 : -EFFECT_RES.value, Math.min(EFFECT_RES.value, (e.vars?.[k] ?? 0) + by));
  if (n <= 0 && !made.keep) return { ...takeOff(b, x => x.id === e.id, all), n };
  return { ...recount(b, { ...e, vars: { ...e.vars, [k]: n } }, made, all), n, off: [] };
}

/**
 * What a bearer's effects do by themselves when `when` happens: their counts move, they end, they put others on. Returns the
 * effects changed as they were before (to take it back), the effects to put on (and which effect put each), and what to say.
 */
export function fire(b: Bearer, when: EffectWhen, find: (name: string) => EffectCounted | undefined, all: Kinds, skip?: (e: Effect) => boolean):
  Fired & { put: { name: string; from: Effect }[]; asks: TriggerAsk[] } {
  const put: { name: string; from: Effect }[] = [], asks: TriggerAsk[] = [];
  let done: Fired = { ...b, was: [], off: [], said: [] };
  for (const e of b.effects) {
    if (skip?.(e)) continue;
    // it ended with another: only what brought it (the last image, and the flash that came with it) still lets it put effects on
    const over = !done.effects.some(x => x.id === e.id);
    if (over && !(e.from && done.off.some(x => x.id === e.id) && done.off.some(x => x.id === e.from))) continue;
    // what keeps an action going ("⟳ Bless") goes by the master's effect named as the hold ("Concentration"), when there's one
    const made = find(e.name) ?? (e.hold ? find(e.hold) : undefined);
    const on = (made?.on ?? []).filter(x => x.when === when && (!x.if || (e.vars?.[varKey(x.if)] ?? 0) !== 0));
    for (const x of on) if (x.save) asks.push({ from: e, x: { ...x, save: x.save } });
    const now = on.filter(x => !x.save);
    for (const x of now) if (x.put) put.push({ name: x.put, from: e });
    if (!over) done = act(done, e, now, find, all);
  }
  // one that ended as this happened has nothing left to ask about but what it puts on
  return { ...done, put, asks: asks.filter(a => a.x.put || done.effects.some(x => x.id === a.from.id)) };
}
/** A trigger waiting for its saving throw. */
export type TriggerAsk = { from: Effect; x: EffectTrigger & { save: TriggerSave } };
/** A bearer after its effects acted: `was`, the effects changed as they were before; `off`, those that ended; `said`, what to say. */
export type Fired = Bearer & { was: Effect[]; off: Effect[]; said: string[] };
/** What triggers of effect `e` do on its bearer (all but what they put on), added to what was done. */
export function act(b: Fired, e: Effect, on: Pick<EffectTrigger, "count" | "end" | "remove">[], find: (name: string) => EffectCounted | undefined, all: Kinds): Fired {
  const was = [...b.was], off = [...b.off], said = [...b.said];
  let at: Bearer = { res: b.res, effects: b.effects };
  const gone = takeCalled({ res: at.res, effects: at.effects.filter(x => x.id !== e.id) }, on.flatMap(x => x.remove ?? []), find, all);
  if (gone.off.length) {
    at = { res: gone.res, effects: at.effects.filter(x => !gone.off.some(y => y.id === x.id)) };
    was.push(...gone.off.filter(x => !was.some(y => y.id === x.id)));
    off.push(...gone.off);
    said.push(...gone.off.map(x => `${x.name} ended`));
  }
  const made = find(e.name), by = made?.count ? on.reduce((n, x) => n + (x.count ?? 0), 0) : 0, now = at.effects.find(x => x.id === e.id);
  if (now && (by || on.some(x => x.end))) {
    if (!was.some(x => x.id === e.id)) was.push(now);
    const s = on.some(x => x.end) ? { ...takeOff(at, x => x.id === e.id, all), n: 0 } : stepCount(at, now, by, made, all);
    at = { res: s.res, effects: s.effects };
    // what it brought ends with it: kept too, to put back
    was.push(...s.off.filter(x => !was.some(y => y.id === x.id)));
    off.push(...s.off);
    said.push(s.off.length ? `${e.name} ended` : `${e.name}: ${s.n}`);
  }
  return { ...at, was, off, said };
}

/** The DC of a trigger's save on bearer `b` of effect `e`, who just took `damage`; at least 1. None of its own: the action's that put `e` on, or 10 (put on by hand). */
export const triggerDc = (save: TriggerSave, e: Pick<Effect, "vars" | "dc">, b: Pick<Bearer, "res">, all: Kinds, damage = 0): number =>
  Math.max(1, !save.dc ? e.dc ?? 10 : mathOf(save.dc, (name, max) => {
    const own = e.vars?.[varKey(name)], r = own === undefined ? find(all, name) : undefined, v = r && b.res[String(r.id)];
    return own ?? (r ? (max ? v?.m : v?.v ?? v?.m) ?? 0 : damage);
  }) ?? 1);

/** Puts back effects as they were before they fired (a roll taken back): one that ended comes back, with what it brought. */
export function unfire(b: Bearer, was: Effect[], find: (name: string) => EffectCounted | undefined, all: Kinds): Bearer {
  for (const e of was) b = recount(b, e, find(e.name), all);
  return b;
}

// ---------------------------------------------------------------- into the sheet
/**
 * What goes into a character's sheet, by resource id: what was added to what it has (v) and to its most (m). Damage, heals, costs,
 * each turn's changes and an effect's once-only heal do; what an effect gives while it lasts never does (the sheet is the base).
 */
export type SheetChange = Record<string, { v?: number; m?: number }>;
function addTo(c: SheetChange, id: string, part: "v" | "m", n: number) {
  if (!n) return;
  const was = c[id] ?? {};
  c[id] = { ...was, [part]: cents((was[part] ?? 0) + n) };
}
/** What changed from `before` to `after`, added to `into`. */
export function sheetChange(before: Res | undefined, after: Res, all: Kinds, into: SheetChange = {}): SheetChange {
  for (const r of all) {
    const id = String(r.id), a = after[id], b = before?.[id];
    if (!a) continue;
    if (a.v !== null && a.v !== (b?.v ?? null)) addTo(into, id, "v", num(a.v) - num(b?.v));
    if (r.kind === "bar" && a.m !== null && a.m !== (b?.m ?? null)) addTo(into, id, "m", num(a.m) - num(b?.m));
  }
  return into;
}
/** Only the resources whose changes go into the sheet (System -> Resources), and what isn't 0; null: nothing. */
export function forSheet(c: SheetChange | undefined, all: Pick<Resource, "id" | "sheet">[]): SheetChange | null {
  const out: SheetChange = {};
  for (const [id, x] of Object.entries(c ?? {})) {
    if (!all.some(r => String(r.id) === id && r.sheet)) continue;
    const kept = { ...(x.v ? { v: x.v } : {}), ...(x.m ? { m: x.m } : {}) };
    if (kept.v !== undefined || kept.m !== undefined) out[id] = kept;
  }
  return Object.keys(out).length ? out : null;
}
