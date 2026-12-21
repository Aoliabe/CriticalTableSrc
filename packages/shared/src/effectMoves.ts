// effectMoves.ts — saves and costs belong to actions (2026-12-21): what is done says what it costs, who resists and what is left on
// whoever does; an effect is only what stays on a token. Systems written before had them on the effects (`save`, `onSave`, `cost`):
// reading one gives them to the actions of its library that put those effects on, so nothing written is lost.
import { ACTION_RULES, actionKind, type ActionKind, type ActionRules, type LibraryAction } from "./actionRules";
import { LIMITS } from "./limits";
import { TABLE_EFFECTS, cleanEffectCosts, type EffectCost } from "./system";

const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const same = (a: unknown, b: string) => String(a ?? "").trim().toLowerCase() === b.trim().toLowerCase();
const REF = /%\{([^}]+)\}|%([\p{L}\p{N}_]+)/gu;
type Plain = Record<string, any>;
type Old = { name: string; save: string; onSave: string; cost: EffectCost[] };

const oldOf = (e: Plain): Old => ({ name: line(e?.name, LIMITS.effectName), save: line(e?.save, TABLE_EFFECTS.rollable), onSave: line(e?.onSave, LIMITS.effectName), cost: cleanEffectCosts(e?.cost) });

/** What a field of the action is, its kind's default when it says nothing ("": empty). */
function fieldOf(a: Plain, kind: ActionKind | undefined, name: string): string {
  const said = Object.entries(a.fields ?? {}).find(([k]) => same(k, name))?.[1];
  return String(said ?? kind?.fields.find(f => same(f.name, name))?.default ?? "").trim();
}
const filled = (text: string, a: Plain, kind: ActionKind | undefined) => text.replace(REF, (_m, x?: string, y?: string) => fieldOf(a, kind, (x ?? y)!)).trim();

/** Whether using the action may put that effect on: a step of its (or of its kind) names it, or they share the name. */
function puts(x: LibraryAction, kind: ActionKind | undefined, name: string): boolean {
  if (same(x.label, name)) return true;
  const steps: Plain[] = Array.isArray(x.action.steps) && x.action.steps.length ? x.action.steps : kind?.steps ?? [];
  return steps.some(s => [s?.effect, s?.do === "effect" ? s.label : ""].some(n => typeof n === "string" && n && same(filled(n, x.action, kind), name)));
}

/** The action with what the effect said, where it says nothing itself. */
function given(action: Plain, kind: ActionKind | undefined, e: Old): Plain {
  const out: Plain = { ...action };
  const saveField = kind?.fields.find(f => f.role === "save");
  if (e.save && !out.resist?.save && !(saveField && fieldOf(out, kind, saveField.name))) out.resist = { save: e.save };
  if (e.onSave && !out.resisted) out.resisted = e.onSave;
  const each = e.cost.filter(c => c.each), once = e.cost.filter(c => !c.each);
  if (each.length && !out.upkeep?.length) out.upkeep = each.map(c => ({ resource: c.resource, formula: String(c.value) }));
  // a cost its kind (or itself) charges already isn't charged again
  const empty = (text: string) => [...text.matchAll(REF)].some(m => kind?.fields.some(f => same(f.name, (m[1] ?? m[2])!)) && !fieldOf(out, kind, (m[1] ?? m[2])!));
  const rules = () => (out.cost?.length ? out.cost : (kind?.costs ?? []).filter(c => !empty(c.formula) && !empty(c.resource))) as Plain[];
  for (const c of once) {
    if (rules().some(r => same(filled(String(r.resource), out, kind), c.resource))) continue;
    // its kind has a field for it, left empty ("Custo PM"): there
    const rule = out.cost?.length ? undefined : kind?.costs.find(r => same(r.resource, c.resource)), only = rule && /^\s*(?:%\{([^}]+)\}|%([\p{L}\p{N}_]+))\s*$/u.exec(rule.formula);
    const field = only && kind?.fields.find(f => same(f.name, (only[1] ?? only[2])!));
    if (field) out.fields = { ...out.fields, [field.name]: c.value };
    else out.cost = [...rules().map(r => ({ ...r })), { resource: c.resource, formula: String(c.value) }];
  }
  return out;
}

/**
 * The actions of a system whose effects were written with saves and costs, once they've moved: to every action of the library that
 * puts the effect on; an effect no action puts gets an action of its name that does just that. Effects with none change nothing.
 */
export function movedToActions(actions: ActionRules, rawEffects: unknown): ActionRules {
  const old = (Array.isArray(rawEffects) ? rawEffects : []).map(oldOf).filter(e => e.name && (e.save || e.cost.length));
  if (!old.length) return actions;
  const library = actions.library.map(x => ({ ...x }));
  for (const e of old) {
    let put = false;
    for (const x of library) {
      const kind = actionKind(actions, x.action.kind as string | undefined);
      if (!puts(x, kind, e.name)) continue;
      put = true;
      const next = given(x.action, kind, e);
      if (JSON.stringify(next).length <= ACTION_RULES.action) x.action = next;
    }
    if (!put && library.length < ACTION_RULES.library) library.push({ label: e.name.slice(0, ACTION_RULES.label), action: given({ steps: [{ do: "effect", label: e.name }] }, undefined, e) });
  }
  return { ...actions, library };
}

/** A table's actions with what a file of effects alone brought (its effects' saves and costs, moved): an action the table has only gains what it lacks. */
export function withMoved(table: ActionRules, moved: LibraryAction[]): ActionRules {
  const ours = new Set(table.library.map(x => x.label.toLowerCase()));
  const library = table.library.map(x => {
    const m = moved.find(y => same(y.label, x.label))?.action;
    if (!m) return x;
    const { resist, resisted, upkeep } = m, action = { ...(resist ? { resist } : {}), ...(resisted ? { resisted } : {}), ...(upkeep ? { upkeep } : {}), ...x.action };
    return { ...x, action };
  });
  return { ...table, library: [...library, ...moved.filter(m => !ours.has(m.label.toLowerCase()))] };
}
