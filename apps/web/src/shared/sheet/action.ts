// action.ts — an action (a spell, a power, a skill's use…) as data: its kind, the values of its kind's fields (the system's
// `actions`: "Círculo": 2, "Execução": "Padrão", "CD": "10+%Sab"), its resistance, what it costs, and the steps it takes when
// used, in order (roll to hit, damage, a save, an effect, words in the chat). An entry's `use` string ("/r heal 2d8+3") is an
// action of one step. Formulas (steps, costs, formula fields) may name the action's own fields and the sheet's entries.
// Options (enhancements), triggers and the cast panel come later. Nothing here knows of the table.
import { aimedRoll, actionKind, actionList, type ActionRules, type AimWay } from "@criticaltable/shared";
import { FormulaError, calc, sumHasDice, type FormulaWhy } from "./formula";

/** What a step does: the chat pop-up's ways (atk = hurt), or words said in the chat. */
export const STEP_KINDS = ["atk", "heal", "save", "effect", "say"] as const;
export type StepKind = (typeof STEP_KINDS)[number];
type Wrong = { why: FormulaWhy; ref?: string };
export type ActionStep = {
  do: StepKind;
  /** its dice ("6d6", "2d8+3"); worked out from `formula` when written with names ("2d8+%Sabedoria") */
  dice?: string;
  formula?: string;
  /** an attack's roll to hit ("1d20+12") */
  hit?: string;
  /** shown with the roll: "fogo", "Reflexos reduz à metade"; a `say` step's words */
  label?: string;
  /** its formula can't be worked out: why */
  wrong?: Wrong;
};
/** On a resistance roll that succeeds: nothing happens, half, or the action's lesser part. */
export const RESIST_OUTCOMES = ["none", "half", "partial"] as const;
/** What using it costs: a resource and a formula; `value` and `most` worked out against the sheet. */
export type ActionCost = { resource: string; formula: string; most?: string; value?: number; max?: number; wrong?: Wrong };
export type Action = {
  /** what sort it is, in the system's words: "Magia", "Poder"… */
  kind?: string;
  /** its kind's fields, by name: a number, words, an option's name or a formula */
  fields?: Record<string, string | number>;
  /** `n`: its DC worked out on the sheet (filled by `settle`) */
  resist?: { save: string; dc?: string; onSuccess?: (typeof RESIST_OUTCOMES)[number]; n?: number };
  cost?: ActionCost[];
  steps: ActionStep[];
  /** its formula fields worked out on the sheet (filled by `settle`) */
  worked?: Record<string, number>;
};

const LIMIT = { steps: 12, word: 40, label: 120, fields: 16, field: 120, formula: 300, roll: 60, costs: 4 };
const DICE = /^([+-]\d{1,3}|\d{0,3}d\d{1,4}(\s*[+-]\s*(\d{1,4}|\d{0,3}d\d{1,4}))*)$/i;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" && isFinite(v) ? String(v) : "");
const isFormula = (v: string) => /^\s*=/.test(v) || v.includes("%");
/** The first form's fixed header (step 1), read into fields by the names an older system block becomes (actionRules.ts). */
const OLD_FIELDS: Record<string, string> = { circle: "Circle", tags: "Tags", activation: "Activation", range: "Range", target: "Target", area: "Area", duration: "Duration" };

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
    const dc = str(r.resist.dc, LIMIT.formula), on = r.resist.onSuccess;
    out.resist = { save, ...(dc ? { dc } : {}), ...(RESIST_OUTCOMES.includes(on) ? { onSuccess: on } : {}) };
  }
  const cost: ActionCost[] = [];
  for (const c of Array.isArray(r.cost) ? r.cost : []) {
    const resource = str(c?.resource, LIMIT.word), formula = str(c?.formula ?? c?.value, LIMIT.formula), most = str(c?.most, LIMIT.formula);
    if (resource && formula && cost.length < LIMIT.costs) cost.push({ resource, formula, ...(most ? { most } : {}) });
  }
  if (cost.length) out.cost = cost;
  for (const s of Array.isArray(r.steps) ? r.steps.slice(0, LIMIT.steps) : []) {
    if (!s || !STEP_KINDS.includes(s.do)) continue;
    const step: ActionStep = { do: s.do };
    const dice = str(s.formula ?? s.dice, LIMIT.formula).replace(/\s+/g, "");
    if (dice && (s.do === "atk" || s.do === "heal")) {
      if (isFormula(dice)) step.formula = dice; else if (DICE.test(dice)) step.dice = dice;
    }
    const hit = str(s.hit, LIMIT.roll).replace(/\s+/g, "");
    if (hit && s.do === "atk" && DICE.test(hit)) step.hit = hit;
    const label = str(s.label, LIMIT.label);
    if (label) step.label = label;
    if (step.do === "say" && !label) continue;
    out.steps.push(step);
  }
  return out.steps.length || Object.keys(out).length > 1 ? out : undefined;
}

/** A name's number in the action's formulas: its own field when it has one by that name (a number, or a formula worked out in
 *  turn), else `sheet`'s. `options` gives a choice's number (a range's distance), when the system is at hand. */
export function actionLookup(a: Action, sheet: (ref: string) => number, options?: (field: string, option: string) => number | undefined) {
  const busy = new Set<string>();
  const look = (ref: string): number => {
    const name = Object.keys(a.fields ?? {}).find(k => k.toLowerCase() === ref.toLowerCase());
    if (name === undefined) return sheet(ref);
    const v = a.fields![name]!;
    if (typeof v === "number") return v;
    if (/^\s*-?\d+(\.\d+)?\s*$/.test(v)) return Number(v);
    const n = options?.(name, v);
    if (n !== undefined) return n;
    if (!isFormula(v) && !/[\d(]/.test(v)) throw new FormulaError("number", ref);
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
  delete a.worked;
  if (a.resist) delete a.resist.n;
  const worked: Record<string, number> = {};
  for (const [k, v] of Object.entries(a.fields ?? {})) {
    if (typeof v !== "string" || !isFormula(v)) continue;
    try { worked[k] = Math.round(look(k)); } catch { /* shown as written */ }
  }
  if (Object.keys(worked).length) a.worked = worked;
  if (a.resist?.dc) {
    try { const s = calc(a.resist.dc.replace(/^\s*=/, ""), look); if (!sumHasDice(s)) a.resist.n = Math.round(s.k); } catch { /* shown as written */ }
  }
}

/** What the cast panel shows of a settled action: its fields (formulas worked out), its costs against their limits, its resistance. */
export function castFacts(a: Action) {
  const fields = Object.entries(a.fields ?? {}).map(([name, v]) => ({ name, value: String(a.worked?.[name] ?? v) }));
  const costs = (a.cost ?? []).map(c => ({ resource: c.resource, value: c.value, max: c.max, over: c.value !== undefined && c.max !== undefined && c.value > c.max }));
  const r = a.resist, dc = r ? (r.n !== undefined ? String(r.n) : r.dc && !isFormula(r.dc) ? r.dc : "") : "";
  return { fields, costs, resist: r ? { save: r.save, dc, onSuccess: r.onSuccess } : undefined };
}

export function workCosts(a: Action, look: (ref: string) => number) {
  for (const c of a.cost ?? []) {
    delete c.wrong; delete c.value; delete c.max;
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

/** A step as the chat's roll pop-up takes it (none for words, which are said, not rolled). */
export function stepAim(s: ActionStep): { way: AimWay; dice: string; label: string; hit?: string } | null {
  if (s.do === "say") return null;
  return { way: s.do === "atk" ? "hurt" : s.do, dice: s.dice ?? "", label: s.label ?? "", ...(s.hit ? { hit: s.hit } : {}) };
}

/** The steps that open the pop-up, in order: step 1 opens the first; the cast panel will chain the rest. */
export const rolledSteps = (a: Action) => a.steps.filter(s => s.do !== "say");
/** More to it than one roll: steps, a resistance or its fields, for the cast panel. */
export const castable = (a: Action) => a.steps.length > 1 || !!a.resist || Object.keys(a.fields ?? {}).length > 0;
/** Words the action says in the chat when used. */
export const saidSteps = (a: Action) => a.steps.filter(s => s.do === "say").map(s => s.label!);

/** A choice field's option number in the system (a range's distance), for `actionLookup`. */
export const optionNumber = (rules: ActionRules, a: Action) => (field: string, option: string) => {
  const def = actionKind(rules, a.kind)?.fields.find(f => f.name.toLowerCase() === field.toLowerCase());
  return actionList(rules, def?.list)?.options.find(o => o.name.toLowerCase() === option.toLowerCase())?.value;
};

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
  return { ...a, kind: kind.name, ...(Object.keys(fields).length ? { fields } : { fields: undefined }), ...(resist ? { resist } : {}),
    ...(kind.costs.length ? { cost: kind.costs.map(c => ({ ...c })) } : {}) };
}

/** An action as a JSON sheet's entry (docs/character-sheet-json.md), filled from its kind: to paste into a sheet. */
export function entryOfAction(label: string, a: Action, rules: ActionRules, text = "") {
  const action = cleanAction(filledAction(a, rules));
  return { label: label.trim() || "?", ...(text.trim() ? { text: text.trim() } : {}), ...(action ? { action } : {}) };
}
