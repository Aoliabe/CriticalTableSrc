// turns.ts — the turn economy (System -> Turn economy): how many moves, actions and reactions a token has each turn, and what
// spending them does. No game is named: Mighty Blade is 1 move and 1 action, Pathfinder 2e 3 actions that may be moves, and so on.
// A move lasts until the token acts: dragging it on and on, or step by step with the arrow keys, is one move. When the token's
// movement is known (`speed`: its resource of that name, "Deslocamento" 9 m), going farther than that spends the next move, or an
// action turned into one.
import { cleanGrid, roundCell, type Grid } from "./grid";
import type { Point } from "./tokens";
import type { ActionRules, OptionRole } from "./actionRules";

export const TURN_MODES = ["off", "count", "warn", "block"] as const;
/** off: nothing counted; count: shown only; warn: the chat says when a token goes over; block: players can't go over */
export type TurnMode = (typeof TURN_MODES)[number];
export type TurnEconomy = {
  mode: TurnMode;
  moves: number; actions: number; bonus: number; reactions: number;
  /** with no action left, an action may spend a move instead */
  movesAsActions: boolean;
  /** with no move left, a move may spend an action instead */
  actionsAsMoves: boolean;
  /** acting doesn't end a move: the token may go on moving after it, in the same move */
  splitMoves: boolean;
  /** the token's resource (by name) that says how far one move goes, in the grid's unit; "" counts moves, not distance */
  speed: string;
  /** an action list (System -> Actions) whose options are the turn's parts, in place of moves, actions, bonus and reactions */
  list: string;
};
export const DEFAULT_TURNS: TurnEconomy = { mode: "off", moves: 1, actions: 1, bonus: 0, reactions: 1, movesAsActions: false, actionsAsMoves: true, splitMoves: false, speed: "", list: "" };
export const MAX_TURN_PARTS = 9;
/** A count of −1: as many as wanted (Tormenta20's reactions). */
export const UNLIMITED = -1;
export const isUnlimited = (n: number) => n < 0;

const count = (v: unknown, or: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(MAX_TURN_PARTS, Math.max(UNLIMITED, n)) : or; };
const bool = (v: unknown, or: boolean) => (typeof v === "boolean" ? v : or);
export function cleanTurns(raw: any): TurnEconomy {
  const d = DEFAULT_TURNS;
  return {
    mode: TURN_MODES.includes(raw?.mode) ? raw.mode : d.mode,
    moves: count(raw?.moves, d.moves), actions: count(raw?.actions, d.actions), bonus: count(raw?.bonus, d.bonus), reactions: count(raw?.reactions, d.reactions),
    movesAsActions: bool(raw?.movesAsActions, d.movesAsActions), actionsAsMoves: bool(raw?.actionsAsMoves, d.actionsAsMoves), splitMoves: bool(raw?.splitMoves, d.splitMoves),
    speed: typeof raw?.speed === "string" ? raw.speed.trim().slice(0, 40) : d.speed,
    list: typeof raw?.list === "string" ? raw.list.replace(/\s+/g, " ").trim().slice(0, 30) : d.list,
  };
}

/** How many cells apart two places are (table pixels), in a straight line, by the grid's rule for diagonals. */
export function cellsBetween(raw: Grid | null, a: Point, b: Point): number {
  const g = cleanGrid(raw);
  if (g.type !== "orthogonal") { const one = roundCell(g); return Math.hypot((b.x - a.x) / one.x, (b.y - a.y) / one.y); }
  const x = Math.abs(Math.round((b.x - a.x) / g.width)), y = Math.abs(Math.round((b.y - a.y) / g.height)), diag = Math.min(x, y);
  return { one: Math.max(x, y), double: x + y, alternate: Math.max(x, y) + Math.floor(diag / 2), exact: Math.hypot(x, y) }[g.diagonals];
}

/** What a roll costs its token's turn, with no turn list: 1 to 3 actions (Pathfinder 2e's activities), a bonus action, a reaction,
 *  or nothing. With a turn list, a cost is one of its options, by name. */
export const TURN_COSTS = ["action", "action2", "action3", "bonus", "reaction", "free"] as const;
export type TurnCost = string;
/** A cost as asked: a part's id or an option's name; unknown ones are the plan's plain action. */
export const cleanCost = (v: unknown): TurnCost => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, 30) : "action");

/**
 * A part of the turn: what a token has `n` of each turn (UNLIMITED: as many as wanted). `role`: what moving or acting out of turn
 * spends; `or`: the part spent instead when none of this is left; `takes`: what using it spends of other parts instead of itself
 * (it isn't counted then, nor shown: Pathfinder's two actions; a full action; a free one, taking nothing). Without a turn list
 * the parts are moves, actions, bonus actions and reactions, and the costs of two and three actions and a free one.
 */
export type TurnPartDef = { id: string; n: number; role?: OptionRole; or?: string; takes?: { id: string; n: number }[] };
export type TurnPlan = { parts: TurnPartDef[]; split: boolean; custom: boolean };
/** The parts that have no turn list, and their old names (an effect's change, a token's spent turn). */
export const BUILT_IN_PARTS = ["move", "action", "bonus", "reaction"] as const;
const OLD_PART: Record<string, string> = { moves: "move", actions: "action", reactions: "reaction" };
const SPENT_KEY: Record<string, "m" | "a" | "b" | "r"> = { move: "m", action: "a", bonus: "b", reaction: "r" };
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The turn's parts: the turn list's options when it names one with options, else the built-in ones from the counts. */
export function turnPlan(e: TurnEconomy, actions?: Pick<ActionRules, "lists">): TurnPlan {
  const list = e.list ? actions?.lists.find(l => same(l.name, e.list)) : undefined;
  if (list?.options.length) {
    const parts: TurnPartDef[] = list.options.map(o => {
      const t = o.turn ?? {}, n = o.value === undefined ? UNLIMITED : Math.min(MAX_TURN_PARTS, Math.max(UNLIMITED, Math.round(o.value)));
      return { id: o.name, n, ...(t.role ? { role: t.role } : {}), ...(t.or && !same(t.or, o.name) ? { or: t.or } : {}),
        ...(t.takes ? { takes: t.takes.map(x => ({ id: x.name, n: x.n })) } : {}) };
    });
    if (!parts.some(p => same(p.id, "free"))) parts.push({ id: "free", n: UNLIMITED, takes: [] });
    return { parts, split: e.splitMoves, custom: true };
  }
  return {
    parts: [
      { id: "move", n: e.moves, role: "move", ...(e.actionsAsMoves ? { or: "action" } : {}) },
      { id: "action", n: e.actions, ...(e.movesAsActions ? { or: "move" } : {}) },
      { id: "bonus", n: e.bonus },
      { id: "reaction", n: e.reactions, role: "reaction" },
      { id: "action2", n: UNLIMITED, takes: [{ id: "action", n: 2 }] },
      { id: "action3", n: UNLIMITED, takes: [{ id: "action", n: 3 }] },
      { id: "free", n: UNLIMITED, takes: [] },
    ],
    split: e.splitMoves, custom: false,
  };
}
export const partOfPlan = (plan: TurnPlan, id: string) => plan.parts.find(p => same(p.id, id));
/** The parts a token has a count of (what's shown left), not the costs made of others. */
export const countedParts = (plan: TurnPlan) => plan.parts.filter(p => !p.takes);
/** What a roll may cost: every part but the one moving spends, and the costs made of others. */
export const costsOf = (plan: TurnPlan) => plan.parts.filter(p => p.role !== "move" && (plan.custom || p.id !== "bonus" || p.n !== 0)
  && (!p.takes || p.takes.every(t => { const of = partOfPlan(plan, t.id); return !!of && (isUnlimited(of.n) || of.n >= t.n || !!of.or); })));

/**
 * What a token in the turn order has used since its turn began (reactions: since its last turn began): of the built-in parts in
 * `m`, `a`, `b`, `r`; of a turn list's, by option name in `u`. `run`: it's moving now; `d`: how many cells it went in this move,
 * `p`: how many moves (or actions) it has paid for it.
 */
export type Spent = { m: number; a: number; b?: number; r: number; u?: Record<string, number>; run?: boolean; d?: number; p?: number };
export const usedOf = (s: Spent | undefined, id: string) => { const k = SPENT_KEY[id]; return (k ? s?.[k] : s?.u?.[id]) ?? 0; };
function withUsed(s: Spent, id: string, n: number): Spent {
  const k = SPENT_KEY[id];
  return k ? { ...s, [k]: n } : { ...s, u: { ...s.u, [id]: n } };
}
/** One step of a move: how many cells, and how many one move goes (null: unknown, the move counts whatever its length). */
export type MoveStep = { cells: number; speed: number | null };
export type TurnUse = "move" | TurnCost;
/** Why it couldn't: not its turn, or none left of that part (its id). */
export type TurnOver = string;

/** `n` of a part spent, or what's missing taken from its fallback; null when even that falls short. */
function take(plan: TurnPlan, s: Spent, part: TurnPartDef, n: number, seen: string[] = []): Spent | null {
  const used = usedOf(s, part.id), has = isUnlimited(part.n) ? n : Math.max(0, Math.min(n, part.n - used)), rest = n - has;
  const next = has ? withUsed(s, part.id, used + has) : s;
  if (!rest) return next;
  const or = part.or ? partOfPlan(plan, part.or) : undefined;
  return or && !or.takes && !seen.includes(or.id) ? take(plan, next, or, rest, [...seen, part.id]) : null;
}

/** The plan's plain action: a cost that isn't known spends it. */
const plainPart = (plan: TurnPlan) => plan.parts.find(p => p.id === "action" && !plan.custom) ?? plan.parts.find(p => !p.role && !p.takes) ?? plan.parts[0]!;

/** What spending `use` leaves, and whether it went over. `own`: it's that token's turn (acting out of it is a reaction). */
export function spend(plan: TurnPlan, s: Spent | undefined, use: TurnUse, own: boolean, step?: MoveStep): { spent: Spent; over: TurnOver | null } {
  const was: Spent = s ?? { m: 0, a: 0, r: 0 };
  if (use === "move") {
    if (!own) return { spent: was, over: "turn" };
    const mover = plan.parts.find(p => p.role === "move");
    if (!mover) return { spent: was, over: null };                       // moves aren't counted
    const speed = step?.speed && step.speed > 0 ? step.speed : null;
    const far = speed ? (was.run ? was.d ?? 0 : 0) + step!.cells : 0;
    const need = speed ? Math.max(1, Math.ceil(far / speed - 1e-6)) : 1;
    let next: Spent = { ...was, run: true, ...(speed ? { d: Math.round(far * 100) / 100 } : {}) };
    let paid = was.run ? was.p ?? 1 : 0;
    for (; paid < need; paid++) {
      const took = take(plan, next, mover, 1);
      if (!took) return { spent: speed ? { ...next, p: need } : next, over: mover.id };      // said once for each move it went past
      next = took;
    }
    return { spent: speed ? { ...next, p: paid } : next, over: null };
  }
  const part = partOfPlan(plan, use) ?? plainPart(plan);
  if (part.takes && !part.takes.length) return { spent: was, over: null };     // free
  const { run, d, p, ...rest } = was;
  const still: Spent = plan.split && run ? was : rest;                 // acting ends a move, unless moves may be split
  if (!own || part.role === "reaction") {
    const reaction = plan.parts.find(x => x.role === "reaction");
    if (!reaction) return { spent: still, over: own ? null : "turn" };
    const took = take(plan, still, reaction, 1);
    return took ? { spent: took, over: null } : { spent: still, over: reaction.id };
  }
  let next: Spent | null = still;
  for (const t of part.takes ?? [{ id: part.id, n: 1 }]) {
    const of = partOfPlan(plan, t.id);
    next = of ? take(plan, next, of, t.n) : next;
    if (!next) return { spent: still, over: of!.id };
  }
  return { spent: next, over: null };
}

/** What's left of each counted part; an unlimited one stays UNLIMITED. */
export const leftOf = (plan: TurnPlan, s: Spent | undefined) =>
  countedParts(plan).map(p => ({ id: p.id, n: p.n, role: p.role, left: isUnlimited(p.n) ? UNLIMITED : Math.max(0, p.n - usedOf(s, p.id)) }));

/** The built-in parts an effect may change (System -> Effects), by their old names; with a turn list, its options. Hasted +1 action,
 *  Slowed −1, Paralyzed moves = 0 and actions = 0. */
export const TURN_PARTS = ["moves", "actions", "bonus", "reactions"] as const;
export type TurnPart = string;
/** `part`: a part's id or option's name. `set`: the part becomes `value` (0–9, or −1 for unlimited); otherwise `value` (−9–9) is added to it. */
export type TurnChange = { part: TurnPart; value: number; set?: boolean };
/** Each part once, within limits; an add of 0 does nothing and isn't kept. The old names (moves, actions, reactions) read as the parts'. */
export function cleanTurnChanges(raw: unknown): TurnChange[] {
  const out: TurnChange[] = [];
  for (const c of Array.isArray(raw) ? raw : []) {
    const named = typeof c?.part === "string" ? c.part.replace(/\s+/g, " ").trim().slice(0, 30) : "";
    const part = OLD_PART[named] ?? named, set = c?.set === true, n = Math.round(Number(c?.value));
    if (!part || !Number.isFinite(n) || out.some(x => same(x.part, part)) || out.length >= 8) continue;
    const value = Math.min(MAX_TURN_PARTS, Math.max(set ? UNLIMITED : -MAX_TURN_PARTS, n));
    if (!set && value === 0) continue;
    out.push({ part, value, ...(set ? { set } : {}) });
  }
  return out;
}

/**
 * A token's turn with its effects' changes: the effects on it (by name) looked up among the master's (`book`). Adds count first, then
 * a "set" overrules them (several: the lowest wins, so Paralyzed beats Hasted; unlimited counts as the highest). Never below 0 nor
 * above 9; an unlimited part stays unlimited whatever is added to it. Changes of parts the plan hasn't do nothing.
 */
export function economyOf(plan: TurnPlan, on: readonly { name: string }[] | undefined, book: readonly { name: string; turn?: TurnChange[] }[]): TurnPlan {
  if (!on?.length) return plan;
  const changes = on.flatMap(x => book.find(b => b.name.toLowerCase() === x.name.toLowerCase())?.turn ?? []).map(c => ({ ...c, part: OLD_PART[c.part] ?? c.part }));
  if (!changes.length) return plan;
  return { ...plan, parts: plan.parts.map(p => {
    if (p.takes) return p;
    const mine = changes.filter(c => same(c.part, p.id)), sets = mine.filter(c => c.set);
    if (sets.length) {
      const capped = sets.filter(c => !isUnlimited(c.value)).map(c => c.value);
      return { ...p, n: capped.length ? Math.min(...capped) : UNLIMITED };
    }
    return mine.length && !isUnlimited(p.n) ? { ...p, n: Math.min(MAX_TURN_PARTS, Math.max(0, p.n + mine.reduce((sum, c) => sum + c.value, 0))) } : p;
  }) };
}
