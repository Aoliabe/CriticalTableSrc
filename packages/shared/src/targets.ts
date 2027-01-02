// targets.ts — a roll that changes tokens: damage or healing on the targets someone picked, on the resources the master made
// targetable (System -> Resources). Nothing here knows "HP": a resource is whatever the master named.
import type { ChatMessage, RolledDice } from "./chat";
import type { Resource, ResourceValue } from "./tokens";
import type { EffectUntil, TurnHurt, Vars } from "./effectResources";
import { rulesWithWords, type Texts } from "./effectTexts";
import type { Effect } from "./fight";
import type { TurnCost } from "./turns";
import type { Lucks } from "./system";
import { mathOf } from "./formula";

/** Hurt takes away, heal gives back. */
export type TargetWay = "hurt" | "heal";
/**
 * One resource of one target. `delta`: how much it really changed (healing stops at the max), kept to undo it; only those who run
 * the table get it, so a player doesn't learn a monster's HP. `hidden`: a token the players don't see.
 */
export type Hit = {
  token: string; name: string; res: number; resName: string; delta?: number; hidden?: true;
  /** with an attack roll: whether it hit this target (a critical multiplies the damage by `times`) */
  outcome?: Outcome; times?: number;
  /** an effect's miss chance (%) and the d100 rolled for it: at or under it, the attack missed anyway */
  chance?: { of: number; rolled: number };
  /** the attack's roll that counts for it, by its levels better or worse, when it isn't the one shown first (`attack.others`) */
  net?: number;
  /** what the roller multiplied it by for this target (a save for half, a weak spot) */
  factor?: number;
  /** the target made its saving throw: it takes the table's share of a save, and its effects as the table says (System -> Rolls) */
  saved?: true;
  /** how far its save passed or failed, when that's one of the table's degrees (kept as it was then) */
  degree?: SaveDegree;
  /** armor may drop this target's marks one threshold step ("can": its controller may spend it; "used": spent, or asked for) */
  armor?: "can" | "used";
  /** the target hasn't the defense the attack was against: the table's first was used instead (its name) */
  against?: string;
  /** the saving throw its controller (or the master) rolled for the roll's `save` */
  rolled?: { total: number; expression: string } & RolledDice;
  /** a reaction its controller used on it (a sheet entry's "when hit"): halves the damage or takes `n` off, paying `costs` */
  react?: HitReact;
  /** an opposed roll: what this target rolled against the roller's test (`name`: the sheet roll it used); `mine`: the roller's total
   *  after rolling a tie again (`mineDice`: its dice); `ties`: how many times it was a tie */
  opposed?: { total: number; expression: string; name?: string; mine?: number; mineDice?: RolledDice; ties?: number } & RolledDice;
};
/** An attack's roll at some levels better (or worse). */
export type AttackRoll = { net: number; expression: string; total: number; natural?: number } & RolledDice;
/** The attack's roll that counts for a target: the one shown first, or its own (better, or worse, for it). */
export function attackFor(a: NonNullable<Targeted["attack"]>, h: Pick<Hit, "net">): { expression: string; total: number; natural?: number } & RolledDice {
  return (h.net === undefined ? undefined : a.others?.find(o => o.net === h.net)) ?? a;
}
/** half or cut: less damage, paid when the roll goes on; defense: its defense `n` higher for this attack (Armadura arcana), paid when used */
export const REACT_DOES = ["half", "cut", "defense"] as const;
export type HitReact = { name: string; does: (typeof REACT_DOES)[number]; n?: number; costs?: { res: number; n: number }[]; effect?: string };
/** What a reaction leaves of a token's share of the damage. */
export const reacted = (share: number, r: HitReact) => (r.does === "half" ? Math.floor(share / 2) : r.does === "cut" ? Math.max(0, share - Math.max(0, r.n ?? 0)) : share);
/** How much higher a token's defense is: the biggest of its effects' `guard` (a reaction that lasts) and the reaction it used on this roll. */
export const guardOf = (effects: readonly { guard?: number }[] | undefined, react?: HitReact) =>
  Math.max(0, ...(effects ?? []).map(e => e.guard ?? 0), react?.does === "defense" ? react.n ?? 0 : 0);
/** How long a reaction that raises the defense lasts (System -> Rolls): this attack only, or until its bearer's next turn. */
export const GUARD_LASTS = ["attack", "turn"] as const;
export type GuardLasts = (typeof GUARD_LASTS)[number];
/** Who wins an opposed roll's tie (System -> Rolls): the higher bonus (still even: roll again), the roller, the target, or roll again. */
export const TIES = ["bonus", "roller", "target", "again"] as const;
export type Ties = (typeof TIES)[number];
/** A roll's bonus: the sum of its plain numbers ("1d20+5-1" → 4). */
export const bonusOf = (expression: string) =>
  [...expression.replace(/\s+/g, "").replace(/\d*d(\d+|%|F)[a-z!<>=\d]*/gi, "").matchAll(/([+-]?)(\d+)/g)].reduce((n, x) => n + (x[1] === "-" ? -1 : 1) * Number(x[2]), 0);
/** The number a roll is against, read off its expression: "1d100<=45" under it; "5d10>=8" a pool, its total the dice that made it. */
export function goalIn(expression: string): { op: "<=" | ">="; value: number } | null {
  const m = /(<=?|>=?)(\d+)$/.exec(expression.replace(/\s+/g, ""));
  if (!m) return null;
  const op = m[1]!.startsWith("<") ? "<=" as const : ">=" as const;
  return { op, value: Number(m[2]) + (m[1]!.length > 1 ? 0 : op === "<=" ? -1 : 1) };
}
/** How good a test is before it's rolled: its bonus, the number it must be under, or how many dice its pool has. */
export function skillOf(expression: string): number {
  const g = goalIn(expression);
  return !g ? bonusOf(expression) : g.op === "<=" ? g.value : Number(/^\s*(\d+)d/i.exec(expression)?.[1] ?? 1);
}
/** What a saving throw leaves of the damage. */
export const SAVES = ["half", "quarter", "none", "full"] as const;
export type SaveRule = (typeof SAVES)[number];
/** What a saving throw does to the roll's effects: none put, all put, or put for half their turns (rounded up). */
export const SAVE_EFFECTS = ["none", "all", "half"] as const;
export type SaveEffects = (typeof SAVE_EFFECTS)[number];
/** The turns an effect lasts on a target that saved; null: it isn't put. */
export const turnsOnSave = (turns: number | null, way: SaveEffects): number | null | undefined =>
  way === "none" ? undefined : way === "half" && turns ? Math.ceil(turns / 2) : turns;
export const SAVE_FACTOR: Record<SaveRule, number> = { half: 0.5, quarter: 0.25, none: 0, full: 1 };
/** Who rolls the saving throws a roll asks for: the master ticks "Saved" by hand, or each target's controller rolls it (NPCs: the master). */
export const SAVE_BY = ["hand", "targets"] as const;
export type SaveBy = (typeof SAVE_BY)[number];
/** On a saving throw made: nothing happens, half the damage, or what the table says (System -> Rolls). */
export const SAVE_OUTCOMES = ["none", "half", "partial"] as const;
/** A roll's saving throw: its name ("Reflexos"), the DC to reach, what a save does; `ask`: the targets that haven't rolled it yet;
 *  `auto`: the roll is put on them once all have (no master approval needed). */
export type RollSave = { name: string; dc: number; onSuccess?: (typeof SAVE_OUTCOMES)[number]; ask: string[]; auto?: true } & SaveOutcomeSaid;
/** A success as an outcomes list says it (System -> Lists): its name, what's left of the damage ("%Dano/2": any name that isn't
 *  one of the target's resources is the damage), which of the effects stay. */
export type SaveOutcomeSaid = { outcome?: string; left?: string; effects?: SaveEffects };
/** What a save leaves of `total` damage, as a share (`look`: the target's resources by name, null when it hasn't one). */
export function outcomeShare(left: string, total: number, look: (name: string) => number | null): number {
  if (total <= 0) return 1;
  const f = mathOf(left, name => look(name) ?? total);
  return f === null ? 1 : Math.max(0, Math.min(10, f / total));
}
/** Whether a saving throw made it: rolled under a number or in a pool, by its own goal (a pool's successes against the DC); else total ≥ DC. */
export function saveMade(r: { total: number; goal?: { each?: true; passed: boolean } }, dc: number): boolean {
  if (r.goal?.each) return r.total >= Math.max(1, dc);
  return r.goal ? r.goal.passed : r.total >= dc;
}
/** By how much a saving throw passed (or, below 0, failed): in a pool, by how many successes; rolled under a number, how far under it. */
export function saveMargin(r: { total: number; goal?: { op?: string; value?: number; each?: true; passed: boolean } }, dc: number): number {
  if (r.goal?.each) return r.total - Math.max(1, dc);
  if (r.goal) return r.goal.op === "<=" ? (r.goal.value ?? 0) - r.total : r.total - (r.goal.value ?? 0);
  return r.total - dc;
}
/** What a degree leaves of the damage. */
export const DEGREE_DAMAGE = { none: 0, half: 0.5, full: 1, double: 2 } as const;
export type DegreeDamage = keyof typeof DEGREE_DAMAGE;
/** A degree of a saving throw (System -> Rolls): passed (or failed) by `by` or more. What it doesn't say is as any save passed (or failed). */
export type SaveDegree = { name: string; made: boolean; by: number; damage?: DegreeDamage; effects?: SaveEffects };
export const MAX_DEGREES = 6;
/** The degrees a system file or the form holds: a name each, once. */
export function cleanDegrees(raw: unknown): SaveDegree[] {
  const out: SaveDegree[] = [];
  for (const d of (Array.isArray(raw) ? raw : []) as any[]) {
    const name = typeof d?.name === "string" ? d.name.replace(/\s+/g, " ").trim().slice(0, 40) : "", by = Math.round(Number(d?.by));
    if (!name || out.length >= MAX_DEGREES || out.some(x => x.name.toLowerCase() === name.toLowerCase())) continue;
    out.push({ name, made: d.made === true, by: Number.isFinite(by) ? Math.max(1, Math.min(99, by)) : 1,
      ...(Object.keys(DEGREE_DAMAGE).includes(d.damage) ? { damage: d.damage as DegreeDamage } : {}), ...(SAVE_EFFECTS.includes(d.effects) ? { effects: d.effects as SaveEffects } : {}) });
  }
  return out;
}
/** The degree a saving throw comes to: the farthest one its margin reaches; none: just passed, or failed. */
export const degreeOf = (degrees: SaveDegree[], made: boolean, margin: number): SaveDegree | undefined =>
  degrees.filter(d => d.made === made && Math.abs(margin) >= d.by).sort((a, b) => b.by - a.by)[0];
/** What a save leaves of the damage, of 1: passed, what the roll says (`left`), or less if its degree says so; failed, all of it or its degree's. */
export function saveShare(h: Pick<Hit, "saved" | "degree">, left: number): number {
  const by = h.degree?.damage && DEGREE_DAMAGE[h.degree.damage];
  return h.saved ? Math.min(left, by ?? left) : by ?? 1;
}
/** What a save leaves of the roll's effects on a target: each degree's own effect first, then what the degree says, then what the
 *  roll's own save says of them (`said`), then what the table does. */
export function effectsLeft(effects: RollEffect[], h: { saved?: boolean; degree?: SaveDegree }, said: SaveEffects | undefined, table: SaveEffects): RollEffect[] {
  const d = h.degree, same = (x: { name: string }, y: { name: string }) => x.name.toLowerCase() === y.name.toLowerCase();
  if (!h.saved && !d) return effects;
  const left = effects.flatMap((e): RollEffect[] => {
    const own = d && e.onDegree?.find(x => x.degree.toLowerCase() === d.name.toLowerCase()), keeps = { vars: e.vars, texts: e.texts, dc: e.dc };
    if (own) return [{ name: own.name, turns: own.turns, ...(own.until ? { until: own.until } : {}), ...keeps }];
    if (d?.effects === "none") return [];
    if (h.saved && e.onSave) return said === "none" && !d?.effects ? [] : [{ ...e.onSave, ...keeps }];
    const turns = turnsOnSave(e.turns, d?.effects ?? (h.saved ? said ?? table : "all"));
    return turns === undefined ? [] : [{ ...e, turns }];
  });
  return left.filter((e, i) => left.findIndex(x => same(x, e)) === i);      // "if resisted" is one for all the action puts
}
/** A roll's effects for one target: those of a critical only when the attack crit it, and there they stand for the same effect of any hit. */
export function effectsOn(effects: RollEffect[], crit: boolean): RollEffect[] {
  const own = crit ? effects.filter(e => e.crit) : [];
  return effects.filter(e => (e.crit ? crit : !own.some(x => x.name.toLowerCase() === e.name.toLowerCase())));
}
/** What the roller may multiply a target's share by. */
export const FACTORS = [0, 0.5, 1, 2] as const;
export type Outcome = "hit" | "miss" | "crit";
/** An attack hits a defense at ≥ ("ge") or only above it ("gt"). */
export type Beats = "ge" | "gt";
/**
 * An effect someone put on the targets with the roll. `save`: the saving throw its targets are asked for (the action that put
 * it on says so); `onSave`: the effect put instead on a target that made it (the action's "if resisted").
 */
/** `vars`: the caster's values its formulas ask for ("5+%CHA"), sent with the roll. */
export type RollEffect = { name: string; turns: number | null; save?: string; onSave?: { name: string; turns: number | null; until?: EffectUntil }; vars?: Vars;
  /** the effect put instead on a target whose save came to one of the table's degrees */ onDegree?: { degree: string; name: string; turns: number | null; until?: EffectUntil }[];
  /** until the fight ends or the token leaves (the action's duration, else the effect's own) */ until?: EffectUntil;
  /** the words its parameters of words were told ("Elemento": fogo) */ texts?: Texts;
  /** the DC of the action that put it on: its triggers' saves use it */ dc?: number;
  /** effects the action's options put on along with it: they end with it */ with?: string[];
  /** only on the targets the attack crits */ crit?: true };
/** What a roll did to its targets. `applied`: false while the master hasn't approved it, or after it was undone. */
export type Targeted = {
  way: TargetWay; amount: number; hits: Hit[]; applied: boolean; effects?: RollEffect[];
  /** the effects it ends on those it lands on, by name or tag; not on who saved */
  remove?: string[];
  /** what became of its targets' effects: those it ended, and those they're immune to (`by`: the effect that makes them so) */
  did?: { token: string; off?: string[]; kept?: { name: string; by: string }[] }[];
  /** its effects work only inside this kept area (drawing id) */
  within?: string;
  /** the effect on its roller that keeps its effects going (its id): they end with it, and don't go on once it's over */
  held?: string;
  /** the saving throw it asks of its targets (System -> Rolls "Saving throws are rolled by": the targets); it waits for them */
  save?: RollSave;
  /** an opposed roll: its targets roll one of these against the attack test (Luta, Atletismo); `ask`: those that haven't yet;
   *  `auto`: put on them once all have */
  vs?: { names: string[]; ask: string[]; auto?: true };
  /** hit targets that may still use a reaction or take it (System -> Rolls "Hits wait for a reaction"); `auto`: put on them once all have */
  reacting?: { ask: string[]; auto?: true };
  /** the attack roll, when there was one; `defense`: what it was compared to, when the table has more than one */
  attack?: RolledDice & { defense?: string; expression: string; total: number; /** what the main dice showed, when that made it a critical */ natural?: number;
    /** better or worse: the attack as it's written, what of the roller's makes it so, and the levels of this roll */ base?: string; luck?: { better: number; worse: number }; net?: number;
    /** the same dice, better or worse, for the targets whose own effects change it */ others?: AttackRoll[];
    /** its own critical (threat, multiplier, dice): kept so it can be rolled again; `type`: see `TargetRoll` */ crit?: { threat: number; times: number; dice?: string; type?: string };
    /** with no targets: what its dice alone made of it (a critical and its multiplier, a natural miss) */ outcome?: Outcome; times?: number };
  /** what it took from its roller's sheet (ammo, charges), to give back on undo */
  spent?: CellSpent[];
  /** how many times its roller (or the master) rolled it again while it waited */
  again?: number;
  /** a critical's own damage, rolled once: on a target the attack crits, it stands for the first part (`amount`), not multiplied */
  critical?: { expression: string; total: number; max?: number } & RolledDice;
  /** the damage type, one the master named; and the most the dice could give (for "max roll" rules) */
  type?: string; element?: string; max?: number;
  /** the element's own damage, rolled apart: then `type` goes with `amount` and `element` with this */
  second?: { expression: string; total: number; max?: number } & RolledDice;
  /** more damage parts, rolled apart, each with its damage type or element */
  more?: (RolledDice & { expression: string; total: number; max?: number; kind?: string; /** a critical doesn't multiply it */ once?: true; /** only these targets take it (a mark on them) */ only?: string[] })[];
  /** only effects: no damage was rolled */
  noDamage?: boolean;
  /** attack tags the master named (melee, magic…): every part of the damage has them, for the targets' rules */
  tags?: string[];
  /** how much of its targets' flat damage reduction it ignores (999: all) */
  pierce?: number;
  /** the parts counted as attacks of their own (System -> Damage "Damage rolls"): rules, armor and marks on each */
  apart?: boolean;
  /** the map the targets are on */
  map: string;
  /** the effects it put, to take them back */
  placed?: { token: string; id: string }[];
  /** the token that rolled it, when it may pay for it: effects its targets' effects put on whoever attacks them go on it */
  roller?: string;
  /** its targets' effects that acted as it hit or missed them, as they were before, to put them back */
  fired?: { token: string; was: Effect[] }[];
  /** the tokens whose armor it spent (one each), to give back on undo */
  armored?: string[];
  /** a token that came into the kept area the roll was made with, after it */
  entered?: boolean;
  /** a saving throw an effect asked for by itself (its trigger's "save"): what happens to that effect, on `token`, when its save
   *  comes out so; its puts are this message's `effects` */
  act?: TargetAct;
  /** the messages of the saving throws its targets' effects asked for as it was applied (their ids), to withdraw with it */
  asked?: number[];
  /** a saving throw withdrawn: what asked for it was taken back */
  void?: true;
};
/** `by`: who put that effect on; `made`: it happens to who makes the save, not to who fails it. */
export type TargetAct = { token: string; id: string; name: string; by?: string; count?: number; end?: true; remove?: string[]; made?: true };
/** Whether a target escapes what a roll puts on it: it saved; of a trigger's save that rewards making it, it didn't. */
export const escapes = (t: Pick<Targeted, "act">, h: Pick<Hit, "saved">) => (t.act?.made ? !h.saved : !!h.saved);
/** What the pop-up sends: the dice without their sign, the tokens and resources it hits, and effects to put on them. */
export type TargetRoll = { way: TargetWay; dice: string; /** an attack roll, compared to each target's defense */ attack?: string;
  /** what of the roller's makes the attack (as written, neither) better, and worse: the server adds what's on each target */ luck?: Lucks;
  /** which of the table's defenses (System -> Rolls "Attacks against") it's compared to; none: the first */ defense?: string;
  /** the attack's own critical: the main dice showing `threat` or better (or less, rolling under) is one, if it hits; it multiplies by `times` */
  crit?: { threat: number; times: number; /** the critical's own damage, instead of the first part times `times` */ dice?: string;
    /** on the targets it crits, the first part's damage is of this type or element, instead of its own */ type?: string };
  type?: string; element?: string; /** attack tags (System -> Damage), for the targets' rules */ tags?: string[];
  /** how much of the targets' flat damage reduction it ignores (999: all) */ pierce?: number;
  /** the element's damage, rolled apart from the type's */ second?: string; /** per token, one of FACTORS */ factors?: Record<string, number>;
  /** more damage, each part its own dice and a damage type or element (the first part is `dice` with `type` or `element`) */
  more?: { dice: string; kind?: string; /** a critical doesn't multiply it (damage other than the main one, as System -> Criticals says) */ once?: true; /** only these targets (tokens) take it: an effect on them adds it */ only?: string[] }[];
  /** an attack that only puts effects on (a net, grease): no damage dice */
  noDamage?: boolean;
  /** what it costs the roller's turn (System -> Turn economy); an action when not said */
  cost?: TurnCost;
  /** the roller's values the effects' formulas ask for ("5+%CHA"), by name */
  vars?: Vars;
  /** the words the effects' parameters of words are told ("Elemento": "fogo, frio"), by name */
  texts?: Record<string, string>;
  /** when the table leaves it to each roll: false = type and element are counted apart */ stack?: boolean;
  /** the tokens that made their saving throw */ saved?: string[];
  /** an opposed roll: the targets roll one of these against `attack` (higher wins); no defense, no critical */ vs?: string[];
  /** a saving throw its targets roll before it's put on them (when the table has them roll it) */ save?: { name: string; dc: number; onSuccess?: (typeof SAVE_OUTCOMES)[number] } & SaveOutcomeSaid; label?: string; targets: string[]; resources: number[];
  /** `turns`: a number, or dice rolled now ("1d4") */ effects?: { name: string; turns: number | string | null; /** the saving throw against it, and the effect left on who makes it */ save?: string; onSave?: string;
    /** effects the action's options put on along with it: they end with it */ with?: string[]; /** only on the targets the attack crits */ crit?: boolean }[]; /** the action's DC: the effects keep it for their triggers' saves */ dc?: number; secret?: boolean;
  /** effects it ends on its targets, by name or tag ("Poisoned", "Magic") */ remove?: string[];
  /** the roller's token: it pays the costs, and the effects' trade-offs go on it */ roller?: string;
  /** what the roll costs the roller, by resource id: once, or also at the end of each of their turns while its effects or area last */
  costs?: RollCost[];
  /** what it takes from the roller's sheet (System -> Actions, a kind's `spends`) */ spend?: CellSpend[];
  /** the table's hold (its name) the roller keeps its effects with: concentration, sustained… */ hold?: string;
  /** the cast it's a step of (an id its caster's browser made up): its steps' effects are kept going together */ cast?: string;
  /** how long a hold with nothing put on lasts (concentration on a spell that only does damage): as an effect's `turns` */ lasts?: string;
  /** a kept area (drawing id), and the targets out of it now: the roll reaches them once they come in */ area?: string; later?: string[];
  /** the kept area reaches anyone who comes in, but these (in it now, not picked) */ anyone?: boolean; spare?: string[];
  /** the kept area's effects work only on the turns their bearer stands in it */ inside?: boolean };
/**
 * A number cell of the roller's sheet that a roll takes `n` from. `key`: its key among the sheet's values (jsonEdits.ts), "" when
 * the sheet has no such entry; `had`: what it shows, for a cell nobody typed in. `leaves`: the cell that gets as many (an empty
 * flask); `row`: what makes that entry, when the sheet hasn't it.
 */
export type CellSpend = { file: number; key: string; name: string; n: number; had: number; leaves?: { key: string; name: string; had: number; row?: Record<string, string> } };
/** One that was taken: `took` of the `n`, and what was left. `back`: given back since. */
export type CellSpent = CellSpend & { character: number; took: number; left: number; back?: true };
const CELL = /^[^|]{1,180}\|c:[^|]{1,80}$/;
/** As sent by a browser; one that makes no sense is left out. */
export function cleanSpends(raw: unknown): CellSpend[] {
  const text = (v: unknown, most: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, most) : "");
  const amount = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.max(0, Math.min(n, 999_999)) * 100) / 100 : 0; };
  return (Array.isArray(raw) ? raw : []).slice(0, MAX_COSTS).flatMap((c): CellSpend[] => {
    const file = Number(c?.file), n = amount(c?.n), name = text(c?.name, 80), key = typeof c?.key === "string" ? c.key : "";
    if (!Number.isSafeInteger(file) || file < 1 || !n || !name || (key && !CELL.test(key))) return [];
    const l = c.leaves, id = typeof l?.key === "string" && CELL.test(l.key) ? (l.key as string).split("|")[0]! : "", row: Record<string, string> = {};
    for (const part of ["new", "from", "label"]) { const v = l?.row?.[`${id}|${part}`]; if (typeof v === "string") row[`${id}|${part}`] = text(v, 200); }
    const leaves = id && text(l.name, 80) ? { key: l.key as string, name: text(l.name, 80), had: amount(l.had), ...(Object.keys(row).length ? { row } : {}) } : undefined;
    return [{ file, key, name, n, had: amount(c.had), ...(leaves ? { leaves } : {}) }];
  });
}
/** "-1 Flechas (20) → 19", for the chat; with `warn`, what was missing too. */
export const spentText = (spent: Pick<CellSpent, "name" | "n" | "took" | "left" | "leaves">[], warn = false) => spent.map(s =>
  (s.took || !warn ? `-${s.took} ${s.name} → ${s.left}` : s.name) + (warn && s.took < s.n ? ` ⚠ ${s.took}/${s.n}` : "") + (s.leaves && s.took ? `, +${s.took} ${s.leaves.name}` : "")).join(" · ");
export type RollCost = { res: number; n: number; each?: boolean };
export const MAX_COSTS = 4;
/** What a token can pay of some costs, in their order: never more than it has left (0 of a resource it lacks). */
export function costsWithin<C extends { res: number; n: number }>(costs: readonly C[], res: Record<string, { v: number | null; m: number | null } | undefined>): C[] {
  const left = new Map<number, number>();
  return costs.map(c => {
    const has = left.get(c.res) ?? Math.max(0, res[c.res]?.v ?? res[c.res]?.m ?? 0), n = Math.min(has, c.n);
    left.set(c.res, has - n);
    return { ...c, n };
  });
}

/** Who may change tokens they can't edit with a roll: at once, or once the master approves. */
export const PLAYER_TARGETS = ["apply", "approve"] as const;
export type PlayerTargets = (typeof PLAYER_TARGETS)[number];

export const MAX_TARGETS = 30;

/**
 * "/r -2d6+4 sword" is damage and "/r +2d8+2" healing: a roll that starts with a sign and has dice. `dice` is the roll without
 * its sign. "/r +7" is a check, not this.
 */
export function signedDice(text: string): { way: TargetWay; dice: string } | null {
  const m = /^\/(?:r|roll)\s+([+-])\s*(\d*d\d[^]*)$/i.exec(text.trim());
  return m ? { way: m[1] === "-" ? "hurt" : "heal", dice: m[2]!.trim() } : null;
}

/** A resource after `amount` of damage or healing: healing stops at the max (if it has one); damage has no floor. */
export function afterHit(r: ResourceValue | undefined, way: TargetWay, amount: number): ResourceValue | null {
  const from = r?.v ?? r?.m ?? null;
  if (from === null) return null;                                   // nothing there to change
  const n = Math.max(0, Math.round(amount));
  const to = way === "hurt" ? from - n : r?.m != null ? Math.max(from, Math.min(r.m, from + n)) : from + n;
  return { v: to, m: r?.m ?? null };
}

/** Whether an attack of `total` hits a defense of `defense`; `margin` above it (0 = never) is a critical. */
export function outcomeOf(total: number, defense: number, beats: Beats, margin: number): Outcome {
  if (beats === "gt" ? total <= defense : total < defense) return "miss";
  return margin > 0 && total >= defense + margin ? "crit" : "hit";
}

/**
 * What an attack does against a defense (null: none to beat). Rolled under a number: its own number settles it. A pool: its
 * successes against the defense, and with none it always misses.
 */
export function attackOutcome(a: { expression: string; total: number }, defense: number | null, beats: Beats, margin: number): Outcome {
  const g = goalIn(a.expression);
  if (g?.op === "<=") return a.total <= g.value ? "hit" : "miss";
  if (g && a.total < 1) return "miss";
  return defense === null ? "hit" : outcomeOf(a.total, defense, beats, margin);
}

/** A message as a player gets it: no hidden targets, no deltas. */
export function forPlayers(m: ChatMessage): ChatMessage {
  const t = m.result?.targeted;
  if (!t) return m;
  const hits = t.hits.filter(h => !h.hidden).map(({ delta: _d, ...h }) => h), shown = new Set(hits.map(h => h.token));
  const { placed, fired: _f, asked: _a, did, act, more, critical, ...rest } = t, seen = did?.filter(d => shown.has(d.token));
  // a critical's damage: not when only hidden targets took one
  // damage only some targets take: without the hidden ones, and not at all when they're the only ones
  const parts = more?.map(p => (p.only ? { ...p, only: p.only.filter(id => shown.has(id)) } : p)).filter(p => !p.only || p.only.length);
  return { ...m, result: { ...m.result!, targeted: { ...rest, hits, ...(critical && (t.attack?.outcome === "crit" || hits.some(h => h.outcome === "crit")) ? { critical } : {}), ...(parts?.length ? { more: parts } : {}), ...(placed ? { placed: placed.filter(p => shown.has(p.token)) } : {}), ...(seen?.length ? { did: seen } : {}), ...(act ? { act: { ...act, token: "" } } : {}) } } };
}

/**
 * The master's rules for tokens (System -> Rolls). A token follows a rule while it has an effect of the rule's name.
 * resist / vuln: % less / more damage; immune: none; reduce: that much less; weak: that much more, when any damage is taken;
 * heal: % less healing; max: the dice give their most.
 * `types`: the damage types, elements and attack tags it's about, any of them (none = all damage); `except`: damage with any of these
 * goes past it ("DR 5/magic"). `name` "": every token follows it, with no effect needed.
 * `by`: the value is read on the token, not `value`: its resources and numbers added ("DR", "DR + 2"); 0 or less: the rule does nothing.
 */
export const RULE_KINDS = ["resist", "vuln", "immune", "reduce", "weak", "heal", "max"] as const;
export type RuleKind = (typeof RULE_KINDS)[number];
export type TargetRule = { name: string; kind: RuleKind; types: string[]; value: number; by?: string; except?: string[] };
/** The most a rule of this kind may be worth: an amount of damage, or a percentage. */
export const ruleMost = (kind: RuleKind) => (kind === "reduce" || kind === "weak" ? 999 : 100);
/** Flat reductions (and weaknesses) before or after the percentages. */
export type RuleOrder = "flat" | "percent";
export const RULE_LIMITS = { types: 20, rules: 50, name: 30, by: 40 };

/** The rules a token with these effects follows, for a roll of these damage types, elements and tags (`kinds`);
 *  `look`: the token's resource values by name, for rules whose value is read on it. `groupOf`: an effect's stacking group
 *  (System -> Effects): of the rules its effects give, only the biggest of each kind counts. `highest`: the same for all rules. */
export function rulesFor(rules: TargetRule[], effects: { name: string }[] | undefined, kinds: string[], look?: (name: string) => number | null,
  groupOf?: (effect: string) => string | undefined, highest?: boolean): TargetRule[] {
  const on = new Set((effects ?? []).map(e => e.name.toLowerCase())), of = new Set(kinds.filter(Boolean).map(k => k.toLowerCase()));
  const about = (list: string[] | undefined) => !!list?.some(x => of.has(x.toLowerCase()));
  const found = rules.filter(r => (!r.name || on.has(r.name.toLowerCase())) && (!r.types.length || about(r.types)) && !about(r.except))
    .flatMap(r => {
      if (!r.by) return [r];
      const v = amountOn(r.by, n => look?.(n) ?? null);
      return !Number.isFinite(v) || v <= 0 ? [] : [{ ...r, value: Math.round(Math.min(v, ruleMost(r.kind))) }];
    });
  if (!groupOf && !highest) return found;
  // what a rule is compared with: those of its kind, in its effect's group (or all of them); none: it always counts
  const among = (r: TargetRule) => { const g = highest ? "*" : r.name && groupOf?.(r.name)?.toLowerCase(); return g ? `${g}|${r.kind}` : ""; };
  const best = new Map<string, TargetRule>();
  for (const r of found) {
    const key = among(r), had = best.get(key);
    if (key && (!had || r.value > had.value)) best.set(key, r);
  }
  return found.filter(r => { const key = among(r); return !key || best.get(key) === r; });
}
/** What's left of an attack's `pierce` (reduction it ignores) for flat armor, once the token's flat reductions had theirs. */
export const pierceLeft = (pierce: number, rules: TargetRule[][]) =>
  Math.max(0, pierce - [...new Map(rules.flat().filter(r => r.kind === "reduce").map(r => [ruleKey(r), r.value])).values()].reduce((n, v) => n + v, 0));
const ruleKey = (r: TargetRule) => `${r.name}|${r.types.join(",")}|${r.by ?? ""}|${r.value}`;

/** `amount` after a token's rules (`max`: what the dice could give at most; `pierce`: how much flat reduction it ignores). */
export function ruled(amount: number, max: number | undefined, way: TargetWay, rules: TargetRule[], order: RuleOrder, pierce = 0): number {
  const sum = (k: RuleKind) => rules.filter(r => r.kind === k).reduce((n, r) => n + r.value, 0);
  let a = rules.some(r => r.kind === "max") && max !== undefined ? max : amount;
  if (way === "heal") return Math.floor(a * Math.max(0, 100 - Math.min(100, sum("heal"))) / 100);
  if (rules.some(r => r.kind === "immune")) return 0;
  const pct = Math.max(0, 100 - sum("resist") + sum("vuln")) / 100, flat = Math.max(0, sum("reduce") - pierce);
  const weak = (n: number) => (n > 0 ? n + sum("weak") : n);                 // no damage wakes no weakness
  a = order === "flat" ? Math.max(0, weak(a) - flat) * pct : Math.max(0, weak(a * pct) - flat);
  return Math.floor(a);
}

/** How an attack's damage type and element (rolled apart) meet mitigation: as one attack (flat reductions and armor once),
 *  as two attacks (each its own), or as the roller says. */
export const DAMAGE_STACKING = ["stack", "apart", "ask"] as const;
export type DamageStacking = (typeof DAMAGE_STACKING)[number];
/** An attack's parts that stack: each part's percentages, immunity and "max" on it. Each flat reduction is taken once: one about
 *  some damage types or elements only from the parts it's about, one about all damage from what's left of the whole attack. Each
 *  weakness adds once, to the first part it's about that does damage. `pierce`: how much of the flat reductions it ignores. */
export function ruledStack(parts: { amount: number; max?: number; rules: TargetRule[] }[], way: TargetWay, order: RuleOrder, pierce = 0): number {
  if (way === "heal") return parts.reduce((n, p) => n + ruled(p.amount, p.max, way, p.rules.filter(r => r.kind !== "reduce"), order), 0);
  const keyOf = ruleKey;
  const left = new Map<string, number>();                                   // what each reduction still has to take
  for (const p of parts) for (const r of p.rules) if (r.kind === "reduce") left.set(keyOf(r), r.value);
  const cut = (n: number, keys: string[]) => keys.reduce((a, k) => { const c = Math.min(left.get(k) ?? 0, a); left.set(k, (left.get(k) ?? 0) - c); return a - c; }, n);
  const typed = (p: { rules: TargetRule[] }) => [...new Set(p.rules.filter(r => r.kind === "reduce" && r.types.length).map(keyOf))];
  const all = [...new Set(parts.flatMap(p => p.rules.filter(r => r.kind === "reduce" && !r.types.length).map(keyOf)))];
  // what it ignores comes off those about all damage first, then off the others
  let past = pierce;
  for (const k of new Set([...all, ...left.keys()])) { const c = Math.min(past, left.get(k) ?? 0); left.set(k, (left.get(k) ?? 0) - c); past -= c; }
  const woken = new Set<string>();                                          // the weaknesses that already added theirs
  const weak = (n: number, rules: TargetRule[]) => (n <= 0 ? n : rules.reduce((a, r) => {
    if (r.kind !== "weak" || woken.has(keyOf(r))) return a;
    woken.add(keyOf(r));
    return a + r.value;
  }, n));
  const now = parts.map(p => {
    const rules = p.rules.filter(r => r.kind !== "reduce");
    if (rules.some(r => r.kind === "immune")) return { a: 0, pct: 0 };
    const sum = (k: RuleKind) => rules.filter(r => r.kind === k).reduce((n, r) => n + r.value, 0);
    const pct = Math.max(0, 100 - sum("resist") + sum("vuln")) / 100;
    const a = rules.some(r => r.kind === "max") && p.max !== undefined ? p.max : p.amount;
    return { a: order === "flat" ? cut(pct ? weak(a, rules) : a, typed(p)) : cut(weak(a * pct, rules), typed(p)), pct };
  });
  return now.reduce((n, x) => {
    if (!x.pct && order === "flat") return n;
    const a = cut(x.a, all);
    return n + Math.floor(order === "flat" ? a * x.pct : a);
  }, 0);
}

// ------------------------------------------------------------------ step D: damage order and thresholds
/** A threshold: damage of at least `at` (a number, or the name of one of the target's resources: Major, Toughness) makes `n` marks. */
export type MarkStep = { at: string; n: number };
/** Damage turned into marks (Daggerheart, Savage Worlds): `below` marks under the first step, the highest step reached, and
 *  one more for each `every` over it (0 = none). No steps: the damage itself. */
export type DamageMarks = { steps: MarkStep[]; below: number; every: number };
export const MARK_LIMITS = { steps: 6, n: 20, every: 999, soak: 10 };

/** Armor spent by the target's controller ("ask") or at once when it lowers the marks ("auto"): for players' tokens and the rest. */
export const ARMOR_WAYS = ["auto", "ask"] as const;
export type ArmorWay = (typeof ARMOR_WAYS)[number];
/** What armor does: nothing, drop the marks one threshold step, or take an amount (flat or %) off the damage. */
export const ARMOR_DOES = ["off", "step", "flat", "percent"] as const;
export type ArmorDoes = (typeof ARMOR_DOES)[number];

/** An amount written as numbers and the target's resources added up: "5", "DR", "DR + Power + 2" (a resource it lacks: 0). */
export function amountOn(text: string, look: (name: string) => number | null): number {
  return text.split("+").reduce((n, part) => {
    const x = part.trim();
    return n + (!x ? 0 : /^-?\d+$/.test(x) ? Number(x) : look(x) ?? 0);
  }, 0);
}

/** The damage once armor that reduces it took its amount off (flat, less what the attack ignores of it; or a percentage up to 100). */
export function armorCut(damage: number, does: ArmorDoes, by: string, look: (name: string) => number | null, pierce = 0): number {
  const n = amountOn(by, look);
  if (does === "flat") return Math.max(0, damage - (n > 0 ? Math.max(0, n - pierce) : n));
  if (does === "percent") return Math.floor(damage * (100 - Math.min(100, Math.max(0, n))) / 100);
  return damage;
}

/** How many marks this damage makes, the steps' values read on the target (`look`: a resource's value by name; null: none).
 *  `drop`: threshold steps armor takes off (below the first step, none at all). */
export function marksOf(damage: number, m: DamageMarks, look: (name: string) => number | null, drop = 0): number {
  if (!m.steps.length || damage <= 0) return damage;
  const at = (s: MarkStep) => (/^-?\d+$/.test(s.at.trim()) ? Number(s.at) : look(s.at));
  const steps = m.steps.map(s => ({ v: at(s), n: s.n })).filter((s): s is { v: number; n: number } => s.v !== null).sort((a, b) => a.v - b.v);
  let level = 0;                                            // 0: under the first step; k: steps[k - 1] reached
  steps.forEach((s, i) => { if (damage >= s.v) level = i + 1; });
  const to = level - drop;
  if (to < 0) return 0;
  if (to === 0) return Math.max(0, m.below);
  const extra = !drop && m.every > 0 ? Math.floor((damage - steps[to - 1]!.v) / m.every) : 0;
  return Math.max(0, steps[to - 1]!.n + extra);
}

/** Damage through resources in the master's order (a shield, temp HP, then HP): each takes what it has left, the last the rest.
 *  Healing fills only the last. `now`: each resource's value, in that order. Returns what each one takes. */
export function spread(amount: number, way: TargetWay, now: (number | null)[]): number[] {
  const out = now.map(() => 0), last = now.length - 1;
  if (last < 0) return out;
  if (way === "heal") { out[last] = amount; return out; }
  let left = amount;
  for (let i = 0; i < last && left > 0; i++) {
    const take = Math.min(left, Math.max(0, now[i] ?? 0));
    out[i] = take; left -= take;
  }
  out[last] = left;
  return out;
}

/** What of the table's rules damage goes by. */
export type HurtRules = { rules: TargetRule[]; order: RuleOrder; highest?: true; soak: string[]; marks: DamageMarks; armor: string; armorDoes: ArmorDoes; armorBy: string };
/**
 * Damage with a type an effect deals its bearer each turn (System -> Effects), as a roll's: the rules of the bearer's effects, marks
 * and armor that's always on (none is spent), then the damage order up to the resource it hurts (a shield first). What each loses, by id.
 */
export function turnDamage(d: TurnHurt, effects: Effect[], t: HurtRules, all: Pick<Resource, "id" | "name">[], groupOf?: (effect: string) => string | undefined): Record<string, number> {
  const named = (n: string) => all.find(r => r.name.toLowerCase() === n.toLowerCase());
  const look = (n: string) => { const r = named(n), v = r && d.res[String(r.id)]; return v ? v.v ?? v.m : null; };
  let n = ruled(d.amount, d.max, "hurt", rulesFor(rulesWithWords(t.rules, effects), effects, [d.type], look, groupOf, t.highest), t.order);
  const cut = t.armor ? "off" : t.armorDoes;
  if (cut !== "step") n = armorCut(n, cut, t.armorBy, look);
  if (t.marks.steps.length) n = marksOf(n, t.marks, look, cut === "step" ? 1 : 0);
  const i = t.soak.findIndex(x => x.toLowerCase() === d.resource.toLowerCase());
  const through = [...(i > 0 ? t.soak.slice(0, i) : []), d.resource].flatMap(x => { const r = named(x); return r && d.res[String(r.id)] ? [r] : []; });
  return Object.fromEntries(spread(n, "hurt", through.map(r => look(r.name))).map((x, k) => [String(through[k]!.id), x]));
}

/** A roll's total as it's shown: damage or healing on targets is never less than 0 (its dice still say what they came to). */
export const shownTotal = (r: { total: number; targeted?: unknown }) => (r.targeted ? Math.max(0, r.total) : r.total);
/** At most this many damage parts in one roll on targets. */
export const MAX_DAMAGE_PARTS = 6;
/** One damage part of a roll on targets: what it rolled, the most it could, and the types or elements its rules go by. */
export type DamagePart = { amount: number; max?: number; kinds: string[]; /** a critical doesn't multiply it */ once?: true };
/** A roll's damage parts: the first (`amount`), an older roll's element part (`second`), and the parts added (`more`); each has the roll's tags.
 *  For one target (`token`), without the parts only others take; for none, without any such part. `crit`: the attack crit it, and the
 *  critical may have a type of its own (`attack.crit.type`). */
export function damageParts(t: Pick<Targeted, "amount" | "max" | "type" | "element" | "second" | "more" | "tags" | "attack">, token?: string, crit = false): DamagePart[] {
  const tags = t.tags ?? [], critType = crit ? t.attack?.crit?.type : undefined;
  const part = (amount: number, max: number | undefined, kinds: string[]): DamagePart => ({ amount: Math.max(0, amount), ...(max === undefined ? {} : { max }), kinds: [...kinds, ...tags] });
  return [part(t.amount, t.max, critType ? [critType] : t.second ? [t.type ?? ""] : [t.type ?? "", t.element ?? ""]),
    ...(t.second ? [part(t.second.total, t.second.max, [t.element ?? ""])] : []),
    ...(t.more ?? []).filter(m => !m.only || (!!token && m.only.includes(token))).map(m => ({ ...part(m.total, m.max, [m.kind ?? ""]), ...(m.once ? { once: true as const } : {}) }))];
}
/**
 * What a target takes of each damage part, before its rules and armor: `by`, what the part is multiplied by (its critical, factor
 * and save). A critical with its own damage: that, not multiplied, stands for the first part. `save`: what the table's saves leave;
 * `look`: the target's resources by name (an outcomes list's formula asks for them).
 */
export function hitParts(t: Targeted, h: Hit, save: SaveRule, look: (name: string) => number | null = () => null): (DamagePart & { by: number })[] {
  const left = t.save?.left ? outcomeShare(t.save.left, damageParts(t, h.token).reduce((n, p) => n + p.amount, 0), look)
    : t.save?.onSuccess === "none" ? 0 : t.save?.onSuccess === "half" ? 0.5 : SAVE_FACTOR[save];
  const rest = (h.factor ?? 1) * saveShare(h, left), by = (h.times ?? 1) * rest, crit = h.outcome === "crit", own = crit ? t.critical : undefined;
  const { max: _m, ...plain } = t;
  return damageParts(own ? { ...plain, amount: own.total, ...(own.max === undefined ? {} : { max: own.max }) } : t, h.token, crit)
    .map((p, i) => ({ ...p, by: (own && i === 0) || p.once ? rest : by }));
}
/** What a target takes in all, before its rules and armor: what the chat says while the roll waits, and always to players. */
export function hitAmount(t: Targeted, h: Hit, save: SaveRule, look?: (name: string) => number | null): number {
  const n = hitParts(t, h, save, look).reduce((n, p) => n + Math.floor(p.amount * p.by), 0);
  const r = t.way === "hurt" ? t.hits.find(x => x.token === h.token && x.react)?.react : undefined;
  return r ? reacted(n, r) : n;
}
