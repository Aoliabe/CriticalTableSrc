// action.ts — an action (a spell, a power, a skill's use…) as data: its kind, the values of its kind's fields (the system's
// `actions`: "Círculo": 2, "Execução": "Padrão", "CD": "10+%Sab"), its resistance, what it costs, and the steps it takes when
// used, in order (roll to hit, damage, a save, an effect, words in the chat). An entry's `use` string ("/r heal 2d8+3") is an
// action of one step. Formulas (steps, costs, formula fields) may name the action's own fields and the sheet's entries.
// Passives (sheet entries that change the actions they fit) are worked out with the sheet. Options (enhancements: aprimoramentos,
// upcasting, metamagic) are ticked when it's cast (`withOptions`): each adds cost, dice, DC or sets fields. Nothing here knows of the table.
import { withEffectsRoll } from "../effectMods";
import { cleanWords, LIMITS, MAX_DEGREES, aimedRoll, holdNamed, type Hold, actionKind, durationOfText, actionList, listColumn, USES_MAX, USES_PER, type ActionFieldDef, type ActionKind, type ActionList, type ActionRules, type AimWay, type EffectCost, type UsesPer } from "@criticaltable/shared";
import { cleanChanges, type PassiveChange } from "./changes";
import { stepsIn, steppedDice } from "./dieSteps";
import { FormulaError, calc, diceIn, formulaLike, notesOf, sumHasDice, sumText, type FormulaWhy } from "./formula";

/** A formula without its spaces, but for those in a %{name}: "%{Dano Extra} + 2" → "%{Dano Extra}+2". */
export const TIGHT = /(%\{[^}]*\})|\s+/g;
export const tight = (m: string, ref?: string) => (ref ? ref.replace(/\s+/g, " ") : "");

/** What a step does: the chat pop-up's ways (atk = hurt), or words said in the chat. */
export const STEP_KINDS = ["atk", "heal", "save", "effect", "say"] as const;
export type StepKind = (typeof STEP_KINDS)[number];
type Wrong = { why: FormulaWhy; ref?: string };
/** The effect one of the table's save degrees puts instead of the action's. */
export type DegreeEffect = { degree: string; effect: string };
type RollFx = { bonus: number; dice: string[] };
export type ActionStep = {
  do: StepKind;
  /** its dice ("6d6", "2d8+3"); worked out from `formula` when written with names ("2d8+%Sabedoria") */
  dice?: string;
  formula?: string;
  /** an attack's roll to hit ("1d20+12", "+12": the table's main dice); worked out from `hitFormula` ("%{Bônus}") */
  hit?: string;
  hitFormula?: string;
  /** an attack's extra damage ("1d8+4"), rolled once as a part of its own: a critical doesn't multiply it; worked out from
   *  `extraFormula` ("%{Dano Extra}") */
  extra?: string;
  extraFormula?: string;
  /** the damage type of `extra`, when it isn't the attack's (a bite's fire); may name a field */
  extraType?: string;
  /** an attack's damage type or element (System -> Targets), for the roll pop-up */
  type?: string;
  /** the defense an attack is compared to, one of the table's (System -> Rolls "Attacks against"); none: the first */
  defense?: string;
  /** an opposed test: what its targets roll against its roll to hit instead of a defense ("Luta, Atletismo"; may name fields) */
  vs?: string;
  /** an effect put on the targets it hits ("Caído"; may name a field) */
  effect?: string;
  /** an attack's, only on those it crits: an effect put on them, and the type its damage has instead of its own (may name fields) */
  critEffect?: string;
  critType?: string;
  /** its critical's own damage (`ownCritical`): "4d6+5" in place of the table's rule, "+1d10" added to it once; worked out from
   *  `critFormula` ("+%{Mortal}") */
  critDamage?: string;
  critFormula?: string;
  /** an attack's tags (System -> Damage), for its targets' rules ("silver, magic"; may name fields) */
  tags?: string;
  /** how much of its targets' flat reduction it ignores (999: all); worked out from `pierceFormula` ("%{Ignora}") */
  pierce?: number;
  pierceFormula?: string;
  /** the resource it takes or gives back, when it isn't the table's first ("Ammo"); may name a field */
  resource?: string;
  /** as cast: the effects its action's options put on along with it (`withOptions`), which end with it */
  with?: string[];
  /** effects it ends on the targets it lands on, by name or tag ("Envenenado, Doença"; may name fields) */
  remove?: string;
  /** false: the action's save isn't asked against this step, and leaves nothing on who makes it */
  save?: false;
  /** shown with the roll: "fogo", "Reflexos reduz à metade"; a `say` step's words */
  label?: string;
  /** its formula can't be worked out: why */
  wrong?: Wrong;
  /** worked out: what the sheet's passives add to its dice ("+1d4", "+5"), rolled with them */
  boost?: string;
  /** what the token's effects on every attack or damage roll add to an attack's roll to hit and its damage (json.ts settle):
   *  kept apart, so working the action out again never adds it twice */
  fx?: { hit?: RollFx; dice?: RollFx };
  /** worked out: the sheet entries its roll to hit names (Luta) */
  tests?: string[];
  /** worked out: the notes in its formulas and the fields they name ("[Arma Mágica]"), not counted, shown with the roll */
  notes?: string[];
};
/** On a resistance roll that succeeds: nothing happens, half, or the action's lesser part. */
export const RESIST_OUTCOMES = ["none", "half", "partial"] as const;
/** What it does when its bearer is hit (a reaction: Durão): halves the damage, takes `by` off it, or adds `by` to the save. */
export const HIT_REACTIONS = ["half", "cut", "defense", "save"] as const;
export type HitReaction = (typeof HIT_REACTIONS)[number];
/** What a kind's "when hit" field says, in the maker's words ("reduz à metade", "aumenta a defesa em"); undefined: none of them. */
export function reactionOf(text: string): HitReaction | undefined {
  const s = text.trim().toLowerCase();
  if (!s) return undefined;
  if ((HIT_REACTIONS as readonly string[]).includes(s)) return s as HitReaction;
  return /metade|half|halve/.test(s) ? "half" : /defes|defens|armor|armadura|\bca\b|\bac\b/.test(s) ? "defense"
    : /resist|save|teste/.test(s) ? "save" : /reduz|reduc|cut|corta|absorv|rd\b/.test(s) ? "cut" : undefined;
}
/** What using it costs: a resource (or a field naming one: "%{Espaço}") and a formula; `value` and `most` worked out against the
 *  sheet, `of`: the resource the field names. */
export type ActionCost = { resource: string; formula: string; most?: string; value?: number; max?: number; of?: string; wrong?: Wrong };
/** The resource a cost line spends: the one its field names, or the one it says. */
export const costResource = (c: Pick<ActionCost, "resource" | "of">) => c.of ?? c.resource;
/** What using it takes from a number column of the sheet, as its kind says it (shared `SpendRule`): `from`, the entry that pays by name
 *  (none: itself); `n`, how many, worked out. */
export type ActionSpend = { column: string; formula: string; from?: string; leaves?: string; n?: number; wrong?: Wrong };
export type Action = {
  /** what sort it is, in the system's words: "Magia", "Poder"… */
  kind?: string;
  /** its kind's fields, by name: a number, words, an option's name or a formula */
  fields?: Record<string, string | number>;
  /** `n`: its DC worked out on the sheet (filled by `settle`) */
  /** `outcome`: an outcomes list's option, what a success does when it isn't one of RESIST_OUTCOMES */
  resist?: { save: string; dc?: string; onSuccess?: (typeof RESIST_OUTCOMES)[number]; outcome?: string; n?: number };
  /** the effect put, instead of its own, on a target that resists (a name, or "%{Field}") */
  resisted?: string;
  /** the effects put instead on a target whose save comes to one of the table's degrees (System -> Rolls), by the degree's name */
  degrees?: DegreeEffect[];
  /** A kind's action with options that change its fields: its steps (and what stays when resisted) before the fields' values were
   *  written in them, to write them again. */
  asSaid?: { steps: ActionStep[]; resisted?: string; degrees?: DegreeEffect[] };
  /** used when its bearer is hit, paying its cost (a button on the chat's roll, or a box in the save pop-up); `n`: `by` worked out on the sheet */
  whenHit?: { does: HitReaction; by?: string; n?: number };
  cost?: ActionCost[];
  /** ammo, charges…: always its kind's (`kindFilled`), never kept by an action */
  spend?: ActionSpend[];
  /** what it costs too on each of its caster's turns, while what it put on lasts */
  upkeep?: ActionCost[];
  /** kept going by its caster, as one of the system's holds (System -> Effects "Held by the caster"): "Concentration"; what it put on ends with it */
  hold?: string;
  /** used at most `n` times each round, scene or day: its bearer keeps what is left as an effect ("◷ Name"), refused at 0 */
  uses?: { n: number; per: UsesPer };
  steps: ActionStep[];
  /** its formula fields worked out on the sheet (filled by `settle`) */
  worked?: Record<string, number>;
  /** its formula fields that can't be worked out: why */
  fieldWrong?: Record<string, Wrong>;
  /** worked out: the sheet's passives that change it (their DC, dice and cost are in), and what each says when it's used */
  passives?: { label: string; say?: string }[];
  /** what may be added when it's cast, each up to `max` times */
  options?: ActionOption[];
  /** filled from its kind: the numbers of its choice fields' options (a range's distance), by field */
  picked?: Record<string, number>;
  /** filled from its kind: what its choice fields' options have in their lists' columns, by field, then column (%{Tamanho:Dano}) */
  cells?: Record<string, Record<string, string | number>>;
  /** filled from its kind: the fields that hold its critical, by role */
  roles?: { threat?: string; times?: string };
  /** its critical worked out on the sheet (filled by `settle`) */
  crit?: { threat?: number; times?: number };
  /** worked out: its mods' changes are in its fields already (mods.ts), so that working it out again doesn't add them twice */
  modded?: true;
  /** filled from its kind: the lists its formula fields' dice move along, by field (dieSteps.ts) */
  ladders?: Record<string, ActionList>;
  /** worked out: the fields so moved, as they were and by how many steps in all, for an option to add its own */
  moved?: Record<string, { from: string | number; by: number }>;
};

/**
 * An enhancement ticked when the action is cast (aprimoramentos, upcasting, metamagic): rows, each changing one of the action's
 * properties. `fields` sets one of its kind's fields ("Alcance": "Longo") or adds to it when written with a sign ("Bônus": "+1",
 * "Dano": "+1d6"; on a choice "+1" is the list's next option); `costs` adds to the cost line of that resource, as its kind writes
 * it ("PM": "1", "%{Espaço}": "1"). For actions with no kind: `cost` adds to the first cost line, `dice` to the rolled steps
 * (`step`: only attacks' or only healing's), `dc` to the resistance. `effects`: effects of the table's (names, with commas) that go
 * on along with the action's, and end with it; `resisted`: the effect left on who makes the save, in place of the action's (of
 * several taken, the last one's). Each time taken adds again. Numbers are formulas of the
 * action's fields and the sheet; `n` holds them worked out.
 */
export type ActionOption = {
  name: string; cost?: string; dice?: string; step?: "atk" | "heal"; dc?: string; effects?: string; resisted?: string;
  /** added once for each die of the step's own dice (as its fields leave them) */
  perDie?: string;
  fields?: Record<string, string | number>;
  costs?: Record<string, string>;
  /** how many times it may be taken (1 when not given): a number, or a formula ("floor(%Nível/4)") */
  max?: number | string;
  text?: string;
  /** worked out on a sheet; `hit`: what one time adds to the action's "when hit" amount (its fields raised) */
  n?: { cost: number; dc: number; dice: string; perDie?: number; max?: number; hit?: number; costs?: Record<string, number> };
  wrong?: Wrong;
};
export const MAX_OPTION_TIMES = 9, OPTION_EFFECTS = 6;

/**
 * A sheet entry that changes the actions it fits while it counts (no box, or its box ticked): a class power ("+2 to the DC of
 * enchantments"), a blessing ("+1d4 to attacks"). It fits by the action's kind, one of its fields' value, a word in its name;
 * every action when none is given. Its numbers are formulas of the action's fields and the sheet ("2+%Círculo").
 * `say`: said in the chat whenever a fitting action is used (a trigger the table doesn't play: the players do).
 */
export type Passive = {
  kind?: string; field?: string; is?: string; label?: string;
  /** the steps it adds `dice` to: attacks' damage or healing (both when not given) */
  step?: "atk" | "heal";
  dice?: string; dc?: string; cost?: string; say?: string;
  /** added to those steps once for each die of their own dice: "1" on 6d6 is +6 */
  perDie?: string;
  /** what it changes in the sheet's own numbers (changes.ts): "+2" to Strength, 19 in Dexterity… */
  changes?: PassiveChange[];
  /** its changes don't add up with those of the same group (powers and effects): only the biggest bonus and the biggest penalty */
  group?: string;
  /** on a mod only (mods.ts): what it changes in the fields of the entry it's on, "+1" added, "2" set: numbers and dice */
  fields?: Record<string, string>;
  /** one at a time: of the powers with the same word here ("Form"), turning one on turns the others off */
  one?: string;
};

const LIMIT = { steps: 12, word: 40, label: 120, fields: 20, field: 120, formula: 300, roll: 60, costs: 4, options: 12, optionFields: 6 };
const DICE = /^([+-]\d{1,3}|\d{0,3}d\d{1,4}(\s*[+-]\s*(\d{1,4}|\d{0,3}d\d{1,4}))*)$/i;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" && isFinite(v) ? String(v) : "");
const isFormula = (v: string) => formulaLike(v);
const CRIT = /^(\+\s*-?)?\s*(\d{1,4}|\d{0,3}d\d{1,4})(\s*[+-]\s*(\d{1,4}|\d{0,3}d\d{1,4}))*$/i;
/** A critical's own damage as it's rolled: "4d6+5", or "+1d10" (added to the table's). */
export const isCritDice = (v: string) => CRIT.test(v);
/** How much flat reduction an attack ignores, as written: a whole number, 999 at most; undefined: none. */
export const pierceOf = (v: unknown) => { const n = Math.min(999, Math.round(Number(v))); return n > 0 ? n : undefined; };
/** What a critical's own damage comes to, still with the "+" that says it's added: the formula's, or that of the field it starts
 *  with ("%{On a critical}" → "+1d8"). */
export function critText(formula: string, s: ReturnType<typeof calc>, fields: Action["fields"] = {}): string {
  const first = /^\s*=?\s*(?:%\{([^}]+)\}|%([\p{L}\p{N}_]+))/u.exec(formula), named = first && (first[1] ?? first[2])!;
  const from = named ? Object.entries(fields).find(([k]) => same(k, named))?.[1] : formula;
  const text = `${/^\s*=?\s*\+/.test(String(from ?? "")) ? "+" : ""}${sumText(s)}`;
  if (!isCritDice(text)) throw new FormulaError("dice");
  return text;
}
/** The first form's fixed header (step 1), read into fields by the names an older system block becomes (actionRules.ts). */
const OLD_FIELDS: Record<string, string> = { circle: "Circle", tags: "Tags", activation: "Activation", range: "Range", target: "Target", area: "Area", duration: "Duration" };

/** A passive as written; one that changes nothing is nothing. */
export function cleanPassive(raw: unknown): Passive | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>, out: Passive = {};
  for (const k of ["kind", "field", "is", "label"] as const) { const v = str(r[k], LIMIT.word); if (v) out[k] = v; }
  if (r.step === "atk" || r.step === "heal") out.step = r.step;
  for (const k of ["dice", "perDie", "dc", "cost"] as const) { const v = str(r[k], LIMIT.formula).replace(TIGHT, tight); if (v) out[k] = v; }
  const say = str(r.say, LIMIT.label);
  if (say) out.say = say;
  const changes = cleanChanges(r.changes);
  if (changes.length) {
    out.changes = changes;
    const group = str(r.group, LIMIT.word);
    if (group) out.group = group;
  }
  const one = str(r.one, LIMIT.word);
  if (one) out.one = one;
  const fields = r.fields && typeof r.fields === "object" && !Array.isArray(r.fields) ? Object.entries(r.fields).flatMap(([k, v]) => {
    const name = str(k, LIMIT.word), n = typeof v === "number" ? str(v, 20) : str(v, LIMIT.formula);
    return name && /^\s*=|^[\d\s+\-*/().d]+$/i.test(n.replace(/\[[^[\]\n]{0,80}\]/g, "")) ? [[name, n] as const] : [];
  }).slice(0, LIMIT.fields) : [];
  if (fields.length) out.fields = Object.fromEntries(fields);
  return out.dice || out.perDie || out.dc || out.cost || out.say || out.changes || out.one || out.fields ? out : undefined;
}

const same = (a: unknown, b: string) => String(a).trim().toLowerCase() === b.trim().toLowerCase();
/** Whether a passive changes this action (named `label` on the sheet). */
export function passiveFits(p: Passive, a: Action, label: string): boolean {
  if (p.kind && !(a.kind && same(a.kind, p.kind))) return false;
  if (p.field) {
    const k = Object.keys(a.fields ?? {}).find(f => same(f, p.field!));
    if (k === undefined || (p.is && !String(a.fields![k]).split(",").some(v => same(v, p.is!)))) return false;
  }
  return !p.label || label.toLowerCase().includes(p.label.toLowerCase());
}

const signedDice = (d: string) => (/^[+-]/.test(d) ? d : `+${d}`);
/** What so much for each die adds to a step: "+6" for 1 on "6d6"; "" when it has no dice. */
const perDieOf = (s: ActionStep, each: number) => { const n = each * diceIn(s.dice ?? ""); return n ? signedDice(String(n)) : ""; };
/** The sheet's passives (those that count; `own`: its mods, which need no fitting) on an action: its DC, its costs' values and its steps' `boost` changed, what changed it
 *  kept in `passives`. Worked out after its fields and costs; a passive whose formula can't be worked out is left out. */
export function workPassives(a: Action, label: string, all: { label: string; passive: Passive; own?: boolean }[], look: (ref: string) => number) {
  delete a.passives;
  for (const s of a.steps) delete s.boost;
  const used: NonNullable<Action["passives"]> = [], boosts = new Map<ActionStep, string[]>();
  const n = (f?: string) => {
    if (!f) return 0;
    const s = calc(f.replace(/^\s*=/, ""), look);
    if (sumHasDice(s)) throw new FormulaError("dice");
    return Math.round(s.k);
  };
  for (const { label: from, passive: p, own } of all) {
    if (!own && !passiveFits(p, a, label)) continue;
    let dc: number, cost: number, each: number, dice: string;
    try { dc = n(p.dc); cost = n(p.cost); each = n(p.perDie); dice = p.dice ? sumText(calc(p.dice.replace(/^\s*=/, ""), look)) : ""; }
    catch { continue; }
    const flat = dice && dice !== "0" ? signedDice(dice) : "";
    const adds = a.steps.filter(s => (s.do === "atk" || s.do === "heal") && (!p.step || s.do === p.step)).map(s => [s, flat + perDieOf(s, each)] as const).filter(([, x]) => x);
    const dcs = dc && a.resist?.n !== undefined, costs = cost && a.cost?.some(c => c.value !== undefined);
    if (!dcs && !costs && !adds.length && !p.say) continue;
    if (dcs) a.resist!.n! += dc;
    if (costs) for (const c of a.cost!) if (c.value !== undefined) c.value = Math.max(0, c.value + cost);
    for (const [s, x] of adds) boosts.set(s, [...(boosts.get(s) ?? []), x]);
    used.push({ label: from, ...(p.say ? { say: p.say } : {}) });
  }
  for (const [s, b] of boosts) s.boost = b.join("");
  if (used.length) a.passives = used;
}

/** An action as written: what doesn't fit is left out; one with no steps and no facts is nothing (undefined). */
export function cleanAction(raw: unknown): Action | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, any>, out: Action = { steps: [] };
  const kind = str(r.kind, LIMIT.word);
  if (kind) out.kind = kind;
  const fields: Record<string, string | number> = {};
  const put = (name: unknown, v: unknown) => {
    const n = str(name, LIMIT.word).replace(/\s+/g, " ");
    if (!n || Object.keys(fields).length >= LIMIT.fields || Object.keys(fields).some(k => k.toLowerCase() === n.toLowerCase())) return;
    if (typeof v === "number" && isFinite(v)) fields[n] = v;
    else { const s = Array.isArray(v) ? v.map(x => str(x, LIMIT.word)).filter(Boolean).join(", ") : str(v, LIMIT.field); if (s) fields[n] = s; }
  };
  if (r.fields && typeof r.fields === "object" && !Array.isArray(r.fields)) for (const [k, v] of Object.entries(r.fields)) put(k, v);
  for (const [k, name] of Object.entries(OLD_FIELDS)) if (r[k] !== undefined) put(name, r[k]);
  if (Object.keys(fields).length) out.fields = fields;
  const save = str(r.resist?.save, LIMIT.word);
  if (save) {
    const dc = str(r.resist.dc, LIMIT.formula), on = r.resist.onSuccess, outcome = str(r.resist.outcome, LIMIT.word);
    out.resist = { save, ...(dc ? { dc } : {}), ...(RESIST_OUTCOMES.includes(on) ? { onSuccess: on } : outcome ? { outcome } : {}) };
  }
  const resisted = str(r.resisted, LIMIT.label);
  if (resisted) out.resisted = resisted;
  const degrees = (Array.isArray(r.degrees) ? r.degrees : []).map((d: any) => ({ degree: str(d?.degree, 40), effect: str(d?.effect, LIMIT.label) })).filter((d: DegreeEffect) => d.degree && d.effect).slice(0, MAX_DEGREES);
  if (degrees.length) out.degrees = degrees;
  const hold = str(r.hold, LIMIT.word);
  if (hold) out.hold = hold;
  if (HIT_REACTIONS.includes(r.whenHit?.does)) {
    const by = str(r.whenHit.by, LIMIT.formula);
    out.whenHit = { does: r.whenHit.does, ...(by && r.whenHit.does !== "half" ? { by } : {}) };
  }
  for (const k of ["cost", "upkeep"] as const) {
    const cost: ActionCost[] = [];
    for (const c of Array.isArray(r[k]) ? r[k] : []) {
      const resource = str(c?.resource, LIMIT.word), formula = str(c?.formula ?? c?.value, LIMIT.formula), most = str(c?.most, LIMIT.formula);
      if (resource && formula && cost.length < LIMIT.costs) cost.push({ resource, formula, ...(most ? { most } : {}) });
    }
    if (cost.length) out[k] = cost;
  }
  const uses = Math.round(Number(r.uses?.n));
  if (uses >= 1 && USES_PER.includes(r.uses?.per)) out.uses = { n: Math.min(uses, USES_MAX), per: r.uses.per };
  for (const s of Array.isArray(r.steps) ? r.steps.slice(0, LIMIT.steps) : []) {
    if (!s || !STEP_KINDS.includes(s.do)) continue;
    const step: ActionStep = { do: s.do };
    const dice = str(s.formula ?? s.dice, LIMIT.formula).replace(TIGHT, tight);
    if (dice && (s.do === "atk" || s.do === "heal")) {
      if (isFormula(dice)) step.formula = dice; else if (DICE.test(dice)) step.dice = dice;
    }
    const hit = str(s.hitFormula ?? s.hit, LIMIT.formula).replace(TIGHT, tight);
    if (hit && s.do === "atk") { if (isFormula(hit)) step.hitFormula = hit; else if (DICE.test(hit)) step.hit = hit; }
    const extra = str(s.extraFormula ?? s.extra, LIMIT.formula).replace(TIGHT, tight);
    if (extra && s.do === "atk") { if (isFormula(extra)) step.extraFormula = extra; else if (DICE.test(extra)) step.extra = extra; }
    const extraType = str(s.extraType, LIMIT.label);
    if (extraType && extra && s.do === "atk") step.extraType = extraType;
    const type = str(s.type, LIMIT.word);
    if (type && s.do === "atk") step.type = type;
    const defense = str(s.defense, LIMIT.word);
    if (defense && s.do === "atk") step.defense = defense;
    const vs = str(s.vs, LIMIT.label), effect = str(s.effect, LIMIT.label);
    if (vs && s.do === "atk") step.vs = vs;
    if (effect && (s.do === "atk" || s.do === "effect")) step.effect = effect;
    const critEffect = str(s.critEffect, LIMIT.label), critType = str(s.critType, LIMIT.label);
    if (critEffect && s.do === "atk") step.critEffect = critEffect;
    if (critType && s.do === "atk") step.critType = critType;
    const critDamage = str(s.critFormula ?? s.critDamage, LIMIT.formula).replace(TIGHT, tight);
    if (critDamage && s.do === "atk") { if (isFormula(critDamage) || /[*(×]/.test(critDamage)) step.critFormula = critDamage; else if (isCritDice(critDamage)) step.critDamage = critDamage; }
    const tags = cleanWords(s.tags, LIMIT.label).join(", "), resource = str(s.resource, LIMIT.word), pierce = str(s.pierceFormula ?? s.pierce, LIMIT.formula);
    if (tags && s.do === "atk") step.tags = tags;
    if (pierce && s.do === "atk") { if (isFormula(pierce)) step.pierceFormula = pierce; else if (pierceOf(pierce)) step.pierce = pierceOf(pierce); }
    if (resource && (s.do === "atk" || s.do === "heal")) step.resource = resource;
    const remove = str(s.remove, LIMIT.label);
    if (remove && (s.do === "atk" || s.do === "heal" || s.do === "effect")) step.remove = remove;
    if (s.save === false && s.do !== "say" && s.do !== "save") step.save = false;
    const label = str(s.label, LIMIT.label);
    if (label) step.label = label;
    if (step.do === "say" && !label) continue;
    out.steps.push(step);
  }
  const options: ActionOption[] = [];
  for (const o of Array.isArray(r.options) ? r.options : []) {
    const opt = cleanOption(o);
    if (opt && options.length < LIMIT.options && !options.some(x => same(x.name, opt.name))) options.push(opt);
  }
  if (options.length) out.options = options;
  return out.steps.length || Object.keys(out).length > 1 ? out : undefined;
}

/** An option as written: it needs a name and something it does (a text counts: the table says it, the players play it). */
export function cleanOption(raw: unknown): ActionOption | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>, name = str(r.name, LIMIT.word);
  if (!name) return undefined;
  const out: ActionOption = { name };
  for (const k of ["cost", "dice", "perDie", "dc"] as const) { const v = str(r[k], LIMIT.formula).replace(TIGHT, tight); if (v) out[k] = v; }
  if (r.step === "atk" || r.step === "heal") out.step = r.step;
  if (r.fields && typeof r.fields === "object" && !Array.isArray(r.fields)) {
    const fields: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(r.fields).slice(0, LIMIT.optionFields)) {
      const n = str(k, LIMIT.word), x = typeof v === "number" && isFinite(v) ? v : str(v, LIMIT.field);
      if (n && x !== "") fields[n] = x;
    }
    if (Object.keys(fields).length) out.fields = fields;
  }
  if (r.costs && typeof r.costs === "object" && !Array.isArray(r.costs)) {
    const costs: Record<string, string> = {};
    for (const [k, v] of Object.entries(r.costs).slice(0, LIMIT.costs)) {
      const n = str(k, LIMIT.word), x = str(v, LIMIT.formula).replace(TIGHT, tight);
      if (n && x) costs[n] = x;
    }
    if (Object.keys(costs).length) out.costs = costs;
  }
  const max = Math.round(Number(r.max)), maxText = typeof r.max === "string" ? str(r.max, LIMIT.formula).replace(TIGHT, tight) : "";
  if (Number.isFinite(max) && max > 1) out.max = Math.min(MAX_OPTION_TIMES, max);
  else if (maxText && !/^\s*-?\d+(\.\d+)?\s*$/.test(maxText)) out.max = maxText;
  const text = str(r.text, LIMIT.label);
  if (text) out.text = text;
  const effects = cleanWords(r.effects, LIMITS.effectName, OPTION_EFFECTS).join(", ");
  if (effects) out.effects = effects;
  const resisted = str(r.resisted, LIMITS.effectName);
  if (resisted) out.resisted = resisted;
  return out.cost || out.dice || out.perDie || out.dc || out.effects || out.resisted || out.fields || out.costs || out.text ? out : undefined;
}

/** Its options' numbers worked out with `look` (`n`), or why not (`wrong`). */
export function workOptions(a: Action, look: (ref: string) => number) {
  for (const o of a.options ?? []) {
    delete o.n; delete o.wrong;
    try {
      const num = (f?: string) => {
        if (!f) return 0;
        const s = calc(f.replace(/^\s*=/, ""), look);
        if (sumHasDice(s)) throw new FormulaError("dice");
        return Math.round(s.k);
      };
      const costs = o.costs ? Object.fromEntries(Object.entries(o.costs).map(([k, f]) => [k, num(f)])) : undefined;
      // `cost`: the first line's; with named lines too, all it adds (a reaction's cost, paid as one)
      const each = num(o.perDie);
      o.n = { cost: num(o.cost) + Object.values(costs ?? {}).reduce((x, y) => x + y, 0), dc: num(o.dc), dice: o.dice ? sumText(calc(o.dice.replace(/^\s*=/, ""), look)) : "",
        ...(each ? { perDie: each } : {}), ...(costs ? { costs } : {}), ...(typeof o.max === "string" ? { max: Math.max(0, Math.min(MAX_OPTION_TIMES, num(o.max))) } : {}) };
    } catch (err) {
      o.wrong = { why: err instanceof FormulaError ? err.why : "syntax", ...(err instanceof FormulaError && err.ref ? { ref: err.ref } : {}) };
    }
  }
  // what one time of each option adds to the "when hit" amount, through the fields it raises (Redução: +10 → cut 10 more)
  const by = a.whenHit?.by, base = a.whenHit?.n;
  if (!by || base === undefined) return;
  (a.options ?? []).forEach((o, i) => {
    if (!o.n || !o.fields || timesOf(o) < 1) return;
    try {
      const once = withOptions(a, a.options!.map((_, j) => (j === i ? 1 : 0))).action;
      const s = calc(by.replace(/^\s*=/, ""), actionLookup(once, look));
      const hit = Math.round(s.k) - base;
      if (!sumHasDice(s) && hit) o.n.hit = hit;
    } catch { /* not usable when hit */ }
  });
}

/** How many times an option may be taken: its number, or its formula worked out (0 when it can't be). */
export const timesOf = (o: ActionOption) => (typeof o.max === "number" ? o.max : o.max ? o.n?.max ?? 0 : 1);
/** An option's field value that adds rather than sets ("+1", "-2"): its number. */
const addsTo = (v: string | number) => (typeof v === "string" && /^\s*[+-]\s*\d+(\.\d+)?\s*$/.test(v) ? Number(v.replace(/\s/g, "")) : undefined);
/** A field's number as the action has it now (worked out, picked or written); 0 when it has none. */
const fieldNumber = (a: Action, name: string) => {
  const v = a.fields?.[name], n = a.worked?.[name] ?? a.picked?.[name] ?? (typeof v === "number" ? v : v !== undefined && /^\s*[+-]?\d+(\.\d+)?\s*$/.test(v) ? Number(v) : 0);
  return Number.isFinite(n) ? n : 0;
};

/** What an option adds once, as the builder and the cast panel say it: "+1 PM · +1d6 · CD +2 · Alcance: Longo". */
export function optionText(o: ActionOption, resource = "", dcWord = "DC", resistedWord = "If resisted", perDieWord = "per die") {
  const named = Object.values(o.n?.costs ?? {}).reduce((x, y) => x + y, 0);
  const cost = o.n ? o.n.cost - named : o.cost, dc = o.n?.dc ?? o.dc, dice = o.n?.dice || o.dice, each = o.n ? o.n.perDie : o.perDie;
  const costs = Object.entries(o.costs ?? {}).map(([k, f]) => [costName(k), o.n?.costs?.[k] ?? f] as const).filter(([, v]) => v !== 0 && v !== "0");
  return [cost && cost !== "0" && `${signedDice(String(cost))}${resource ? ` ${resource}` : ""}`, ...costs.map(([k, v]) => `${signedDice(String(v))} ${k}`),
    dice && dice !== "0" && signedDice(dice), each && each !== "0" && `${signedDice(String(each))} ${perDieWord}`, dc && dc !== "0" && `${dcWord} ${signedDice(String(dc))}`,
    ...Object.entries(o.fields ?? {}).map(([k, v]) => `${k}: ${v}`), ...cleanWords(o.effects, LIMITS.effectName, OPTION_EFFECTS).map(n => `+ ${n}`),
    o.resisted && `${resistedWord}: ${o.resisted}`].filter(Boolean).join(" · ");
}
/** A cost line's resource as said: "%{Espaço}" → "Espaço". */
export const costName = (resource: string) => resource.trim().replace(/^%\{(.+)\}$|^%(.+)$/u, (_m, a?: string, b?: string) => (a ?? b)!);
/** What the options add to a cost line (`first`: it's the first): `extra` is by resource as the kind writes it, "" for the first. */
export function addedCost(extra: Record<string, number>, c: { resource: string; of?: string }, first: boolean): number {
  let n = first ? extra[""] ?? 0 : 0;
  for (const [k, v] of Object.entries(extra)) if (k && (same(k, c.resource) || same(costName(k), c.resource) || (c.of && same(k, c.of)))) n += v;
  return n;
}

/**
 * The action as cast with these options (`times[i]`: how many times the i-th is taken). First its fields are set ("Alcance":
 * "Longo") or raised ("Círculo": "+1"; on a choice, "+1" is the list's next option); with `rules`, its choices' numbers and columns
 * and its resistance follow them, and `rework` (the sheet behind it) works its formulas out again: costs, DC, dice, fields. Then
 * each option's own cost, DC and dice are added, and the effects it puts on (`with`). `extra`: what the options add to each cost line, for costs kept apart (the
 * entry's); `reworked`: its costs were worked out again, so the action's own are the ones to spend. A copy: `a` is left as is.
 */
export function withOptions(a: Action, times: readonly number[], how: { rules?: ListRules; rework?: (a: Action) => Action | undefined } = {}): { action: Action; extra: Record<string, number>; chosen: string[]; reworked: boolean } {
  let out: Action = { ...a, steps: a.steps.map(s => ({ ...s })), ...(a.cost ? { cost: a.cost.map(c => ({ ...c })) } : {}),
    ...(a.upkeep ? { upkeep: a.upkeep.map(c => ({ ...c })) } : {}), ...(a.spend ? { spend: a.spend.map(s => ({ ...s })) } : {}),
    ...(a.resist ? { resist: { ...a.resist } } : {}), ...(a.whenHit ? { whenHit: { ...a.whenHit } } : {}), ...(a.fields ? { fields: { ...a.fields } } : {}), ...(a.worked ? { worked: { ...a.worked } } : {}),
    ...(a.picked ? { picked: { ...a.picked } } : {}) };
  const chosen: string[] = [], changed: string[] = [], taken = (a.options ?? []).map((o, i) => (o.n ? Math.max(0, Math.min(timesOf(o), Math.round(times[i] ?? 0))) : 0));
  const kind = how.rules && actionKind(how.rules, a.kind);
  (a.options ?? []).forEach((o, i) => {
    const k = taken[i]!;
    if (!k) return;
    chosen.push(k > 1 ? `${o.name} x${k}` : o.name);
    for (const [f, v] of Object.entries(o.fields ?? {})) {
      const name = Object.keys(out.fields ?? {}).find(x => same(x, f)) ?? f, add = addsTo(v);
      const list = kind && how.rules ? listOf(how.rules, kind.fields.find(d => same(d.name, name))) : undefined, now = out.fields?.[name];
      const ladder = Object.entries(out.ladders ?? {}).find(([x]) => same(x, name))?.[1];
      if (ladder && now !== undefined) {                        // steps are added up and taken from the first die; the rest changes that one
        const was = out.moved?.[name] ?? { from: now, by: 0 }, up = stepsIn(v), more = typeof v === "string" && /^\s*[+-]/.test(v) ? v.replace(/\s+/g, "").repeat(k) : undefined;
        const next = up !== undefined ? { from: was.from, by: was.by + up * k } : { from: more === undefined ? v : `${was.from === 0 || was.from === "0" ? "" : was.from}${more}`.replace(/^\+/, ""), by: was.by };
        out.moved = { ...out.moved, [name]: next };
        out.fields = { ...out.fields, [name]: steppedDice(next.from, next.by, ladder) };
        if (out.worked) delete out.worked[name];
        if (!changed.includes(name)) changed.push(name);
        continue;
      }
      const at = list && add !== undefined && typeof now === "string" ? list.options.findIndex(x => same(x.name, now)) : -1;
      // dice (or a number) added to a dice field: written after it ("6d6" + "+1d6" twice → "6d6+1d6+1d6")
      const dice = typeof v === "string" && /^\s*[+-]/.test(v) && (/\d*d\d/i.test(v) || (typeof now === "string" && /\d*d\d/i.test(now)));
      const next = at >= 0 ? list!.options[Math.max(0, Math.min(list!.options.length - 1, at + add! * k))]!.name
        : dice ? `${now === undefined || String(now).trim() === "" ? "" : String(now).trim()}${v.replace(/\s+/g, "").repeat(k)}`.replace(/^\+/, "")
        : add === undefined ? v : fieldNumber(out, name) + add * k;
      out.fields = { ...out.fields, [name]: next };
      if (out.worked) delete out.worked[name];
      if (out.picked?.[name] !== undefined) { const { [name]: _, ...rest } = out.picked; out.picked = rest; }
      if (!changed.includes(name)) changed.push(name);
    }
  });
  if (changed.length && how.rules) repicked(out, how.rules, changed);
  // the texts naming a field that changed say it as it is now (the effect it puts on); their numbers are the sheet's to work out
  if (changed.length && how.rules && how.rework && out.asSaid) {
    const now = kindFilled({ ...out, steps: out.asSaid.steps, resisted: out.asSaid.resisted, degrees: out.asSaid.degrees }, how.rules);
    out.steps = now.steps;
    if (now.resisted) out.resisted = now.resisted; else delete out.resisted;
    if (now.degrees) out.degrees = now.degrees; else delete out.degrees;
    if (now.spend) out.spend = now.spend.map((s, i) => ({ n: out.spend?.[i]?.n, ...s })); else delete out.spend;
  }
  const again = changed.length && how.rework ? how.rework(out) : undefined;
  if (again) out = again;
  const extra: Record<string, number> = {};
  const more = (key: string, n: number) => { if (n) extra[key] = (extra[key] ?? 0) + n; };
  (a.options ?? []).forEach((o, i) => {
    const k = taken[i]!;
    if (!k || !o.n) return;
    const named = o.n.costs ?? {};
    more("", (o.n.cost - Object.values(named).reduce((x, y) => x + y, 0)) * k);
    for (const [key, n] of Object.entries(named)) more(key, n * k);
    if (out.resist?.n !== undefined) out.resist.n += o.n.dc * k;
    if (o.n.dice && o.n.dice !== "0")
      for (const s of out.steps) if ((s.do === "atk" || s.do === "heal") && (!o.step || s.do === o.step) && s.dice) s.boost = `${s.boost ?? ""}${signedDice(o.n.dice).repeat(k)}`;
    if (o.n.perDie)
      for (const s of out.steps) if ((s.do === "atk" || s.do === "heal") && (!o.step || s.do === o.step)) { const x = perDieOf(s, o.n.perDie * k); if (x) s.boost = `${s.boost ?? ""}${x}`; }
  });
  (out.cost ?? []).forEach((c, j) => { const n = addedCost(extra, c, j === 0); if (n && c.value !== undefined) c.value = Math.max(0, c.value + n); });
  const puts = cleanWords((a.options ?? []).flatMap((o, i) => (taken[i] ? cleanWords(o.effects, LIMITS.effectName, OPTION_EFFECTS) : [])), LIMITS.effectName, OPTION_EFFECTS);
  if (puts.length) alongWith(out, puts);
  const left = (a.options ?? []).filter((o, i) => taken[i] && o.resisted).at(-1)?.resisted;
  if (left) out.resisted = left;
  return { action: out, extra, chosen, reworked: !!again };
}

/** "Tamanho:Dano": the column of the option a choice field picked; undefined when the action has no such field or column. */
function columnCell(a: Action, ref: string): string | number | undefined {
  const at = ref.indexOf(":");
  if (at < 1 || !a.cells) return undefined;
  const f = Object.keys(a.cells).find(k => same(k, ref.slice(0, at))), row = f !== undefined ? a.cells[f]! : undefined;
  const c = row && Object.keys(row).find(k => same(k, ref.slice(at + 1)));
  return c !== undefined ? row![c] : undefined;
}

/** A step's formula with the action's dice fields put in its place ("%{Dano}" → "(1d8+%Força)"): a field gives a number
 *  to other formulas, but a step's dice may take its dice. */
export function withDiceFields(text: string, a: Action): string {
  const dice = [...Object.entries(a.fields ?? {}), ...Object.entries(a.cells ?? {}).flatMap(([f, row]) => Object.entries(row).map(([c, v]) => [`${f}:${c}`, v] as const))]
    .filter((x): x is [string, string] => typeof x[1] === "string" && /\d*d\d/i.test(x[1]));
  if (!dice.length) return text;
  const esc = (n: string) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let out = text;
  for (let i = 0; i < 3; i++) {
    const was = out;
    for (const [name, v] of dice) out = out.replace(new RegExp(`%\\{${esc(name)}\\}|%${esc(name)}(?![\\p{L}\\p{N}_])`, "giu"), `(${v.replace(/^\s*=/, "")})`);
    if (out === was) break;
  }
  return out;
}

/** The notes in a formula ("[Arma Mágica]") and in the action's fields it names, in turn. */
export function formulaNotes(text: string, a: Action): string[] {
  const out = new Set<string>(), seen = new Set<string>();
  const walk = (t: string, depth: number) => {
    for (const n of notesOf(t)) out.add(n);
    if (depth > 5) return;
    for (const m of t.matchAll(/%[{"“]\s*([^{}"“”%]{1,80}?)\s*[}"”]|%([\p{L}\p{N}_]{1,80})/gu)) {
      const ref = (m[1] ?? m[2])!.toLowerCase(), k = Object.keys(a.fields ?? {}).find(x => x.toLowerCase() === ref);
      const v = k !== undefined ? a.fields![k] : undefined;
      if (typeof v === "string" && !seen.has(ref)) { seen.add(ref); walk(v, depth + 1); }
    }
  };
  walk(text, 0);
  return [...out];
}

/** A name's number in the action's formulas: its own field when it has one by that name (a number, or a formula worked out in
 *  turn), else `sheet`'s. `options` gives a choice's number (a range's distance), when the system is at hand. */
export function actionLookup(a: Action, sheet: (ref: string) => number, options?: (field: string, option: string) => number | undefined) {
  const busy = new Set<string>();
  const look = (ref: string): number => {
    const name = Object.keys(a.fields ?? {}).find(k => k.toLowerCase() === ref.toLowerCase());
    if (name === undefined) {
      const c = columnCell(a, ref);
      if (c === undefined) return sheet(ref);
      const n = typeof c === "number" ? c : /^\s*-?\d+(\.\d+)?\s*$/.test(c) ? Number(c) : NaN;
      if (!Number.isFinite(n)) throw new FormulaError(/\d*d\d/i.test(String(c)) ? "dice" : "number", ref);
      return n;
    }
    const v = a.fields![name]!;
    if (typeof v === "number") return v;
    if (/^\s*-?\d+(\.\d+)?\s*$/.test(v)) return Number(v);
    const n = a.picked?.[name] ?? options?.(name, v);
    if (n !== undefined) return n;
    // a name with no number of its own (Luta, Força from a choice) is that sheet entry
    if (!isFormula(v) && !/[\d(]/.test(v)) { try { return sheet(v.trim()); } catch { throw new FormulaError("number", ref); } }
    if (busy.has(name)) throw new FormulaError("loop", ref);
    busy.add(name);
    try {
      const s = calc(v, look);
      if (sumHasDice(s)) throw new FormulaError("dice", ref);
      return s.k;
    } finally { busy.delete(name); }
  };
  return look;
}

/** The action's costs worked out: each line's value and most (or why not). */
/** Its formula fields and its DC, worked out with `look` (the sheet's numbers behind the action's own); those that can't be stay as written. */
export function workFields(a: Action, look: (ref: string) => number) {
  delete a.worked; delete a.fieldWrong; delete a.crit;
  if (a.resist) delete a.resist.n;
  if (a.whenHit) delete a.whenHit.n;
  const crit: NonNullable<Action["crit"]> = {};
  for (const [role, name] of Object.entries(a.roles ?? {}) as ["threat" | "times", string][]) {
    try { const n = Math.round(look(name)); if (n > 0) crit[role] = n; } catch { /* the table's own */ }
  }
  if (Object.keys(crit).length) a.crit = crit;
  const worked: Record<string, number> = {}, wrong: Record<string, Wrong> = {};
  for (const [k, v] of Object.entries(a.fields ?? {})) {
    if (typeof v !== "string" || !isFormula(v)) continue;
    try { worked[k] = Math.round(look(k)); }
    catch (err) {
      if (err instanceof FormulaError && err.why === "dice" && err.ref?.toLowerCase() === k.toLowerCase()) continue; // a dice field (Dano: 1d8+%Força), rolled by its step
      wrong[k] = { why: err instanceof FormulaError ? err.why : "syntax", ...(err instanceof FormulaError && err.ref ? { ref: err.ref } : {}) };
    }
  }
  if (Object.keys(worked).length) a.worked = worked;
  if (Object.keys(wrong).length) a.fieldWrong = wrong;
  if (a.resist?.dc) {
    try { const s = calc(a.resist.dc.replace(/^\s*=/, ""), look); if (!sumHasDice(s)) a.resist.n = Math.round(s.k); } catch { /* shown as written */ }
  }
  if (a.whenHit?.by) {
    try { const s = calc(a.whenHit.by.replace(/^\s*=/, ""), look); if (!sumHasDice(s)) a.whenHit.n = Math.round(s.k); } catch { /* not usable */ }
  }
}

/** What the cast panel shows of a settled action: its fields (formulas worked out), its costs against their limits, its resistance. */
export function castFacts(a: Action) {
  const fields = Object.entries(a.fields ?? {}).map(([name, v]) => ({ name, value: String(a.worked?.[name] ?? v) }));
  // a cost worked out to 0 (a cantrip's slot, the slot of another level) isn't said; the roll pop-up still offers its row
  const costs = (a.cost ?? []).filter(c => c.value !== 0).map(c => ({ resource: costResource(c), value: c.value, max: c.max, over: c.value !== undefined && c.max !== undefined && c.value > c.max }));
  const upkeep = (a.upkeep ?? []).filter(c => c.value !== 0).map(c => ({ resource: costResource(c), value: c.value }));
  const r = a.resist, dc = r ? (r.n !== undefined ? String(r.n) : r.dc && !isFormula(r.dc) ? r.dc : "") : "";
  return { fields, costs, upkeep, ...(a.resisted ? { resisted: a.resisted } : {}), ...(a.degrees ? { degrees: a.degrees } : {}), resist: r ? { save: r.save, dc, onSuccess: r.onSuccess, ...(r.outcome ? { outcome: r.outcome } : {}) } : undefined, passives: (a.passives ?? []).map(p => p.label) };
}

export function workCosts(a: Action, look: (ref: string) => number) {
  for (const c of [...(a.cost ?? []), ...(a.upkeep ?? [])]) {
    delete c.wrong; delete c.value; delete c.max; delete c.of;
    const field = /^%\{(.+)\}$|^%([\p{L}\p{N}_]+)$/u.exec(c.resource.trim());
    if (field) {
      const k = Object.keys(a.fields ?? {}).find(x => same(x, (field[1] ?? field[2])!)), v = k !== undefined ? String(a.fields![k]).trim() : "";
      if (!v) { c.wrong = { why: "name", ref: c.resource }; continue; }
      c.of = v;
    }
    try {
      for (const [f, to] of [["formula", "value"], ["most", "max"]] as const) {
        const text = c[f];
        if (!text) continue;
        const s = calc(text, look);
        if (sumHasDice(s)) throw new FormulaError("dice");
        c[to] = Math.round(s.k);
      }
    } catch (err) {
      c.wrong = { why: err instanceof FormulaError ? err.why : "syntax", ...(err instanceof FormulaError && err.ref ? { ref: err.ref } : {}) };
    }
  }
  for (const s of a.spend ?? []) {
    delete s.wrong; delete s.n;
    try {
      const sum = calc(s.formula, look);
      if (sumHasDice(sum)) throw new FormulaError("dice");
      s.n = Math.max(0, Math.round(sum.k));
    } catch (err) {
      s.wrong = { why: err instanceof FormulaError ? err.why : "syntax", ...(err instanceof FormulaError && err.ref ? { ref: err.ref } : {}) };
    }
  }
}

/** What an action (worked out: `workCosts`) takes each turn of its caster, as the roll pop-up has it. */
export const upkeepOf = (a: Action): EffectCost[] => (a.upkeep ?? []).flatMap(c => (c.value ? [{ resource: costResource(c), value: c.value, each: true as const }] : []));

/**
 * What the system's library says of an action of that name: its resistance (the DC as a formula the sheet works out), the effect left
 * on who resists, how its caster keeps it going, its costs, once and each turn. For an effect put on by hand, and for a sheet's action that doesn't say.
 */
export function saidInLibrary(rules: ActionRules, label: string, look: (ref: string) => number, holds: Hold[] = []): { resist?: Action["resist"]; resisted?: string; degrees?: DegreeEffect[]; hold?: string; costs: EffectCost[] } | undefined {
  const raw = rules.library.find(x => same(x.label, label)), clean = raw && cleanAction(raw.action);
  if (!clean) return undefined;
  const a = kindFilled(clean, rules);
  workCosts(a, actionLookup(a, look, optionNumber(rules, a)));
  const hold = holdOf(rules, holds, a);
  // the DC's own fields, written out: what is left are the sheet's names
  const out = (text: string, deep = 0): string => text.replace(/%\{([^}]+)\}|%([\p{L}\p{N}_]+)/gu, (m, x?: string, y?: string) => {
    const k = deep > 3 ? undefined : Object.keys(a.fields ?? {}).find(f => same(f, (x ?? y)!));
    return k === undefined ? m : `(${out(String(a.fields![k]).replace(/^\s*=/, ""), deep + 1)})`;
  });
  const dc = a.resist?.dc && out(a.resist.dc.replace(/^\s*=/, "")), plain = dc && /^\((-?\d+)\)$/.exec(dc)?.[1];
  return { ...(a.resist ? { resist: { ...a.resist, ...(dc ? { dc: plain || dc } : {}) } } : {}), ...(a.resisted ? { resisted: a.resisted } : {}), ...(a.degrees ? { degrees: a.degrees } : {}), ...(hold ? { hold } : {}),
    costs: [...(a.cost ?? []).flatMap(c => (c.value ? [{ resource: costResource(c), value: c.value }] : [])), ...upkeepOf(a)] };
}

/** A `use` command ("/r heal 2d8+3 Cura") as an action of one step. */
export function actionOfUse(use: string): Action | undefined {
  const a = aimedRoll(use);
  if (!a) return undefined;
  const step: ActionStep = { do: a.way === "hurt" ? "atk" : a.way as StepKind };
  if (a.dice) step.dice = a.dice;
  if (a.hit) step.hit = a.hit;
  if (a.label) step.label = a.label;
  return { steps: [step] };
}

/** What an entry does when used: its action, or its `use` read as one. */
export const actionOf = (e: { action?: Action; use?: string }): Action | undefined => e.action ?? (e.use ? actionOfUse(e.use) : undefined);

/** Puts these effects on with the action: along with the first it puts on, else on its attack's or cure's targets, else in a step of their own. */
function alongWith(a: Action, names: string[]) {
  const at = a.steps.find(s => s.do === "effect" || (s.do === "atk" && s.effect)) ?? a.steps.find(s => s.do === "atk") ?? a.steps.find(s => s.do === "heal");
  const more = names.filter(n => !at?.effect || !same(n, at.effect));
  if (at) { if (more.length) at.with = more; }
  else a.steps.push({ do: "effect", effect: names[0]!, ...(names.length > 1 ? { with: names.slice(1) } : {}) });
}

/** A step's roll to hit and its damage as they're rolled: with what the token's effects, its options and the sheet's powers add. */
export const stepHit = (s: ActionStep) => (s.hit && s.fx?.hit ? withEffectsRoll(s.hit, s.fx.hit) : s.hit);
export function stepDice(s: ActionStep): string {
  const dice = s.dice && s.fx?.dice ? withEffectsRoll(s.dice, s.fx.dice) : s.dice ?? "";
  return dice && s.boost ? `${dice}${s.boost}` : dice;
}

/** A step as the chat's roll pop-up takes it (none for words, which are said, not rolled); an attack's critical and damage type
 *  from its action. `hit` may be a bonus alone ("+12"): the table rolls its main dice with it. */
export function stepAim(s: ActionStep, a?: Action): { way: AimWay; dice: string; label: string; hit?: string; extra?: string; extraType?: string; vs?: string[]; tests?: string[]; threat?: number; times?: number; setup?: { test?: false; hurts?: false; type?: string; critType?: string; critDamage?: string; tags?: string[]; pierce?: number; resource?: string; defense?: string; effects?: { name: string; crit?: true }[]; remove?: string[] }; save?: false; with?: string[]; given?: Record<string, number>; texts?: Record<string, string> } | null {
  if (s.do === "say") return null;
  const dice = stepDice(s), hit = stepHit(s), atk = s.do === "atk", said = (x?: string) => (x && !x.includes("%") ? x : ""), onHit = said(s.effect), onCrit = atk ? said(s.critEffect) : "", critType = atk ? said(s.critType) : "";
  const ends = s.do !== "save" && s.remove && !s.remove.includes("%") ? cleanWords(s.remove, LIMITS.effectName) : [];
  // what its options put on: along with its own effect, else as effects of the roll's
  const puts = (atk || s.do === "effect") && !!onHit, along = puts || s.do === "effect", told = a && (onHit || onCrit || s.do === "effect" || s.with);
  // an attack with nothing to roll to hit, only its action's save, asks no test; with no dice, an opposed test or a hit that only puts an effect on hurts nobody
  const untested = atk && !s.hit && !s.vs && !s.defense && s.save !== false && !!a?.resist?.save, harmless = atk && (!!s.vs || (!!s.hit && !!onHit)) && !dice && !s.extra;
  const effects = [...(puts ? [{ name: onHit }] : s.with && !along ? s.with.map(name => ({ name })) : []), ...(onCrit ? [{ name: onCrit, crit: true as const }] : [])];
  const setup = { ...(untested ? { test: false as const } : {}), ...(harmless ? { hurts: false as const } : {}), ...(atk && s.type ? { type: s.type } : {}), ...(critType ? { critType } : {}), ...(atk && s.critDamage ? { critDamage: s.critDamage } : {}), ...(atk && s.defense ? { defense: s.defense } : {}),
    ...(atk && said(s.tags) ? { tags: cleanWords(s.tags, LIMITS.effectName) } : {}), ...(atk && s.pierce ? { pierce: s.pierce } : {}), ...(said(s.resource) ? { resource: s.resource } : {}),
    ...(effects.length ? { effects } : {}), ...(ends.length ? { remove: ends } : {}) };
  const given = told ? actionNumbers(a) : {}, texts = told ? actionTexts(a) : {};
  return { ...(s.with && along ? { with: s.with } : {}), ...(Object.keys(given).length ? { given } : {}), ...(Object.keys(texts).length ? { texts } : {}), way: s.do === "atk" ? "hurt" : s.do, dice, label: s.label ?? "", ...(hit ? { hit } : {}), ...(hit && s.tests ? { tests: s.tests } : {}),
    ...(atk && s.extra ? { extra: s.extra, ...(said(s.extraType) ? { extraType: said(s.extraType) } : {}) } : {}), ...(s.save === false ? { save: false as const } : {}),
    ...(atk && s.vs && !s.vs.includes("%") ? { vs: s.vs.split(",").map(x => x.trim()).filter(Boolean).slice(0, 6) } : {}),
    ...(atk && s.hit && a?.crit?.threat ? { threat: a.crit.threat } : {}), ...(atk && s.hit && a?.crit?.times ? { times: a.crit.times } : {}),
    ...(Object.keys(setup).length ? { setup } : {}) };
}

/** The action's fields that are numbers, as worked out (Bônus: 2, Nível: 5): what the effects it puts on are told (their %Bônus). */
export function actionNumbers(a: Action): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(a.fields ?? {})) {
    const n = a.worked?.[k] ?? a.picked?.[k] ?? (typeof v === "number" ? v : /^\s*[+-]?\d+(\.\d+)?\s*$/.test(v) ? Number(v) : undefined);
    if (n !== undefined && Number.isFinite(n)) out[k] = Math.round(n);
  }
  return out;
}

/** The action's DC, as worked out: its resistance's, else its kind's DC field; undefined: it has none. The effects it puts on keep it. */
export function actionDc(rules: ActionRules, a: Action | undefined): number | undefined {
  if (!a) return undefined;
  const said = a.resist?.n ?? (/^\s*\d+\s*$/.test(a.resist?.dc ?? "") ? Number(a.resist!.dc) : undefined);
  if (said !== undefined) return said;
  const f = actionKind(rules, a.kind)?.fields.find(x => x.role === "dc");
  return f && Object.entries(actionNumbers(a)).find(([k]) => same(k, f.name))?.[1];
}

/** The action's fields that are words (Elemento: "fogo"): what the effects it puts on are told (their %Elemento). */
export function actionTexts(a: Action): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(a.fields ?? {}))
    if (typeof v === "string" && v.trim() && !/^\s*[+-]?\d+(\.\d+)?\s*$/.test(v) && a.worked?.[k] === undefined && a.picked?.[k] === undefined) out[k] = v.trim().slice(0, 60);
  return out;
}

/** What the action's duration field says (its kind's, by role), as its options left it. */
function durationSaid(rules: ActionRules, a: Action | undefined): string | undefined {
  const f = a && actionKind(rules, a.kind)?.fields.find(x => x.role === "duration"), k = f && Object.keys(a!.fields ?? {}).find(x => same(x, f.name));
  return k ? String(a!.fields![k]) : undefined;
}
/** How long the effects the action puts on last, by its kind's duration field (System -> Actions) as its options left it:
 *  "scene", "3", "1d4", "" (until taken off); undefined: each lasts its own. */
export function actionLasts(rules: ActionRules, a: Action | undefined): string | undefined {
  const said = durationSaid(rules, a);
  return said === undefined ? undefined : durationOfText(said);
}
/** The system's hold its caster keeps it going by: the one it names, or a duration that is one's name ("Sustentada"). */
export const holdOf = (rules: ActionRules, holds: Hold[], a: Action | undefined): string | undefined =>
  a && (holdNamed(holds, a.hold) ?? holdNamed(holds, durationSaid(rules, a)?.trim()))?.name;

/** The steps that open the pop-up, in order: step 1 opens the first; the cast panel will chain the rest. */
export const rolledSteps = (a: Action) => a.steps.filter(s => s.do !== "say");
/** An attack step among what it does, its kind's or its own: it can be called by its name ("/r attack:@me:Longsword"). */
export const attacksWith = (e: { action?: Action; use?: string }) => !!actionOf(e)?.steps.some(s => s.do === "atk");
/** More to it than one roll: steps, a resistance or its fields, for the cast panel. */
export const castable = (a: Action) => a.steps.length > 1 || !!a.resist || !!a.upkeep || Object.keys(a.fields ?? {}).length > 0 || !!a.options?.length;
/** Words the action says in the chat when used. */
export const saidSteps = (a: Action) => a.steps.filter(s => s.do === "say").map(s => s.label!);

/** A choice field's option number in the system (a range's distance), for `actionLookup`. */
export const optionNumber = (rules: ActionRules, a: Action) => (field: string, option: string) => {
  const def = actionKind(rules, a.kind)?.fields.find(f => f.name.toLowerCase() === field.toLowerCase());
  return actionList(rules, def?.list)?.options.find(o => o.name.toLowerCase() === option.toLowerCase())?.value;
};

/** The action's picks of the lists the roll pop-up shows (pinned ones, and the turn list `turnList`), by list name:
 *  "Execução" -> "Padrão", from its choice fields. */
export function actionPicks(rules: ActionRules, a: Action | undefined, turnList = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of (a && actionKind(rules, a.kind)?.fields) ?? []) {
    const list = actionList(rules, f.list), v = a?.fields?.[f.name];
    if (!list || typeof v !== "string" || !(list.pin || list.name.toLowerCase() === turnList.toLowerCase())) continue;
    const o = list.options.find(x => x.name.toLowerCase() === v.trim().toLowerCase());
    if (o) out[list.name] = o.name;
  }
  return out;
}

/** An action as the builder makes it for a kind: the kind's defaults where the action says nothing, its costs. */
export function filledAction(a: Action, rules: ActionRules): Action {
  const kind = actionKind(rules, a.kind);
  if (!kind) return a;
  const fields: Record<string, string | number> = {};
  for (const f of kind.fields) {
    const v = a.fields?.[f.name] ?? f.default;
    if (v !== undefined && v !== "") fields[f.name] = f.type === "number" && v !== "" && isFinite(Number(v)) ? Number(v) : v;
  }
  const dc = kind.fields.find(f => f.role === "dc");
  const resist = a.resist && !a.resist.dc && dc && fields[dc.name] !== undefined ? { ...a.resist, dc: `%{${dc.name}}` } : a.resist;
  // a cost naming a field the action left empty is left out (a power with no Custo PV costs no PV), as on the sheets
  const empty = (text: string) => [...text.matchAll(/%\{([^}]+)\}|%([\p{L}\p{N}_]+)/gu)].some(m => {
    const name = (m[1] ?? m[2]!).trim();
    return kind.fields.some(f => same(f.name, name)) && !Object.keys(fields).some(k => same(k, name));
  });
  const costs = kind.costs.filter(c => !empty(c.formula) && !empty(c.resource)), { picked, cells } = listPicks(kind, fields, rules);
  return { ...a, kind: kind.name, ...(Object.keys(fields).length ? { fields } : { fields: undefined }), ...(resist ? { resist } : {}),
    ...(picked ? { picked } : {}), ...(cells ? { cells } : {}),
    ...(costs.length ? { cost: costs.map(c => ({ ...c })) } : {}) };
}

/** An action of a sheet's kind section, as the table's system has its kind: the kind's defaults where it says nothing, its
 *  costs when it has none, its DC field behind a resistance with none (unlike `filledAction`, what it says is kept). */
export function kindFilled(a: Action, rules: Pick<ActionRules, "kinds"> & Partial<Pick<ActionRules, "lists" | "game">>): Action {
  const kind = actionKind(rules, a.kind);
  if (!kind) return a;
  const fields = { ...a.fields };
  for (const f of kind.fields) {
    if (Object.keys(fields).some(k => same(k, f.name)) || f.default === undefined || f.default === "") continue;
    fields[f.name] = f.type === "number" && isFinite(Number(f.default)) ? Number(f.default) : f.default;
  }
  const dc = kind.fields.find(f => f.role === "dc"), dcName = dc && Object.keys(fields).find(k => same(k, dc.name));
  const save = kind.fields.find(f => f.role === "save"), saveName = save && Object.keys(fields).find(k => same(k, save.name));
  const said = saveName ? saidResist(save, fields[saveName]!, rules) : undefined;
  const was = said === null ? undefined : said ? { ...a.resist, ...said } : a.resist;
  const resist = was && !was.dc && dcName ? { ...was, dc: `%{${dcName}}` } : was;
  const { resist: _, resisted: _r, degrees: _d, ...other } = a;
  const named = (role: string) => { const d = kind.fields.find(f => f.role === role); return d && Object.keys(fields).find(k => same(k, d.name)); };
  // its kind's steps when it has none of its own; an attack's damage type and defense from its fields when it names none
  const type = named("type"), typed = type !== undefined ? String(fields[type]).trim() : "";
  const defense = named("defense"), against = defense !== undefined ? String(fields[defense]).trim() : "";
  // a step naming a field the entry left empty is left out (a power with no Cura doesn't heal); a label naming fields says what's in them
  const REF = /%\{([^}]+)\}|%([\p{L}\p{N}_]+)/gu;
  const valueOf = (name: string) => {
    const k = Object.keys(fields).find(x => same(x, name.trim()));
    return k !== undefined ? String(fields[k]).trim() : kind.fields.some(f => same(f.name, name)) ? "" : undefined;
  };
  const empty = (text: string | undefined) => !!text && [...text.matchAll(REF)].some(m => valueOf(m[1] ?? m[2]!) === "");
  const resisted = empty(a.resisted) ? "" : a.resisted?.replace(REF, (m, x?: string, y?: string) => valueOf((x ?? y)!) ?? m).trim();
  const degrees = a.degrees?.flatMap(d => (empty(d.effect) ? [] : [{ ...d, effect: d.effect.replace(REF, (m, x?: string, y?: string) => valueOf((x ?? y)!) ?? m).trim() }]));
  const asSaid = a.steps.length ? a.steps : cleanAction({ steps: kind.steps ?? [] })?.steps ?? [], again = a.options?.some(o => o.fields);
  const steps = asSaid.flatMap(s0 => {
    const s1 = s0.do === "atk" && !s0.type && typed ? { ...s0, type: typed } : s0;
    const s = s1.do === "atk" && !s1.defense && against ? { ...s1, defense: against } : s1;
    if ([s.formula, s.hitFormula, s.label].some(empty)) return [];
    // in an extra damage, a field the entry left empty is 0 (an attack with no Dano Extra still adds its attribute); nothing but empty fields: no extra
    const filledExtra = empty(s.extraFormula) ? s.extraFormula!.replace(REF, (m, x?: string, y?: string) => (valueOf((x ?? y)!) === "" ? "0" : m)) : undefined;
    const { extraFormula: _f, ...plain } = s;
    const t0: ActionStep = filledExtra === undefined ? s : /^[\s0+-]*$/.test(filledExtra) ? plain : { ...s, extraFormula: filledExtra };
    // (a critical's own damage naming an empty field: it has none)
    const { critFormula: _cf, ...common } = t0, t1: ActionStep = empty(t0.critFormula) ? common : t0;
    const { pierceFormula: _pf, ...blunt } = t1, t: ActionStep = empty(t1.pierceFormula) ? blunt : t1;
    // opposed by, the effect on hit and what a critical does, with the fields' values; a field left empty: none
    const fill = (text?: string) => text?.replace(REF, (m, x?: string, y?: string) => valueOf((x ?? y)!) ?? m).trim();
    // (what it ends: a list, its empty fields are only left out of it)
    const remove = cleanWords(fill(t.remove) ?? "", LIMIT.label).join(", "), tags = cleanWords(fill(t.tags) ?? "", LIMIT.label).join(", ");
    const { vs: _v, effect: _e, critEffect: _c, critType: _t, extraType: _x, remove: _r, tags: _g, resource: _s, ...u } = t, has = (text?: string) => (empty(text) ? "" : fill(text));
    const vs = has(t.vs), effect = has(t.effect), critEffect = has(t.critEffect), critType = has(t.critType), extraType = has(t.extraType), resource = has(t.resource);
    const w: ActionStep = { ...u, ...(vs ? { vs } : {}), ...(effect ? { effect } : {}), ...(critEffect ? { critEffect } : {}), ...(critType ? { critType } : {}), ...(extraType ? { extraType } : {}), ...(tags ? { tags } : {}), ...(resource ? { resource } : {}), ...(remove ? { remove } : {}) };
    return w.label?.includes("%") ? [{ ...w, label: w.label.replace(REF, (m, x?: string, y?: string) => valueOf((x ?? y)!) ?? m) }] : [w];
  });
  // what it does when its bearer is hit, from its fields, when it says nothing itself (a power that's Durão or Armadura arcana)
  const reactName = named("react"), does = reactName !== undefined ? reactionOf(String(fields[reactName])) : undefined, by = named("reactBy");
  const whenHit = !a.whenHit && does && (does === "half" || (by !== undefined && String(fields[by]).trim() !== ""))
    ? { does, ...(does !== "half" ? { by: `%{${by}}` } : {}) } : undefined;
  const roles: NonNullable<Action["roles"]> = {};
  for (const r of ["threat", "times"] as const) { const k = named(r); if (k) roles[r] = k; }
  const { picked, cells } = listPicks(kind, fields, rules);
  const ladders = Object.fromEntries(kind.fields.flatMap(f => { const l = f.type === "formula" && f.list && rules.lists ? actionList({ lists: rules.lists }, f.list) : undefined; return l ? [[f.name, l]] : []; }));
  const costs = kind.costs.filter(c => !empty(c.formula) && !empty(c.resource));
  // what it takes from the sheet: not with a field left empty (a sword has no Munição, a rope no Gasta)
  const spend = (kind.spends ?? []).flatMap((s): ActionSpend[] => {
    const from = s.row ? valueOf(s.row) : undefined;
    if (empty(s.formula) || (s.row && !from)) return [];
    const leaves = empty(s.leaves) ? "" : s.leaves?.replace(REF, (m, x?: string, y?: string) => valueOf((x ?? y)!) ?? m).trim();
    return [{ column: s.column, formula: s.formula, ...(from ? { from } : {}), ...(leaves ? { leaves } : {}) }];
  });
  const { spend: _sp, ...rest } = other;
  return { ...rest, ...(Object.keys(ladders).length ? { ladders } : {}), kind: kind.name, steps, ...(again ? { asSaid: { steps: asSaid, ...(a.resisted ? { resisted: a.resisted } : {}), ...(a.degrees ? { degrees: a.degrees } : {}) } } : {}), ...(Object.keys(fields).length ? { fields } : {}), ...(resist ? { resist } : {}), ...(resisted ? { resisted } : {}), ...(degrees?.length ? { degrees } : {}), ...(whenHit ? { whenHit } : {}),
    // a cost naming a field the entry left empty is left out (a power with no Custo costs nothing)
    ...(!a.cost?.length && costs.length ? { cost: costs.map(c => ({ ...c })) } : {}), ...(spend.length ? { spend } : {}),
    ...(Object.keys(roles).length ? { roles } : {}), ...(picked ? { picked } : {}), ...(cells ? { cells } : {}) };
}

type ListRules = Pick<ActionRules, "kinds"> & Partial<Pick<ActionRules, "lists" | "game">>;
const listOf = (rules: ListRules, def: ActionFieldDef | undefined) => (def?.type === "choice" && (rules.lists || rules.game) ? actionList({ lists: rules.lists ?? [], game: rules.game }, def.list) : undefined);

/** Its choice fields' options in the system's lists: each one's number (a range's distance) and what it has in the list's columns. */
function listPicks(kind: ActionKind, fields: Record<string, string | number>, rules: ListRules) {
  const picked: Record<string, number> = {}, cells: Record<string, Record<string, string | number>> = {};
  for (const f of kind.fields) {
    const k = f.type === "choice" ? Object.keys(fields).find(x => same(x, f.name)) : undefined, v = k !== undefined ? fields[k] : undefined;
    const o = typeof v === "string" ? listOf(rules, f)?.options.find(x => same(x.name, v)) : undefined;
    if (o?.value !== undefined) picked[k!] = o.value;
    if (o?.cells && Object.keys(o.cells).length) cells[k!] = { ...o.cells };
  }
  return { picked: Object.keys(picked).length ? picked : undefined, cells: Object.keys(cells).length ? cells : undefined };
}

/** The resistance its save field names: from the columns of the option it picked (the list's save and outcome), else read from
 *  the words ("Vontade anula"). null: none (an option with no save in a list that has them, "-"). */
function saidResist(def: ActionFieldDef | undefined, v: string | number, rules: ListRules): ReturnType<typeof resistOf> & { outcome?: string } | null | undefined {
  const list = listOf(rules, def), o = list?.options.find(x => same(x.name, String(v)));
  const sc = listColumn(list, "save"), oc = listColumn(list, "outcome");
  if (!o || (!sc && !oc)) return resistOf(String(v));
  const words = resistOf(o.name), save = sc ? o.cells?.[sc.name] : words?.save, on = oc ? o.cells?.[oc.name] : words?.onSuccess;
  if (!save) return null;
  // one of the built-ins, else an outcomes list's option (the other left unset, so it replaces what the action said)
  const built = RESIST_OUTCOMES.includes(on as never) ? on as (typeof RESIST_OUTCOMES)[number] : undefined;
  return { save: String(save), onSuccess: built, outcome: !built && typeof on === "string" && on ? on : undefined };
}

/** After options changed its fields: its choices' numbers and columns, and the resistance its save field names, again. */
function repicked(a: Action, rules: ListRules, changed: string[]) {
  const kind = actionKind(rules, a.kind);
  if (!kind || !a.fields) return;
  const { picked, cells } = listPicks(kind, a.fields, rules);
  if (picked) a.picked = picked; else delete a.picked;
  if (cells) a.cells = cells; else delete a.cells;
  const save = kind.fields.find(f => f.role === "save"), name = save && changed.find(k => same(k, save.name));
  if (!name) return;
  const said = saidResist(save, a.fields[name] ?? "", rules);
  if (said === null) delete a.resist;
  else if (said) a.resist = { ...a.resist, ...said, ...(a.resist?.dc ? {} : (() => { const dc = kind.fields.find(f => f.role === "dc"), k = dc && Object.keys(a.fields!).find(x => same(x, dc.name)); return k ? { dc: `%{${k}}` } : {}; })()) };
}

/**
 * A resistance as a sheet writes it: "Vontade anula", "Reflexos reduz à metade", "Fortitude parcial" → the test and what a success
 * does (anula, desacredita: nothing; metade, half: half; parcial: the lesser part). null: none ("nenhuma", "-", "none").
 */
export function resistOf(said: string): { save: string; onSuccess?: (typeof RESIST_OUTCOMES)[number] } | null | undefined {
  const s = said.trim();
  if (!s) return undefined;
  if (/^(-+|—|nenhum[a]?|none|no)$/i.test(s)) return null;
  const word = s.split(/[\s,(]+/)[0]!;
  const onSuccess = /metade|half/i.test(s) ? "half" : /parcial|partial/i.test(s) ? "partial" : /anula|desacredita|negat|none/i.test(s) ? "none" : undefined;
  return { save: word.charAt(0).toUpperCase() + word.slice(1), ...(onSuccess ? { onSuccess } : {}) };
}

/** An action as a JSON sheet's entry (docs/character-sheet-json.md), filled from its kind: to paste into a sheet. */
export function entryOfAction(label: string, a: Action, rules: ActionRules, text = "", passive?: unknown) {
  const action = cleanAction(filledAction(a, rules));
  return { label: label.trim() || "?", ...(text.trim() ? { text: text.trim() } : {}), ...(action ? { action } : {}), ...(passive ? { passive } : {}) };
}
