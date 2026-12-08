// turns.ts — the turn economy (System -> Turn economy): how many moves, actions and reactions a token has each turn, and what
// spending them does. No game is named: Mighty Blade is 1 move and 1 action, Pathfinder 2e 3 actions that may be moves, and so on.
// A move lasts until the token acts: dragging it on and on, or step by step with the arrow keys, is one move. When the token's
// movement is known (`speed`: its resource of that name, "Deslocamento" 9 m), going farther than that spends the next move, or an
// action turned into one.
import { cleanGrid, roundCell, type Grid } from "./grid";
import type { Point } from "./tokens";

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
};
export const DEFAULT_TURNS: TurnEconomy = { mode: "off", moves: 1, actions: 1, bonus: 0, reactions: 1, movesAsActions: false, actionsAsMoves: true, splitMoves: false, speed: "" };
export const MAX_TURN_PARTS = 9;
/** A count of −1: as many as wanted (Tormenta20's reactions). */
export const UNLIMITED = -1;
export const isUnlimited = (n: number) => n < 0;
/** Whether `limit` leaves room for `more` after `used`. */
const room = (limit: number, used: number, more = 1) => isUnlimited(limit) || used + more <= limit;

const count = (v: unknown, or: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(MAX_TURN_PARTS, Math.max(UNLIMITED, n)) : or; };
const bool = (v: unknown, or: boolean) => (typeof v === "boolean" ? v : or);
export function cleanTurns(raw: any): TurnEconomy {
  const d = DEFAULT_TURNS;
  return {
    mode: TURN_MODES.includes(raw?.mode) ? raw.mode : d.mode,
    moves: count(raw?.moves, d.moves), actions: count(raw?.actions, d.actions), bonus: count(raw?.bonus, d.bonus), reactions: count(raw?.reactions, d.reactions),
    movesAsActions: bool(raw?.movesAsActions, d.movesAsActions), actionsAsMoves: bool(raw?.actionsAsMoves, d.actionsAsMoves), splitMoves: bool(raw?.splitMoves, d.splitMoves),
    speed: typeof raw?.speed === "string" ? raw.speed.trim().slice(0, 40) : d.speed,
  };
}

/** How many cells apart two places are (table pixels), in a straight line, by the grid's rule for diagonals. */
export function cellsBetween(raw: Grid | null, a: Point, b: Point): number {
  const g = cleanGrid(raw);
  if (g.type !== "orthogonal") { const one = roundCell(g); return Math.hypot((b.x - a.x) / one.x, (b.y - a.y) / one.y); }
  const x = Math.abs(Math.round((b.x - a.x) / g.width)), y = Math.abs(Math.round((b.y - a.y) / g.height)), diag = Math.min(x, y);
  return { one: Math.max(x, y), double: x + y, alternate: Math.max(x, y) + Math.floor(diag / 2), exact: Math.hypot(x, y) }[g.diagonals];
}

/** What a roll costs its token's turn: 1 to 3 actions (Pathfinder 2e's activities), a bonus action, a reaction, or nothing. */
export const TURN_COSTS = ["action", "action2", "action3", "bonus", "reaction", "free"] as const;
export type TurnCost = (typeof TURN_COSTS)[number];
export const cleanCost = (v: unknown): TurnCost => (TURN_COSTS.includes(v as TurnCost) ? v as TurnCost : "action");
const ACTIONS: Partial<Record<TurnCost, number>> = { action: 1, action2: 2, action3: 3 };

/**
 * What a token in the turn order has used since its turn began (reactions: since its last turn began). `run`: it's moving now;
 * `d`: how many cells it went in this move, `p`: how many moves (or actions) it has paid for it.
 */
export type Spent = { m: number; a: number; b?: number; r: number; run?: boolean; d?: number; p?: number };
/** One step of a move: how many cells, and how many one move goes (null: unknown, the move counts whatever its length). */
export type MoveStep = { cells: number; speed: number | null };
export type TurnUse = "move" | TurnCost;
/** Why it couldn't: not its turn, or none left of that. */
export type TurnOver = "turn" | "move" | "act" | "bonus" | "reaction";

/** What spending `use` leaves, and whether it went over. `own`: it's that token's turn (acting out of it is a reaction). */
export function spend(e: TurnEconomy, s: Spent | undefined, use: TurnUse, own: boolean, step?: MoveStep): { spent: Spent; over: TurnOver | null } {
  const was: Spent = s ?? { m: 0, a: 0, r: 0 };
  if (use === "move") {
    if (!own) return { spent: was, over: "turn" };
    const speed = step?.speed && step.speed > 0 ? step.speed : null;
    const far = speed ? (was.run ? was.d ?? 0 : 0) + step!.cells : 0;
    const need = speed ? Math.max(1, Math.ceil(far / speed - 1e-6)) : 1;
    const next: Spent = { ...was, run: true, ...(speed ? { d: Math.round(far * 100) / 100 } : {}) };
    let paid = was.run ? was.p ?? 1 : 0;
    for (; paid < need; paid++) {
      if (room(e.moves, next.m)) next.m++;
      else if (e.actionsAsMoves && room(e.actions, next.a)) next.a++;
      else return { spent: speed ? { ...next, p: need } : next, over: "move" };      // said once for each move it went past
    }
    return { spent: speed ? { ...next, p: paid } : next, over: null };
  }
  if (use === "free") return { spent: was, over: null };
  const { run, d, p, ...rest } = was;
  const still: Spent = e.splitMoves && run ? was : rest;               // acting ends a move, unless moves may be split
  if (!own || use === "reaction") return room(e.reactions, still.r) ? { spent: { ...still, r: still.r + 1 }, over: null } : { spent: still, over: "reaction" };
  if (use === "bonus") { const b = still.b ?? 0; return room(e.bonus, b) ? { spent: { ...still, b: b + 1 }, over: null } : { spent: still, over: "bonus" }; }
  const n = ACTIONS[use] ?? 1;
  const fromActions = isUnlimited(e.actions) ? n : Math.max(0, Math.min(n, e.actions - still.a)), fromMoves = n - fromActions;
  if (fromMoves > 0 && (!e.movesAsActions || !room(e.moves, still.m, fromMoves))) return { spent: still, over: "act" };
  return { spent: { ...still, a: still.a + fromActions, m: still.m + fromMoves }, over: null };
}

/** What's left; an unlimited part stays UNLIMITED. */
const leftPart = (limit: number, used = 0) => (isUnlimited(limit) ? UNLIMITED : Math.max(0, limit - used));
export const leftOf = (e: TurnEconomy, s: Spent | undefined) => ({
  moves: leftPart(e.moves, s?.m), actions: leftPart(e.actions, s?.a), bonus: leftPart(e.bonus, s?.b), reactions: leftPart(e.reactions, s?.r),
});

/** The parts of a turn an effect may change (System -> Effects): Hasted +1 action, Slowed −1, Paralyzed moves = 0 and actions = 0. */
export const TURN_PARTS = ["moves", "actions", "bonus", "reactions"] as const;
export type TurnPart = (typeof TURN_PARTS)[number];
/** `set`: the part becomes `value` (0–9, or −1 for unlimited); otherwise `value` (−9–9) is added to it. */
export type TurnChange = { part: TurnPart; value: number; set?: boolean };
/** Each part once, within limits; an add of 0 does nothing and isn't kept. */
export function cleanTurnChanges(raw: unknown): TurnChange[] {
  const out: TurnChange[] = [];
  for (const c of Array.isArray(raw) ? raw : []) {
    const part = c?.part as TurnPart, set = c?.set === true, n = Math.round(Number(c?.value));
    if (!TURN_PARTS.includes(part) || !Number.isFinite(n) || out.some(x => x.part === part)) continue;
    const value = Math.min(MAX_TURN_PARTS, Math.max(set ? UNLIMITED : -MAX_TURN_PARTS, n));
    if (!set && value === 0) continue;
    out.push({ part, value, ...(set ? { set } : {}) });
  }
  return out;
}

/**
 * A token's turn with its effects' changes: the effects on it (by name) looked up among the master's (`book`). Adds count first, then
 * a "set" overrules them (several: the lowest wins, so Paralyzed beats Hasted; unlimited counts as the highest). Never below 0 nor
 * above 9; an unlimited part stays unlimited whatever is added to it.
 */
export function economyOf(e: TurnEconomy, on: readonly { name: string }[] | undefined, book: readonly { name: string; turn?: TurnChange[] }[]): TurnEconomy {
  if (!on?.length) return e;
  const changes = on.flatMap(x => book.find(b => b.name.toLowerCase() === x.name.toLowerCase())?.turn ?? []);
  if (!changes.length) return e;
  const out = { ...e };
  for (const part of TURN_PARTS) {
    const mine = changes.filter(c => c.part === part), sets = mine.filter(c => c.set);
    if (sets.length) {
      const capped = sets.filter(c => !isUnlimited(c.value)).map(c => c.value);
      out[part] = capped.length ? Math.min(...capped) : UNLIMITED;
    } else if (!isUnlimited(e[part])) out[part] = Math.min(MAX_TURN_PARTS, Math.max(0, e[part] + mine.reduce((sum, c) => sum + c.value, 0)));
  }
  return out;
}
