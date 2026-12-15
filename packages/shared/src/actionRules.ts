// actionRules.ts — what an action (a spell, a power, a skill's use) is in a given game: the system file's `actions` block.
// The action itself (apps/web shared/sheet/action.ts) is the same in every game; this names its words: how one is used
// (standard, move, reaction…), the ranges and what they measure, and the kinds (spell, power…) with the fields each shows,
// what they cost and their limit. Damage types, elements and saves are the targets' own (`targets.types`, `elements`, `saveFrom`).

/** The fields of an action's header a kind may show (all, when a kind names none). */
export const ACTION_FIELDS = ["circle", "tags", "activation", "range", "target", "area", "duration", "resist"] as const;
export type ActionField = (typeof ACTION_FIELDS)[number];
/** A range by name, and how far it reaches in the table's unit (none: touch, self, sight…). */
export type ActionRange = { name: string; distance?: number };
export type ActionKind = {
  name: string;
  fields?: ActionField[];
  /** the resource using one spends (PM, Mana…) */
  resource?: string;
  /** what it costs by circle/level: the first number is circle 1 (T20 spells: 1, 3, 6, 10, 15) */
  costByCircle?: number[];
  /** a formula its total cost must not go past when used ("%Nível") */
  limit?: string;
  /** its resistance's difficulty, unless the action says otherwise ("10+floor(%Nível/2)+%{key}") */
  dc?: string;
};
export type ActionRules = { activations: string[]; ranges: ActionRange[]; kinds: ActionKind[] };
export const DEFAULT_ACTIONS: ActionRules = { activations: [], ranges: [], kinds: [] };
export const ACTION_RULES = { activations: 16, ranges: 12, kinds: 12, word: 30, circles: 10, cost: 999, formula: 120, distance: 9999 } as const;

const word = (v: unknown, max: number = ACTION_RULES.word) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
/** Words, each once (any case), within a count. */
function words(raw: unknown, count: number): string[] {
  const out: string[] = [], seen = new Set<string>();
  for (const v of Array.isArray(raw) ? raw : []) {
    const w = word(v);
    if (w && !seen.has(w.toLowerCase()) && out.length < count) { seen.add(w.toLowerCase()); out.push(w); }
  }
  return out;
}

/** Within limits, whatever came in: named things each once, fields this version knows. */
export function cleanActionRules(raw: unknown): ActionRules {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const ranges: ActionRange[] = [], kinds: ActionKind[] = [], seenR = new Set<string>(), seenK = new Set<string>();
  for (const x of Array.isArray(r.ranges) ? r.ranges : []) {
    const name = word(typeof x === "string" ? x : x?.name), d = Number(x?.distance);
    if (!name || seenR.has(name.toLowerCase()) || ranges.length >= ACTION_RULES.ranges) continue;
    seenR.add(name.toLowerCase());
    ranges.push({ name, ...(isFinite(d) && d > 0 ? { distance: Math.min(Math.round(d * 10) / 10, ACTION_RULES.distance) } : {}) });
  }
  for (const k of Array.isArray(r.kinds) ? r.kinds : []) {
    const name = word(k?.name);
    if (!name || seenK.has(name.toLowerCase()) || kinds.length >= ACTION_RULES.kinds) continue;
    seenK.add(name.toLowerCase());
    const kind: ActionKind = { name };
    const fields = (Array.isArray(k.fields) ? k.fields : []).filter((f: unknown): f is ActionField => ACTION_FIELDS.includes(f as ActionField));
    if (fields.length) kind.fields = [...new Set(fields)] as ActionField[];
    const resource = word(k.resource);
    if (resource) kind.resource = resource;
    const costs = (Array.isArray(k.costByCircle) ? k.costByCircle : []).slice(0, ACTION_RULES.circles).map(Number);
    if (costs.length && costs.every((n: number) => Number.isInteger(n) && n >= 0 && n <= ACTION_RULES.cost)) kind.costByCircle = costs;
    for (const f of ["limit", "dc"] as const) { const v = word(k[f], ACTION_RULES.formula); if (v) kind[f] = v; }
    kinds.push(kind);
  }
  return { activations: words(r.activations, ACTION_RULES.activations), ranges, kinds };
}
/** Whether a game says anything about actions. */
export const hasActionRules = (a: ActionRules) => !!(a.activations.length || a.ranges.length || a.kinds.length);
/** What an action of that kind and circle costs by its kind's table (undefined: the kind has none, or not that far). */
export function circleCost(rules: ActionRules, kind: string | undefined, circle: number | undefined) {
  const k = kind ? rules.kinds.find(x => x.name.toLowerCase() === kind.toLowerCase()) : undefined;
  return k?.costByCircle && circle ? k.costByCircle[circle - 1] : undefined;
}
