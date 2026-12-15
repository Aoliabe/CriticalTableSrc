// action.ts — an action (a spell, a power, a skill's use…) as data: a header of optional facts (how it's used, its range,
// its resistance…) and the steps it takes when used, in order (roll to hit, damage, a save, an effect, words in the chat).
// Step 1 of the action builder: types, checking, and the bridge from an entry's `use` string ("/r heal 2d8+3"), which is
// an action of one step. Options (enhancements), triggers and the system's own vocabulary come later. Nothing here knows of the table.
import { aimedRoll, circleCost, type ActionRules, type AimWay, type EffectCost } from "@criticaltable/shared";
import type { FormulaWhy } from "./formula";

/** What a step does: the chat pop-up's ways (atk = hurt), or words said in the chat. */
export const STEP_KINDS = ["atk", "heal", "save", "effect", "say"] as const;
export type StepKind = (typeof STEP_KINDS)[number];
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
  wrong?: { why: FormulaWhy; ref?: string };
};
/** On a resistance roll that succeeds: nothing happens, half, or the action's lesser part. */
export const RESIST_OUTCOMES = ["none", "half", "partial"] as const;
export type Action = {
  /** what sort it is, in the system's words: "spell", "power", "skill"… */
  kind?: string;
  tags?: string[];
  circle?: number;
  /** how it's used: "standard", "move", "reaction", "passive"… (free words until the system file names them) */
  activation?: string;
  range?: string;
  target?: string;
  area?: string;
  duration?: string;
  resist?: { save: string; dc?: string; onSuccess?: (typeof RESIST_OUTCOMES)[number] };
  steps: ActionStep[];
};

const LIMIT = { steps: 12, word: 40, label: 120, tags: 8, formula: 300, roll: 60 };
const DICE = /^([+-]\d{1,3}|\d{0,3}d\d{1,4}(\s*[+-]\s*(\d{1,4}|\d{0,3}d\d{1,4}))*)$/i;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" && isFinite(v) ? String(v) : "");
const isFormula = (v: string) => /^\s*=/.test(v) || v.includes("%");

/** An action as written: what doesn't fit is left out; one with no steps and no facts is nothing (undefined). */
export function cleanAction(raw: unknown): Action | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, any>, out: Action = { steps: [] };
  for (const k of ["kind", "activation", "range", "target", "area", "duration"] as const) { const v = str(r[k], LIMIT.word); if (v) out[k] = v; }
  const tags = (Array.isArray(r.tags) ? r.tags : []).map((t: unknown) => str(t, LIMIT.word)).filter(Boolean).slice(0, LIMIT.tags);
  if (tags.length) out.tags = tags;
  const circle = Number(r.circle);
  if (Number.isInteger(circle) && circle >= 0 && circle <= 20) out.circle = circle;
  const save = str(r.resist?.save, LIMIT.word);
  if (save) {
    const dc = str(r.resist.dc, LIMIT.formula), on = r.resist.onSuccess;
    out.resist = { save, ...(dc ? { dc } : {}), ...(RESIST_OUTCOMES.includes(on) ? { onSuccess: on } : {}) };
  }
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
/** Words the action says in the chat when used. */
export const saidSteps = (a: Action) => a.steps.filter(s => s.do === "say").map(s => s.label!);

/** What an action costs by its kind (the system's `actions`): its kind's resource, by its circle; none when the kind says no price. */
export function actionCost(a: Action, rules: ActionRules): EffectCost[] {
  const kind = a.kind ? rules.kinds.find(k => k.name.toLowerCase() === a.kind!.toLowerCase()) : undefined;
  const n = circleCost(rules, a.kind, a.circle);
  return kind?.resource && n !== undefined ? [{ resource: kind.resource, value: n }] : [];
}

/** An action as a JSON sheet's entry (docs/character-sheet-json.md), its cost from its kind: to paste into a sheet. */
export function entryOfAction(label: string, a: Action, rules: ActionRules, text = "") {
  const cost = actionCost(a, rules), action = cleanAction(a);
  return { label: label.trim() || "?", ...(text.trim() ? { text: text.trim() } : {}), ...(cost.length ? { cost } : {}), ...(action ? { action } : {}) };
}
