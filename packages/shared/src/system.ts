/// <reference lib="es2022.intl" />
// The rules a table plays by, as far as its rolls and distances go: what those who run it set (Game master panel -> System).
// No game is named here: each table sets its own dice, criticals and measures.
import { DIAGONALS, type Measures } from "./grid";
import { LIMITS, clampNumber } from "./limits";
import { cleanFileLink } from "./links";
import { DEFAULT_TURNS, cleanTurnChanges, cleanTurns, type TurnChange, type TurnEconomy } from "./turns";
import { TOKEN_KINDS, forKind, someKinds, type TokenKind } from "./tokens";
import { cleanMath, mathOf } from "./formula";
import { DEFAULT_ACTIONS, cleanActionRules, pinnedPicks, type ActionRules } from "./actionRules";
import { cleanEffectLight, cleanEffectVision, cleanVision, type EffectLight, type EffectVision, type Vision } from "./vision";
import { EFFECT_TRIGGERS, EFFECT_WHEN, EFFECT_WORDS, type TriggerSave, adds, cleanEffectRes, cleanEffectValue, cleanWords, isUntil, withParams, type EffectRes, type EffectTrigger, type EffectValue, type EffectWhen } from "./effectResources";
import type { Effect } from "./fight";
import { modKey, withTexts } from "./effectTexts";
import { PLAYER_TARGETS, RULE_KINDS, ruleMost, RULE_LIMITS, SAVES, SAVE_EFFECTS, SAVE_BY, type SaveBy, GUARD_LASTS, type GuardLasts, TIES, type Ties, type SaveEffects, cleanDegrees, type SaveDegree, type Beats, type SaveRule, type TargetWay, MARK_LIMITS, type MarkStep, type DamageMarks, DAMAGE_STACKING, type DamageStacking, ARMOR_WAYS, ARMOR_DOES, type ArmorWay, type ArmorDoes, type PlayerTargets, type RuleKind, type RuleOrder, type TargetRule } from "./targets";

/**
 * What a critical does to the damage: more dice, with what's added to them once; more of both; the total that was rolled, multiplied;
 * the most the dice can show on top of what's rolled; or nothing.
 */
export const CRIT_EFFECTS = ["dice", "all", "total", "most", "none"] as const;
export type CritEffect = (typeof CRIT_EFFECTS)[number];

/** An effect every critical puts on those it hits; `turns`: how long (a duration), else the effect's own. */
export type CritPut = { name: string; turns?: string };
export const MAX_CRIT_PUTS = 3;
export type Criticals = {
  /** the main dice show this, or better */
  threat: number;
  /** a sheet's own ("19-20") counts too */
  sheetThreat: boolean;
  effect: CritEffect;
  times: number;
  /** a sheet's own ("x3") counts instead */
  sheetTimes: boolean;
  /** it's rolled again, to confirm it */
  confirm: boolean;
  /** a 1 misses: no damage is rolled */
  missOn1: boolean;
  /** the best the main dice can show (a natural 20) hits a target whatever its defense */
  hitOnBest: boolean;
  /** it multiplies the extra damage effects give attacks ("+1d6 Fire") too */
  extra: boolean;
  /** what every critical does besides, unless the attack has its own: its damage's type ("": the attack's), and effects */
  type: string;
  puts: CritPut[];
};

/** How a check is rolled: the higher the better; under a number; or as many dice as the number says, counting those that succeed. */
export const ROLL_WAYS = ["total", "under", "pool"] as const;
export type RollWay = (typeof ROLL_WAYS)[number];
export const MAIN_DICE = [4, 6, 8, 10, 12, 20, 100] as const;
export const LUCK_WAYS = ["cancel", "count"] as const;
export type LuckWay = (typeof LUCK_WAYS)[number];
/** The most levels better, or worse, a roll goes. */
export const MAX_LUCK = 5;
export type Rolls = {
  /** the main dice: how many of them (a pool has its own number), and their sides */
  count: number;
  die: number;
  way: RollWay;
  /** in a pool, a die that shows this, or more */
  success: number;
  /** better and worse rolls: one die more, and the best (or the worst) are kept; in a pool, more dice or fewer */
  advantage: boolean;
  /** several on one roll: any better and any worse make a plain one ("cancel"), or each counts and the rest are levels ("count") */
  luck: LuckWay;
  /** in a pool, how many dice a level is worth */
  luckDice: number;
  /** in a pool, a die at its highest rolls one more */
  explode: boolean;
};
/**
 * One of the effects the master made (Game master panel -> System -> Effects): what it adds to or takes from the rolls of that name.
 * The table keeps them so everyone at it may put one on a token.
 */
export type TableEffect = { name: string; mods: EffectMod[] } & EffectOptions;
/** What an effect adds to or takes from the rolls of a name. With a `type` (a damage type or element), it's damage of its own in the
 *  attacks of its bearer ("+1d6 Fire"), not a bonus to a roll; `rollable` is then every damage roll, or one attack's. */
export type EffectMod = { rollable: string; value: EffectValue; type?: string;
  /** the sheet's number of that name becomes `value` ("Strength is 19"), before anything adds to it; rolls that use it follow */
  set?: true;
  /** only on rolls with one of these attack tags or picks: a token size's (sizes.ts), never kept in an effect */
  only?: string[];
  /** the roll is better, or worse (System -> Rolls says how), whatever `value`; with `at`, the attacks made at its bearer are:
   *  all of them, or only those with the attack tag `rollable` names ("Melee") */
  luck?: "better" | "worse";
  /** with a `type` too: the attacks made at its bearer deal that much more to it (a mark) */
  at?: true;
  /** with `at`: only the attacks of whoever put the effect on */
  mine?: true };
export const TABLE_EFFECTS = { effects: 600, mods: 40, rollable: 80, value: 999 };
/**
 * What an effect is made with, before what it changes: how long it lasts once put on a token (turns, or dice rolled then: "1d4").
 * What it costs and who resists it are the action's that puts it on.
 */
export type EffectOptions = { duration?: string;
  /** the one character that stands for it on a token (a letter, an emoji, a kanji); none: its picture, or its name's first letter */
  symbol?: string;
  /** the resources it changes while it lasts, or each turn (effectResources.ts); and whether it ends once what it gave is used up (a shield) */
  res?: EffectRes[]; spent?: boolean;
  /** its "each turn" changes come at the start of its bearer's turn (none: at its end) */
  start?: boolean;
  /** another of the master's effects it puts on whoever puts it on, for as long (a trade-off: -Defense for +Attack) */
  self?: string;
  /** what it changes in its bearer's turn (System -> Turn economy): +1 action, moves = 0… */
  turn?: TurnChange[];
  /** a light around its bearer while it lasts (a torch, a light spell) */
  light?: EffectLight;
  /** how far its bearer sees at least, in each light it names (darkvision from a spell) */
  vision?: EffectVision;
  /** its bearer's size while it lasts: one of the system's by name ("Large"), or steps up or down their list (1, -2) */
  size?: string | number;
  /** effects of the same group don't add up (two blessings): on each roll only the biggest bonus and the biggest penalty count,
   *  and of their damage rules (System -> Damage) only the biggest of each kind */
  group?: string;
  /** other of the master's effects it brings with it (Stunned: Flat-footed): they go on tied to it and end with it */
  includes?: string[];
  /** put on a token that has it already, it turns into this other effect (Shaken twice: Frightened) */
  repeat?: string;
  /** words others may call it by besides its name ("Magic", "Fear"), to end it or be immune to it: any number of effects share one */
  tags?: string[];
  /** its bearer can't have the effects of these names or tags: they don't go on, and those that are on end as it goes on */
  immune?: string[];
  /** dice rolled at the start of its bearer's turn, said in the chat (%HP: its bearer's values); a total at or over `ends` ends it */
  turnRoll?: TurnRoll;
  /** the chance (%) that an attack misses anyway: the attacks its bearer makes (`by`), the attacks made at it (`at`); the biggest counts */
  miss?: MissChance;
  /** what the action putting it on may tell it ("Bônus", used as %Bônus in its values): the action's field of that name, else the
   *  caster's sheet value, else this default. One with `text` is words ("Elemento": fogo), put where its names are (effectTexts.ts) */
  params?: EffectParam[];
  /** a count it keeps (Imagem Espelhada: its images): one of its parameters, so its values may use it; +/− on the token moves it
   *  by `step` (none: 1); at 0 it ends, unless it keeps */
  count?: string; step?: number; keep?: boolean;
  /** what it does by itself: when its bearer is hit or missed by an attack, or hurt, or as its bearer's turn starts or ends */
  on?: EffectTrigger[] };
/** `text`: a parameter of words, this by default ("" none); else a number, `default` when none is told. */
export type EffectParam = { name: string; default?: number; text?: string };
export const EFFECT_PARAMS = { count: 6, name: 30, value: 999, text: 60 } as const;
export function cleanParams(raw: unknown): EffectParam[] {
  const out: EffectParam[] = [];
  for (const p of Array.isArray(raw) ? raw : []) {
    const name = line(typeof p === "string" ? p : p?.name, EFFECT_PARAMS.name).replace(/^%/, "").replace(/[{}%]/g, "");
    if (!name || out.length >= EFFECT_PARAMS.count || out.some(x => x.name.toLowerCase() === name.toLowerCase())) continue;
    // words: said so, or a default that isn't a number ("Elemento": "fogo")
    const words = typeof p?.text === "string" ? p.text : typeof p?.default === "string" && p.default.trim() && !Number.isFinite(Number(p.default)) ? p.default : undefined;
    if (words !== undefined) { out.push({ name, text: line(words, EFFECT_PARAMS.text) }); continue; }
    const d = p?.default === undefined || p?.default === null || p?.default === "" ? NaN : Number(p.default);
    out.push({ name, ...(Number.isFinite(d) ? { default: Math.round(clampNumber(d, -EFFECT_PARAMS.value, EFFECT_PARAMS.value, 0)) } : {}) });
  }
  return out;
}
export type TurnRoll = { dice: string; ends?: number };
export type MissChance = { by?: number; at?: number };
export const EFFECT_LIFE = { includes: 6, dice: 40, ends: 999 } as const;
/** Dice and numbers, and its bearer's values, added or taken away: "1d20+%Fort", "1d6". */
export const TURN_DICE = /^(?:\d{0,3}d\d{1,3}|\d{1,4}|%\{[^{}%]{1,40}\}(?:\.max)?|%[\p{L}\p{N}_]+(?:\.max)?)(?:[+-](?:\d{0,3}d\d{1,3}|\d{1,4}|%\{[^{}%]{1,40}\}(?:\.max)?|%[\p{L}\p{N}_]+(?:\.max)?))*$/iu;
function cleanTurnRoll(raw: unknown): TurnRoll | undefined {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const dice = line(r.dice, EFFECT_LIFE.dice).replace(/\s/g, "");
  if (!dice || !TURN_DICE.test(dice)) return undefined;
  const ends = r.ends === undefined || r.ends === null || r.ends === "" ? NaN : Math.round(Number(r.ends));
  return { dice, ...(Number.isFinite(ends) ? { ends: clampNumber(ends, -EFFECT_LIFE.ends, EFFECT_LIFE.ends, 0) } : {}) };
}
function cleanMiss(raw: unknown): MissChance | undefined {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const pct = (v: unknown) => Math.round(clampNumber(v, 0, 100, 0));
  const by = pct(r.by), at = pct(r.at);
  return by || at ? { ...(by ? { by } : {}), ...(at ? { at } : {}) } : undefined;
}
function cleanTriggers(raw: unknown, counted: boolean): EffectTrigger[] {
  const out: EffectTrigger[] = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    const when = (EFFECT_WHEN as readonly unknown[]).includes(x?.when) ? (x.when as EffectWhen) : null;
    const n = counted ? Math.round(clampNumber(x?.count, -EFFECT_TRIGGERS.step, EFFECT_TRIGGERS.step, 0)) : 0;
    const put = line(x?.put, LIMITS.effectName), end = x?.end === true, iff = line(x?.if, EFFECT_PARAMS.name).replace(/^%/, "").replace(/[{}%]/g, "");
    const remove = cleanWords(x?.remove, LIMITS.effectName), save = cleanTriggerSave(x?.save);
    if (!when || (!n && !put && !end && !remove.length) || out.length >= EFFECT_TRIGGERS.count) continue;
    out.push({ when, ...(n ? { count: n } : {}), ...(put ? { put } : {}), ...(end ? { end: true as const } : {}), ...(remove.length ? { remove } : {}), ...(iff ? { if: iff } : {}), ...(save ? { save } : {}) });
  }
  return out;
}
/** A trigger's saving throw: a sheet roll, and a DC (none: the action's). No roll, or a DC that can't be read: no save, and what it does just happens. */
function cleanTriggerSave(raw: unknown): TriggerSave | undefined {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const name = line(r.name, TABLE_EFFECTS.rollable), dc = cleanMath(r.dc), blank = r.dc === undefined || r.dc === null || String(r.dc).trim() === "";
  return name && (dc || blank) ? { name, ...(dc ? { dc } : {}), ...(r.made === true ? { made: true as const } : {}) } : undefined;
}
/** A cost of putting an effect on, to its caster: so much of a resource, once or each of their turns. */
export type EffectCost = { resource: string; value: number; each?: boolean };
export const EFFECT_COSTS = { count: 4, value: 999 } as const;
/** Costs within limits: a resource name, a whole number above 0, each resource and way once. */
export function cleanEffectCosts(raw: unknown): EffectCost[] {
  const out: EffectCost[] = [];
  for (const c of Array.isArray(raw) ? raw : []) {
    const resource = line(c?.resource, LIMITS.resourceName), value = Math.round(clampNumber(c?.value, 0, EFFECT_COSTS.value, 0)), each = c?.each === true;
    if (!resource || value < 1 || out.length >= EFFECT_COSTS.count) continue;
    if (out.some(x => !!x.each === each && x.resource.toLowerCase() === resource.toLowerCase())) continue;
    out.push({ resource, value, ...(each ? { each } : {}) });
  }
  return out;
}
/** A duration: a number of turns, or dice ("2", "1d4", "d6+1"). */
export const DURATION = /^(?:\d{1,2}|\d{0,2}d\d{1,3}(?:[+-]\d{1,2})?)$/i;
/** A duration as the master writes it: turns or dice, or "fight" (until it ends) or "scene" (until the token leaves). */
export const isDuration = (d: string) => DURATION.test(d) || isUntil(d);
/** One character as people see it: an emoji of several code points (a flag, a family) is one. "" when there's none. */
export function cleanSymbol(raw: unknown): string {
  const text = line(raw, 200);
  const [first] = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text);
  return first && first.segment.length <= SYMBOL_MAX && /[^\p{C}\p{M}\p{Z}]/u.test(first.segment) ? first.segment : "";
}
/** The code units one symbol may take: the longest emojis have about 30, letters piled with accents go on. */
export const SYMBOL_MAX = 32;
/** The size an effect gives: a name, or steps ("+1" too); undefined: none. */
export function cleanEffectSize(raw: unknown): string | number | undefined {
  const text = line(typeof raw === "number" ? String(raw) : raw, LIMITS.effectName), n = Number(text.replace("\u2212", "-"));
  if (!text || !Number.isFinite(n)) return text || undefined;
  return Math.round(clampNumber(n, -EFFECT_STEPS, EFFECT_STEPS, 0)) || undefined;
}
/** The most sizes an effect moves its bearer up or down. */
export const EFFECT_STEPS = 9;
/** The options of an effect, within limits (none given: none kept). */
export function cleanEffectOptions(raw: unknown): EffectOptions {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const duration = line(typeof r.duration === "number" ? String(r.duration) : r.duration, 12).replace(/\s/g, ""), symbol = cleanSymbol(r.symbol);
  const res = cleanEffectRes(r.res, LIMITS.resourceName), spent = r.spent === true && res.some(x => x.when === "while" && adds(x.value));
  const start = r.start === true && res.some(x => x.when === "turn");
  const self = line(r.self, LIMITS.effectName), turn = cleanTurnChanges(r.turn), light = cleanEffectLight(r.light), vision = cleanEffectVision(r.vision), size = cleanEffectSize(r.size);
  const group = line(r.group, LIMITS.effectName);
  const includes = (Array.isArray(r.includes) ? r.includes : []).map(x => line(x, LIMITS.effectName))
    .filter((x, i, all) => x && all.findIndex(y => y.toLowerCase() === x.toLowerCase()) === i).slice(0, EFFECT_LIFE.includes);
  const tags = cleanWords(r.tags, LIMITS.effectName, EFFECT_WORDS.tags), immune = cleanWords(r.immune, LIMITS.effectName);
  const repeat = line(r.repeat, LIMITS.effectName), turnRoll = cleanTurnRoll(r.turnRoll), miss = cleanMiss(r.miss), params = cleanParams(r.params);
  // its count is one of its number parameters
  const count = params.find(p => p.text === undefined && p.name.toLowerCase() === line(r.count, EFFECT_PARAMS.name).replace(/^%/, "").toLowerCase())?.name;
  const step = count ? Math.round(clampNumber(r.step, 1, EFFECT_TRIGGERS.step, 1)) : 1, keep = !!count && r.keep === true, on = cleanTriggers(r.on, !!count);
  return { ...(isDuration(duration.toLowerCase()) && duration !== "0" ? { duration: duration.toLowerCase() } : {}), ...(symbol ? { symbol } : {}),
    ...(res.length ? { res } : {}), ...(spent ? { spent } : {}), ...(start ? { start } : {}), ...(self ? { self } : {}), ...(turn.length ? { turn } : {}), ...(light ? { light } : {}), ...(vision ? { vision } : {}), ...(size !== undefined ? { size } : {}),
    ...(group ? { group } : {}), ...(includes.length ? { includes } : {}), ...(repeat ? { repeat } : {}), ...(tags.length ? { tags } : {}), ...(immune.length ? { immune } : {}), ...(turnRoll ? { turnRoll } : {}), ...(miss ? { miss } : {}),
    ...(params.length ? { params } : {}), ...(count ? { count } : {}), ...(step > 1 ? { step } : {}), ...(keep ? { keep } : {}), ...(on.length ? { on } : {}) };
}
/** The turns a duration gives: its number, or its dice rolled by `roll`; null: none (until taken off). */
/**
 * The effect a trigger puts on (an effect's "on"): lasting as the master's effect of that name says (`roll`: its dice), put on by
 * whoever put on the one that fired, with its values and its DC.
 */
export function triggered(name: string, from: Effect, made: { name: string; duration?: string; params?: EffectParam[] } | undefined, id: string, roll: (dice: string) => number): Effect {
  const lasts = made?.duration, until = isUntil(lasts) ? lasts : undefined, vars = withParams(from.vars, [made]), texts = withTexts(from.texts, [made]);
  return { id, name: made?.name ?? name, turns: until ? null : turnsOf(lasts, roll), by: from.by, ...(until ? { until } : {}), ...(vars ? { vars } : {}), ...(texts ? { texts } : {}), ...(from.dc !== undefined ? { dc: from.dc } : {}) };
}
export function turnsOf(raw: unknown, roll: (dice: string) => number): number | null {
  const text = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.replace(/\s/g, "") : "";
  if (/^\d+$/.test(text)) return clampNumber(Number(text), 1, LIMITS.effectTurns, 1);      // too many: as many as there may be
  if (!DURATION.test(text)) return null;
  const n = roll(text);
  return clampNumber(Math.round(n), 1, LIMITS.effectTurns, 1);
}
/** `measures`: on all the table's maps. `name`: what the master called these rules, or the file they came from called them ("" = none). */
/**
 * `players`: whether a player's roll on tokens they can't edit changes them at once, or once the master approves.
 * `defense`: the resources an attack may be compared to (their names; none = attacks always hit): the first unless the roll picks
 * another ("CA", "CA toque"); `beats`: the attack hits at ≥ or >.
 * `margin`: beating the defense by this much is a critical (0 = never), which multiplies the damage by the criticals' times.
 */
export type TargetRules = {
  players: PlayerTargets; defense: string[]; beats: Beats; margin: number;
  /** damage types the master named; the rules tokens may follow; flat reductions first or percentages first */
  types: string[]; rules: TargetRule[]; order: RuleOrder;
  /** of the rules a token follows, only the biggest of each kind counts (of two weaknesses, the bigger) */
  highest?: true;
  /** elements (fire, cold…), named apart from damage types (slashing…): a roll may have one of each */
  elements: string[];
  /** attack tags (melee, ranged, magic…): a roll may have any of them, and rules may be about them or let them past ("DR 5/magic") */
  tags: string[];
  /** an action list (System -> Lists) whose options are the damage types, elements or attack tags, in place of typed names */
  typesList?: string; elementsList?: string; tagsList?: string;
  /** what a saving throw leaves of the damage */
  save: SaveRule;
  /** what a saving throw does to the effects the roll puts */
  saveEffects: SaveEffects;
  /** how far a saving throw passed or failed, and what that changes; none: it passes or fails */
  degrees: SaveDegree[];
  /** the sheet's rolls an attack test may be rolled with (Fight, Aim, Performance…), and those whose bonus adds to damage */
  attackFrom: string[]; damageFrom: string[];
  /** an attack with a damage type and an element rolled apart: one attack for mitigation, two, or the roller says */
  stacking: DamageStacking;
  /** the sheet rolls a saving throw is made with (Fortitude, Reflex…) */
  saveFrom: string[];
  /** who rolls the saving throws a roll asks for */
  saveBy: SaveBy;
  /** how long a reaction that raises the defense lasts */
  guardLasts: GuardLasts;
  /** a roll that hurts waits for each target it hits (with a character) to use a reaction or take it */
  reactWait: boolean;
  /** who wins an opposed roll's tie */
  ties: Ties;
  /** resources damage goes through in this order, by name (a shield, temp HP, HP): each takes what it has, the last the rest */
  soak: string[];
  /** damage turned into marks; no steps = off */
  marks: DamageMarks;
  /** what armor does, and how much it takes off when it reduces damage (numbers and the target's resources added: "DR + 2") */
  armorDoes: ArmorDoes; armorBy: string;
  /** the resource one point of which is spent each time ("" = nothing spent: always on), and who spends it for players' tokens and the rest */
  armor: string; armorPc: ArmorWay; armorNpc: ArmorWay;
  /** when each kind of token faints or dies: the last resource of `soak` at or under a formula's number */
  down: DownRules;
};
/** A token that fainted or died. */
export type Down = "faint" | "dead";
/**
 * When a kind of token faints and when it dies: formulas of its own values (formula.ts), "" for never. Its last `soak` resource at
 * or under one puts it there; dying is checked first. Tormenta20: faints at "0", dies at "-max(10, %PV.max / 2)".
 */
export type DownRule = Record<Down, string>;
export type DownRules = Record<TokenKind, DownRule>;
const DOWNS: Down[] = ["dead", "faint"];
/** Whether any kind of token can go down by the table's rules at all. */
export const downs = (rules: Pick<TargetRules, "soak" | "down">) => !!rules.soak.length && Object.values(rules.down).some(d => d.faint || d.dead);
/** Whether a token is down by the table's rules: its last `soak` resource (of those its kind has) at or under what its kind's formula comes to. */
export function downOf(t: { res: Record<string, { v: number | null; m: number | null } | undefined> }, rules: Pick<TargetRules, "soak" | "down">, kind: TokenKind, all: { id: number; name: string; for?: TokenKind[] }[]): Down | null {
  const its = forKind(all, kind), find = (name: string) => its.find(x => x.name.toLowerCase() === name.toLowerCase());
  const rule = rules.down[kind], last = [...rules.soak].reverse().find(find);
  if (!rule || !last) return null;
  const value = (name: string) => { const r = find(name); return r ? t.res[r.id] : undefined; };
  const v = value(last), n = v ? v.v ?? v.m : null;
  if (n === null || n === undefined) return null;
  const look = (name: string, max: boolean) => { const x = value(name); return x ? (max ? x.m : x.v ?? x.m) : null; };
  return DOWNS.find(d => { const at = rule[d] ? mathOf(rule[d], look) : null; return at !== null && n <= at; }) ?? null;
}
/** A kind's rule as it's kept; one saved before formulas ({ does, below }) is the same rule: "below 1" is "at 0". */
function cleanDown(d: any): DownRule {
  if (d && typeof d === "object" && ("faint" in d || "dead" in d)) return { faint: cleanMath(d.faint) ?? "", dead: cleanMath(d.dead) ?? "" };
  const out: DownRule = { faint: "", dead: "" };
  if (d?.does === "faint" || d?.does === "dead") out[d.does as Down] = String(Math.round(clampNumber(d.below, -999, 9999, 1)) - 1);
  return out;
}
/**
 * A master's script that turns a character file of another format (a Roll20 export…) into a "criticaltable-sheet". Its code defines
 * `convert(data)`; it only ever runs sealed off (apps/web/src/shared/sheet/converter.ts). docs/sheet-converter-script.md.
 */
export type SheetConverter = { name: string; code: string;
  /** the tokens whose sheets it reads first (Characters, NPCs, Monsters); none: all of them */
  for?: TokenKind[] };
/** Bigger than any real one. */
export const CONVERTER_CHARS = 200_000;
/**
 * A table may have a few converters (one game, several sheet formats: they're tried in order, and a script's `accepts(data)` says
 * whether a file is its own). The system goes around whole on each change, so all of them together stay well under a socket message.
 */
export const CONVERTERS = { count: 6, chars: 600_000 } as const;
/**
 * The table's model sheet: a fillable PDF or a JSON sheet of the master's library that new characters at the table get as their
 * empty sheet ("+ Empty sheet" when adding a token). Each character writes its own values on it, so the file itself stays as it is.
 * A file of one person's library, so not kept in saved system files.
 */
export type SheetModel = { asset: number; title: string; type: "pdf" | "json" };
/** A model sheet for each kind of token: a short sheet for monsters, a full one for characters. */
export type SheetModels = Partial<Record<TokenKind, SheetModel>>;
/**
 * A way of keeping what was cast going (concentration, sustained): the caster wears it while it lasts, and what it keeps on others
 * ends with it. `max`: how many one token may keep at once (0: any number), and what one more does (`over`): it's refused, or
 * the oldest ends. `down`: it ends when whoever keeps it falls (System -> Damage "Down").
 */
export type Hold = { name: string; max: number; over: "refuse" | "oldest"; down?: true };
export const HOLDS = { count: 6, max: 20 } as const;
/** The table's hold of that name. */
export const holdNamed = (holds: Hold[] | undefined, name: string | undefined): Hold | undefined => {
  const n = name?.trim().toLowerCase();
  return n ? holds?.find(h => h.name.toLowerCase() === n) : undefined;
};
export type System = { name: string; rolls: Rolls; criticals: Criticals; measures: Measures; effects: TableEffect[]; targets: TargetRules; converters: SheetConverter[]; models: SheetModels;
  /** what casters keep going, and how many at once */ holds: Hold[];
  /** how much a token may do each turn */ turns: TurnEconomy;
  /** how far a character sees in each light when its own number is empty; null: no limit */ vision: Vision;
  /** what actions (spells, powers…) are in this game: their words, ranges and kinds (actionRules.ts) */ actions: ActionRules;
  /** where its bestiaries are: on the web, or on the bestiary shelf (bestiary.ts); the files themselves are never kept here */ bestiaries?: SharedBestiary[];
  /** those the table adds: its own, never in a system file */ ownBestiaries?: BestiarySource[] };
/** Whether a library file is one of the table's model sheets (everyone's: it goes by each character's name). */
export const isModelSheet = (system: Pick<System, "models">, asset: number) => Object.values(system.models).some(m => m?.asset === asset);
/** The converters a token of that kind tries first: those for its kind, then the others (none given: all, in order). */
export function convertersFor<C extends Pick<SheetConverter, "for">>(all: C[], kind?: TokenKind): C[] {
  if (!kind) return all;
  const mine = all.filter(c => !c.for?.length || c.for.includes(kind));
  return [...mine, ...all.filter(c => !mine.includes(c))];
}

const D20: Rolls = { count: 1, die: 20, way: "total", success: 10, advantage: true, luck: "cancel", luckDice: 1, explode: false };
export const DEFAULT_SYSTEM: System = {
  name: "",
  rolls: D20,
  criticals: { threat: 20, sheetThreat: true, effect: "dice", times: 2, sheetTimes: true, confirm: false, missOn1: false, hitOnBest: false, extra: false, type: "", puts: [] },
  measures: { unit: "ft", diagonals: "one" },
  effects: [],
  holds: [],
  converters: [],
  models: {},
  turns: DEFAULT_TURNS,
  vision: { normal: null, twilight: null, dark: null },
  actions: DEFAULT_ACTIONS,
  targets: { players: "apply", defense: [], beats: "ge", margin: 0, types: [], rules: [], order: "flat", elements: [], tags: [], save: "half", saveEffects: "none", degrees: [], attackFrom: [], damageFrom: [], stacking: "stack", saveFrom: [], saveBy: "hand", guardLasts: "attack", reactWait: false, ties: "bonus", soak: [], marks: { steps: [], below: 1, every: 0 }, armorDoes: "off", armorBy: "", armor: "", armorPc: "ask", armorNpc: "auto", down: { pc: { faint: "", dead: "" }, npc: { faint: "", dead: "" }, monster: { faint: "", dead: "" } } },
};

const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
/** What casters keep going, within limits: named, each name once. */
export function cleanHolds(raw: unknown): Hold[] {
  const out: Hold[] = [];
  for (const h of Array.isArray(raw) ? raw : []) {
    const name = line(h?.name, LIMITS.effectName);
    if (out.length >= HOLDS.count || !name || holdNamed(out, name)) continue;
    out.push({ name, max: Math.round(clampNumber(h.max, 0, HOLDS.max, 0)), over: h.over === "oldest" ? "oldest" : "refuse", ...(h.down === true ? { down: true as const } : {}) });
  }
  return out;
}
/** An effect's changes to rolls, within limits: one for each roll, one for each type of damage added to it, one that sets its number, one better or worse. */
export function cleanMods(raw: unknown, most: number = TABLE_EFFECTS.mods): EffectMod[] {
  const mods = new Map<string, EffectMod>();
  for (const m of Array.isArray(raw) ? raw : []) {
    const rollable = line(m?.rollable, TABLE_EFFECTS.rollable), value = cleanEffectValue(m?.value, TABLE_EFFECTS.value), type = line(m?.type, 40);
    const luck = m?.luck === "better" || m?.luck === "worse" ? (m.luck as "better" | "worse") : undefined, at = (!!luck || !!type) && m.at === true;
    const against = at ? { at: true as const, ...(m.mine === true ? { mine: true as const } : {}) } : {};
    const mod: EffectMod = luck ? { rollable, value: 0, luck, ...against } : { rollable, value: value ?? 0, ...(type ? { type, ...against } : m?.set === true ? { set: true as const } : {}) };
    if ((rollable || at) && (luck || value !== null) && mods.size < most) mods.set(modKey(mod), mod);
  }
  return [...mods.values()];
}
/** The master's effects, within limits: named, each name once, each with something it changes. */
export function cleanTableEffects(raw: unknown): TableEffect[] {
  const out: TableEffect[] = [], seen = new Set<string>();
  for (const e of Array.isArray(raw) ? raw : []) {
    const name = line(e?.name, LIMITS.effectName);
    if (out.length >= TABLE_EFFECTS.effects || !name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ name, mods: cleanMods(e.mods), ...cleanEffectOptions(e) });
  }
  return out;
}

export const MAX_DEFENSES = 6;
/** The defenses an attack may be compared to: each resource name once; one name alone (as files before lists had it) is a list of one. */
function defenses(raw: unknown): string[] {
  const out: string[] = [];
  for (const x of Array.isArray(raw) ? raw : [raw]) {
    const n = line(x, 20);
    if (n && out.length < MAX_DEFENSES && !out.some(y => y.toLowerCase() === n.toLowerCase())) out.push(n);
  }
  return out;
}
/** The defense an attack is compared to: the one asked for when the table has it, else the first (none: attacks always hit). */
export const defenseOf = (list: string[], asked?: unknown) =>
  list.find(n => typeof asked === "string" && n.toLowerCase() === asked.trim().toLowerCase()) ?? list[0] ?? "";

/** Damage types and rules, within limits: each type once, each rule named, of a known kind, about a known type (or any). */
function cleanRules(raw: any, picks: string[] = [], lists: ActionRules["lists"] = []): Pick<TargetRules, "typesList" | "elementsList" | "tagsList" | "types" | "rules" | "order" | "highest" | "elements" | "tags" | "save" | "saveEffects" | "degrees" | "attackFrom" | "damageFrom" | "stacking" | "saveFrom" | "saveBy" | "guardLasts" | "reactWait" | "ties" | "soak" | "marks" | "armorDoes" | "armorBy" | "armor" | "armorPc" | "armorNpc" | "down"> {
  const names = (list: unknown) => {
    const out: string[] = [];
    for (const t of Array.isArray(list) ? list : []) {
      const n = line(t, RULE_LIMITS.name);
      if (n && out.length < RULE_LIMITS.types && !out.some(x => x.toLowerCase() === n.toLowerCase())) out.push(n);
    }
    return out;
  };
  // a list named for them gives their names (its options), so the list's edits reach them; a list no longer there falls back to the names typed
  const listed = (key: "typesList" | "elementsList" | "tagsList") => { const n = line(raw?.[key], RULE_LIMITS.name).toLowerCase(); return n ? lists.find(l => l.name.toLowerCase() === n) : undefined; };
  const typesList = listed("typesList"), elementsList = listed("elementsList"), tagsList = listed("tagsList");
  const fromList = (l: ActionRules["lists"][number] | undefined, typed: unknown) => names(l ? l.options.map(o => o.name) : typed);
  const types = fromList(typesList, raw?.types), elements = fromList(elementsList, raw?.elements), tags = fromList(tagsList, raw?.tags), known = [...types, ...elements, ...tags, ...picks];
  // a known type, or an effect's word param ("%Elemento": the element its effect was told, System -> Effects)
  const word = (s: string) => (/^%(\{[^{}%]{1,28}\}|[\p{L}\p{N}_]{1,28})$/u.test(s) ? s : undefined);
  const kinds = (asked: unknown[]) => [...new Set(asked.map(a => { const s = line(a, RULE_LIMITS.name); return known.find(x => x.toLowerCase() === s.toLowerCase()) ?? word(s); }).filter((x): x is string => !!x))];
  const rules: TargetRule[] = [];
  for (const r of Array.isArray(raw?.rules) ? raw.rules : []) {
    const name = line(r?.name, RULE_LIMITS.name), kind = RULE_KINDS.includes(r?.kind) ? r.kind as RuleKind : null;
    if (!kind || rules.length >= RULE_LIMITS.rules) continue;                 // no name: every token
    const asked: unknown[] = Array.isArray(r?.types) ? r.types : r?.type ? [r.type] : [];      // "type": one, as files had it before
    const of = kinds(asked), except = kinds(Array.isArray(r?.except) ? r.except : []).filter(x => !of.includes(x));
    const value = kind === "immune" || kind === "max" ? 0 : Math.round(clampNumber(r?.value, 0, ruleMost(kind), 0));
    const by = kind === "immune" || kind === "max" ? "" : line(r?.by, RULE_LIMITS.by);
    rules.push({ name, kind, types: of, value, ...(by ? { by } : {}), ...(except.length ? { except } : {}) });
  }
  return { ...(typesList ? { typesList: typesList.name } : {}), ...(elementsList ? { elementsList: elementsList.name } : {}), ...(tagsList ? { tagsList: tagsList.name } : {}),
    types, elements, tags, rules, order: raw?.order === "percent" ? "percent" : "flat", ...(raw?.highest === true ? { highest: true as const } : {}), save: SAVES.includes(raw?.save) ? raw.save : "half",
    saveEffects: SAVE_EFFECTS.includes(raw?.saveEffects) ? raw.saveEffects : "none", degrees: cleanDegrees(raw?.degrees),
    attackFrom: names(raw?.attackFrom), damageFrom: names(raw?.damageFrom), stacking: DAMAGE_STACKING.includes(raw?.stacking) ? raw.stacking : "stack", saveFrom: names(raw?.saveFrom), saveBy: SAVE_BY.includes(raw?.saveBy) ? raw.saveBy : "hand", guardLasts: GUARD_LASTS.includes(raw?.guardLasts) ? raw.guardLasts : "attack", reactWait: raw?.reactWait === true, ties: TIES.includes(raw?.ties) ? raw.ties : "bonus", soak: names(raw?.soak).slice(0, MARK_LIMITS.soak),
    marks: {
      steps: (Array.isArray(raw?.marks?.steps) ? raw.marks.steps : []).slice(0, MARK_LIMITS.steps)
        .map((s: any) => ({ at: line(s?.at, RULE_LIMITS.name), n: Math.round(clampNumber(s?.n, 0, MARK_LIMITS.n, 1)) })).filter((s: MarkStep) => s.at),
      below: Math.round(clampNumber(raw?.marks?.below, 0, MARK_LIMITS.n, 1)), every: Math.round(clampNumber(raw?.marks?.every, 0, MARK_LIMITS.every, 0)),
    },
    armorDoes: ARMOR_DOES.includes(raw?.armorDoes) ? raw.armorDoes : raw?.armor ? "step" : "off", armorBy: line(raw?.armorBy, 40),
    armor: line(raw?.armor, RULE_LIMITS.name),
    armorPc: ARMOR_WAYS.includes(raw?.armorPc) ? raw.armorPc : "ask", armorNpc: ARMOR_WAYS.includes(raw?.armorNpc) ? raw.armorNpc : "auto",
    down: Object.fromEntries(TOKEN_KINDS.map(k => [k, cleanDown(raw?.down?.[k])])) as DownRules };
}

/** A converter script, or null when there's none (or it's too big to be one). */
export function cleanConverter(raw: any): SheetConverter | null {
  const code = typeof raw?.code === "string" ? raw.code : "";
  if (!code.trim() || code.length > CONVERTER_CHARS) return null;
  const kinds = someKinds(raw?.for);
  return { name: line(raw?.name, 80) || "converter.js", code, ...(kinds ? { for: kinds } : {}) };
}
/**
 * The converters, in order, within limits: each name once (a later one of the same name is left out), as many as fit. `legacy`
 * is the one converter systems kept before there could be several.
 */
export function cleanConverters(raw: unknown, legacy?: unknown): SheetConverter[] {
  const out: SheetConverter[] = [], seen = new Set<string>();
  let chars = 0;
  for (const r of Array.isArray(raw) ? raw : legacy ? [legacy] : []) {
    const c = cleanConverter(r);
    if (!c || seen.has(c.name.toLowerCase()) || out.length >= CONVERTERS.count || chars + c.code.length > CONVERTERS.chars) continue;
    seen.add(c.name.toLowerCase());
    chars += c.code.length;
    out.push(c);
  }
  return out;
}

/** A model sheet as it came in, or null. */
export function cleanSheetModel(raw: any): SheetModel | null {
  const asset = Number(raw?.asset);
  if (!Number.isSafeInteger(asset) || asset <= 0 || (raw?.type !== "pdf" && raw?.type !== "json")) return null;
  return { asset, title: line(raw?.title, 200) || "sheet", type: raw.type };
}

/** How many bestiaries a system names, and how many a table adds. */
export const MAX_BESTIARIES = 5;
/** One anyone can open, as a system file names it: a link, or a library file its owner shares on the bestiary shelf. */
export type SharedBestiary = string | { asset: number; title: string };
/** Where a bestiary is: on the web, or in a library: of someone who runs the table, or any on the shelf (`of`: the key of the one it's a copy of, not read any more). */
export type BestiarySource = { link: string } | { asset: number; title: string; of?: string };
export const bestiaryKey = (b: BestiarySource) => ("link" in b ? b.link : `#${b.asset}`);

export const sourceOf = (b: SharedBestiary): BestiarySource => (typeof b === "string" ? { link: b } : b);
/** As a system file names it. */
export const sharedOf = (b: BestiarySource): SharedBestiary => ("link" in b ? b.link : { asset: b.asset, title: b.title });

/** A library file, by its number. */
function cleanAsset(b: any): { asset: number; title: string } | null {
  const asset = Number(b?.asset);
  return Number.isSafeInteger(asset) && asset > 0 ? { asset, title: line(b.title, 200) || "bestiary" } : null;
}
/** Each once; older systems had one link, `bestiary`. */
function cleanBestiaries(raw: unknown, legacy?: unknown): SharedBestiary[] {
  const out = new Map<string, SharedBestiary>();
  for (const b of Array.isArray(raw) ? raw : [raw ?? legacy]) {
    const one = cleanFileLink(b) || cleanAsset(b);
    if (one && out.size < MAX_BESTIARIES && !out.has(bestiaryKey(sourceOf(one)))) out.set(bestiaryKey(sourceOf(one)), one);
  }
  return [...out.values()];
}
function cleanOwnBestiaries(raw: unknown, legacy?: unknown): BestiarySource[] {
  const out = new Map<string, BestiarySource>();
  for (const b of Array.isArray(raw) ? raw : legacy ? [legacy] : []) {
    const link = cleanFileLink(b?.link), of = /^#[1-9]\d{0,15}$/.test(b?.of) ? b.of as string : cleanFileLink(b?.of), asset = cleanAsset(b);
    const one: BestiarySource | null = link ? { link } : asset && { ...asset, ...(of ? { of } : {}) };
    if (one && out.size < MAX_BESTIARIES && !out.has(bestiaryKey(one))) out.set(bestiaryKey(one), one);
  }
  return [...out.values()];
}
/** The bestiaries a table plays with, each once: its system's (but for those it has a copy of), then its own. */
export function bestiariesOf(system: Pick<System, "bestiaries" | "ownBestiaries">): BestiarySource[] {
  const own = system.ownBestiaries ?? [], had = new Set(own.flatMap(b => ("link" in b || !b.of ? [bestiaryKey(b)] : [bestiaryKey(b), b.of])));
  return [...(system.bestiaries ?? []).map(sourceOf).filter(b => !had.has(bestiaryKey(b))), ...own];
}

/** The model sheets by kind; `legacy`, the one model systems kept before there was one for each kind, serves them all. */
export function cleanSheetModels(raw: unknown, legacy?: unknown): SheetModels {
  const out: SheetModels = {}, one = cleanSheetModel(legacy);
  for (const k of TOKEN_KINDS) {
    const m = raw && typeof raw === "object" ? cleanSheetModel((raw as Record<string, unknown>)[k]) : one;
    if (m) out[k] = m;
  }
  return out;
}

/** The effects every critical puts on, within limits: each name once. */
export function cleanCritPuts(raw: unknown): CritPut[] {
  const out: CritPut[] = [];
  for (const x of (Array.isArray(raw) ? raw : []) as any[]) {
    const name = line(x?.name, LIMITS.effectName), turns = line(typeof x?.turns === "number" ? String(x.turns) : x?.turns, 12).replace(/\s/g, "").toLowerCase();
    if (!name || out.length >= MAX_CRIT_PUTS || out.some(y => y.name.toLowerCase() === name.toLowerCase())) continue;
    out.push({ name, ...(isDuration(turns) && turns !== "0" ? { turns } : {}) });
  }
  return out;
}
/** Those an attack with these effects gets: none when it has a critical's own, nor one it puts on any it hits. */
export const critPutsFor = (c: Criticals, own: { name: string; crit?: boolean }[]): CritPut[] =>
  own.some(e => e.crit) ? [] : c.puts.filter(p => !own.some(e => e.name.toLowerCase() === p.name.toLowerCase()));

/** Within limits, whatever came in. */
export function cleanSystem(raw: any): System {
  const c = raw?.criticals ?? {}, d = DEFAULT_SYSTEM.criticals, bool = (v: unknown, or: boolean) => (typeof v === "boolean" ? v : or);
  const r = raw?.rolls ?? {}, whole = (v: unknown, min: number, max: number, or: number) => Math.round(clampNumber(v, min, max, or));
  const die: number = MAIN_DICE.includes(r.die) ? r.die : D20.die;
  const rolls: Rolls = {
    count: whole(r.count, 1, 5, D20.count), die, way: ROLL_WAYS.includes(r.way) ? r.way : D20.way,
    success: whole(r.success, 2, die, Math.ceil(die / 2)), advantage: bool(r.advantage, D20.advantage), luck: r.luck === "count" ? "count" : "cancel",
    luckDice: whole(r.luckDice, 1, 5, D20.luckDice), explode: bool(r.explode, D20.explode),
  };
  const [from, to] = threats(rolls), m = raw?.measures ?? {}, actions = cleanActionRules(raw?.actions), bestiaries = cleanBestiaries(raw?.bestiaries, raw?.bestiary), ownBestiaries = cleanOwnBestiaries(raw?.ownBestiaries, raw?.bestiaryFile);
  return {
    name: line(raw?.name, LIMITS.systemName),
    rolls, measures: { unit: m.unit === "m" ? "m" : "ft", diagonals: DIAGONALS.includes(m.diagonals) ? m.diagonals : "one" },
    effects: cleanTableEffects(raw?.effects),
    holds: cleanHolds(raw?.holds),
    converters: cleanConverters(raw?.converters, raw?.converter),
    models: cleanSheetModels(raw?.models, raw?.model),
    turns: cleanTurns(raw?.turns),
    vision: cleanVision(raw?.vision),
    actions, ...(bestiaries.length ? { bestiaries } : {}), ...(ownBestiaries.length ? { ownBestiaries } : {}),
    targets: {
      players: PLAYER_TARGETS.includes(raw?.targets?.players) ? raw.targets.players : "apply",
      defense: defenses(raw?.targets?.defense), beats: raw?.targets?.beats === "gt" ? "gt" : "ge", margin: whole(raw?.targets?.margin, 0, 99, 0),
      ...cleanRules(raw?.targets, pinnedPicks(actions), actions.lists),
    },
    criticals: {
      threat: whole(c.threat, from, to, bestOf(rolls)), sheetThreat: bool(c.sheetThreat, d.sheetThreat),
      effect: CRIT_EFFECTS.includes(c.effect) ? c.effect : d.effect,
      times: Math.round(clampNumber(c.times, 2, 10, d.times)), sheetTimes: bool(c.sheetTimes, d.sheetTimes),
      confirm: bool(c.confirm, d.confirm), missOn1: bool(c.missOn1, d.missOn1), hitOnBest: bool(c.hitOnBest, d.hitOnBest), extra: bool(c.extra, d.extra),
      type: line(c.type, RULE_LIMITS.name), puts: cleanCritPuts(c.puts),
    },
  };
}

/** Between which numbers the main dice may be a critical. */
export const threats = ({ way, count, die }: Rolls): [number, number] => (way === "under" ? [count, count * die - 1] : [count + 1, count * die]);
/** The best the main dice can show, and the worst. */
export const bestOf = ({ way, count, die }: Rolls) => (way === "under" ? count : count * die);
export const worstOf = ({ way, count, die }: Rolls) => (way === "under" ? count * die : count);

// ------------------------------------------------------------------ checks
/** Advantage, or disadvantage; or how many levels of it (below 0: worse). */
export type Luck = "adv" | "dis" | null;
/** How many things make a roll better, and worse. */
export type Lucks = { better: number; worse: number };
const levelOf = (l: Luck | number) => (l === "adv" ? 1 : l === "dis" ? -1 : l ?? 0);
/** What the things that make a roll better and worse leave of it, as the table counts them: levels, below 0 worse. */
export function netLuck(r: Rolls, ...all: (Lucks | undefined)[]): number {
  if (!r.advantage) return 0;
  const better = all.reduce((n, l) => n + (l?.better ?? 0), 0), worse = all.reduce((n, l) => n + (l?.worse ?? 0), 0);
  if (r.luck === "cancel") return better && worse ? 0 : better ? 1 : worse ? -1 : 0;
  return Math.max(-MAX_LUCK, Math.min(MAX_LUCK, better - worse));
}
const signed = (n: number) => (n === 0 ? "" : n > 0 ? `+${n}` : String(n));

/** The main dice; of a pool, one of them. */
export function mainDice({ way, count, die }: Rolls, luck: Luck | number = null): string {
  if (way === "pool") return `1d${die}`;
  const n = levelOf(luck);
  return n ? `${count + Math.abs(n)}d${die}${n > 0 === (way === "total") ? "kh" : "kl"}${count}` : `${count}d${die}`;
}
/** What's rolled for a number: a bonus, what it must be under, or how many dice. */
export function checkRoll(r: Rolls, n: number, luck: Luck | number = null): string {
  return r.way === "pool" ? `${Math.max(1, n + levelOf(luck) * r.luckDice)}d${r.die}${r.explode ? "!" : ""}>=${r.success}` : r.way === "under" ? `${mainDice(r, luck)}<=${Math.max(0, n)}` : mainDice(r, luck) + signed(n);
}
/** A bonus, a number to be under, how many dice: to show what a check looks like. */
export const CHECK_EXAMPLE: Record<RollWay, number> = { total: 5, under: 45, pool: 6 };
/** What a sheet says of a critical is of a d20. */
export const isD20 = (r: Rolls) => r.way === "total" && r.count === 1 && r.die === 20;
/** Dice that begin with the main ones, with advantage or disadvantage (a pool: more dice, or fewer); null: they don't. */
export function lucky(r: Rolls, dice: string, luck: Luck | number): string | null {
  const m = /^\s*(\d*)d(\d+)(?!\d|[kd])/i.exec(dice);
  if (m && r.way === "pool") return Number(m[2]) === r.die && />=?\s*\d+\s*$/.test(dice) ? `${Math.max(1, Number(m[1] || 1) + levelOf(luck) * r.luckDice)}d${m[2]}${dice.slice(m[0].length)}` : null;
  return m && Number(m[1] || 1) === r.count && Number(m[2]) === r.die ? mainDice(r, luck) + dice.slice(m[0].length) : null;
}
/** A sheet's "1d20+7" is its number's check (sheets are read as if every game had a d20); other dice stay as they are. */
export function sheetRoll(r: Rolls, dice: string, luck: Luck | number = null): string {
  // (a JSON sheet's "+7" comes with the table's own main dice)
  const own = r.way === "total" ? null : /^\d*d(\d+)([+-]\d+)$/i.exec(dice);
  if (own && dice.startsWith(mainDice(r))) return checkRoll(r, Number(own[2]), luck);
  const m = /^1?d20([+-]\d+)?$/i.exec(dice);
  return m ? checkRoll(r, Number(m[1] ?? 0), luck) : (luck ? lucky(r, dice, luck) : null) ?? dice;
}
/** The table's check with a sheet roll's number ("+7", "1d20+7"); what the sheet already wrote against a number stays. */
export function testOf(r: Rolls, roll: string, luck: Luck | number = null): string {
  const dice = roll.replace(/\s/g, "");
  if (r.way !== "total" && /[<>]=?\d+$/.test(dice)) return (luck ? lucky(r, dice, luck) : null) ?? dice;
  return checkRoll(r, Number(/^[+-]?\d+$/.test(dice) ? dice : /[+-]\d+$/.exec(dice)?.[0] ?? 0), luck);
}
/** What was written to roll: "+7" is a check ("45" and "6" too, when it's under a number or a pool); "adv" and "dis" change it. */
export function readRoll(r: Rolls, text: string): string {
  const t = text.trim(), m = r.way === "pool" && !r.advantage ? null : /^(adv|dis)(?:antage|advantage)?(?=[\s\d+-]|$)\s*/i.exec(t);
  const luck = m && (m[1]!.toLowerCase() as "adv" | "dis"), rest = t.slice(m?.[0].length ?? 0);
  const n = (r.way !== "total" ? /^[+-]?\s*\d{1,4}(?=\s|$)/ : luck ? /^[+-]?\s*\d{1,4}(?=[\s+-]|$)/ : /^[+-]\s*\d{1,4}(?=[\s+-]|$)/).exec(rest)?.[0];
  if (n !== undefined) return checkRoll(r, Number(n.replace(/\s/g, "")), luck) + rest.slice(n.length);
  if (!luck) return t;
  return r.way !== "pool" && /^(?!\d*d\d)(?!\d)/i.test(rest) ? `${mainDice(r, luck)} ${rest}`.trim() : lucky(r, rest, luck) ?? t;
}

/** An attack's own: what the sheet says, and what the table counts of it. */
export const critOf = ({ threat, sheetThreat, times, sheetTimes }: Criticals, sheet: { threat: number; times: number }) => ({
  threat: sheetThreat ? Math.min(threat, sheet.threat) : threat,
  times: sheetTimes && sheet.times !== 2 ? sheet.times : times,
});

const TERM = /([+-]?)\s*(?:(\d*)d(\d+|%|f)((?:r<?=?\d+|!\d*|(?:kh|kl|dh|dl)\d+|f\d+)*)|(\d+))/gi;
/** How the damage of a critical is rolled; `times`: what its total is multiplied by. */
export function criticalDamage(damage: string, effect: CritEffect, times: number): { roll: string; times: number } {
  if (effect === "none") return { roll: damage, times: 1 };
  if (effect === "total") return { roll: damage, times };
  let most = 0;
  const roll = damage.replace(TERM, (whole, sign: string, count: string, sides: string, mods: string, plain: string | undefined) => {
    if (plain !== undefined) return effect === "all" ? `${sign}${Number(plain) * times}` : whole;
    const n = Number(count) || 1, k = /(kh|kl|dh|dl)(\d+)/i.exec(mods), face = /^f$/i.test(sides) ? 1 : sides === "%" ? 100 : Number(sides);
    const kept = !k ? n : /^k/i.test(k[1]!) ? Math.min(n, Number(k[2])) : Math.max(0, n - Number(k[2]));
    if (effect === "most") { if (sign !== "-") most += kept * face; return whole; }
    return `${sign}${n * times}d${sides}${mods}`;
  });
  return { roll: most ? `${roll}+${most * (times - 1)}` : roll, times: 1 };
}

/** What's written as an attack's own critical damage: dice ("4d6+5") in place of what the table's rule gives, or, after a "+" ("+1d10"),
 *  dice added to it once, not multiplied. `damage`: the attack's, as it's rolled. "": nothing of its own to roll. */
export function ownCritical(damage: string, own: string, effect: CritEffect, times: number): string {
  const said = own.trim();
  if (!said.startsWith("+")) return said;
  const c = criticalDamage(damage.replace(/\s+\p{L}{3,}.*$/u, "").trim(), effect, times), added = said.slice(1).trim();
  if (!c.roll || !added) return "";
  return `${c.times === 1 ? c.roll : `(${c.roll})*${c.times}`}${added.startsWith("-") ? "" : "+"}${added}`;
}

/** Whether a critical multiplies all of an attack's damage, its "Extra damage" and parts added by hand too; the other ways add those once. */
export const critMultipliesAll = (effect: CritEffect) => effect === "total" || effect === "all";

/** Rollem (Discord) rolls: "[2d20dl1+35 Pancada] [3d6+12 Essência]" → each group's dice and label; "3#d20" repeats a group.
 * Null when the text isn't only such groups. */
export function rollemGroups(text: string): { dice: string; label: string }[] | null {
  const t = text.trim();
  if (!/^(\[[^[\]]+\]\s*)+$/.test(t)) return null;
  const out: { dice: string; label: string }[] = [];
  for (const [, inner] of t.matchAll(/\[([^[\]]+)\]/g)) {
    const g = /^\s*(?:(\d{1,2})#)?\s*([\dd+\-*/()!%FkhlrHL<>=]*\d[\dd+\-*/()!%FkhlrHL<>=]*)(?:\s+([^]*))?$/.exec(inner!);
    if (!g || !/d/i.test(g[2]!) && !/^\d/.test(g[2]!)) return null;
    for (let i = 0; i < Math.min(Number(g[1]) || 1, 10); i++) out.push({ dice: g[2]!, label: (g[3] ?? "").trim() });
  }
  return out.length ? out : null;
}

/** What the pop-up of a roll opens as: an attack, a healing (both on targets), a saving throw (a test, no targets) or effects alone (on targets, no dice). */
export type AimWay = TargetWay | "save" | "effect";
/** A roll that opens the pop-up: only "/r atk 2d6+4 Sword", "/r heal 2d8", "/r save Fortitude" and "/r effect Net" (dice and label optional). */
export function aimedRoll(text: string): { way: AimWay; dice: string; label: string; hit?: string; threat?: number } | null {
  const m = /^\/(?:r|roll)\s+(atk|attack|heal|save|effect)(?:\s+([^]*))?$/i.exec(text.trim());
  if (!m) return null;
  const word = m[1]!.toLowerCase(), way: AimWay = word === "heal" ? "heal" : word === "save" ? "save" : word === "effect" ? "effect" : "hurt", rest = (m[2] ?? "").trim();
  if (way === "save" || way === "effect") return { way, dice: "", label: rest };
  const groups = rollemGroups(rest);
  if (groups) {
    // Rollem: "[test label] [damage label] [more…]": an attack's first is its test, the second its damage; a heal's first is its dice
    const [first, second, ...others] = groups, test = way === "hurt" && groups.length > 1 ? first! : null, dmg = test ? second! : first!;
    const labels = [test?.label, dmg.label, ...(test ? others : [second, ...others]).filter(Boolean).map(g => `[${g!.dice}${g!.label ? ` ${g!.label}` : ""}]`)];
    const threat = Number(/\bcr[ií]t(?:ico|ical)?\s*(\d{1,3})\b/i.exec(test?.label ?? "")?.[1]) || undefined;
    return { way, dice: dmg.dice, label: labels.filter(Boolean).join(" ").trim(), ...(test ? { hit: test.dice } : {}), ...(threat ? { threat } : {}) };
  }
  const d = /^((?:max|min|avg)\s*\([\dd+\-\s]*\)|[\dd+\-*/()!]*\d)(?:\s+([^]*))?$/i.exec(rest);
  return d && /\d/.test(d[1]!) ? { way, dice: d[1]!, label: (d[2] ?? "").trim() } : { way, dice: "", label: rest };
}
