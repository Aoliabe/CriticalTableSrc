// fight.rules.ts — the turn order as plain values: who comes where, whose turn is next, what a turn does to effects.
import { type Effect, type Fight, type Fighter } from "@criticaltable/shared";

/** Highest first; those without a number last; a tie goes after the ones already there. */
export function placed(order: Fighter[], f: Fighter): Fighter[] {
  const rest = order.filter(x => x.id !== f.id);
  const at = f.init === null ? -1 : rest.findIndex(x => x.init === null || x.init < f.init!);
  return at < 0 ? [...rest, f] : [...rest.slice(0, at), f, ...rest.slice(at)];
}

/** `id` put right before `before` (null: last). */
export function moved(order: Fighter[], id: string, before: string | null): Fighter[] {
  const f = order.find(x => x.id === id);
  if (!f || id === before) return order;
  const rest = order.filter(x => x.id !== id);
  const at = rest.findIndex(x => x.id === before);
  return at < 0 ? [...rest, f] : [...rest.slice(0, at), f, ...rest.slice(at)];
}

/** What they used, without `id`'s (its turn begins, or it left); none left: no record at all. */
function spentWithout(spent: Fight["spent"], id: string | null): Pick<Fight, "spent"> {
  if (!spent) return {};
  const { [id ?? ""]: _, ...rest } = spent;
  return Object.keys(rest).length ? { spent: rest } : {};
}

/** The next one's turn, with all of its turn to use; after the last, a new round. */
export function forward({ order, turn, round, spent }: Fight): Fight {
  if (!order.length) return { order, turn: null, round: 0 };
  if (turn === null) return { order, turn: order[0]!.id, round: 1, ...spentWithout(spent, order[0]!.id) };
  const next = order[order.findIndex(x => x.id === turn) + 1];
  return next ? { order, turn: next.id, round, ...spentWithout(spent, next.id) } : { order, turn: order[0]!.id, round: round + 1, ...spentWithout(spent, order[0]!.id) };
}

/** The one before; before the very first turn it hasn't begun. */
export function backward({ order, turn, round, spent }: Fight): Fight {
  const i = order.findIndex(x => x.id === turn), kept = spentWithout(spent, null);
  if (i > 0) return { order, turn: order[i - 1]!.id, round, ...kept };
  return round > 1 ? { order, turn: order[order.length - 1]!.id, round: round - 1, ...kept } : { order, turn: null, round: 0 };
}

/** Without `id`; if it was their turn, it's the next one's. */
export function without(fight: Fight, id: string): Fight {
  const passed = fight.turn === id ? forward(fight) : fight;
  const order = fight.order.filter(x => x.id !== id);
  return passed.turn === id || !order.length ? { order, turn: null, round: 0 } : { order, turn: passed.turn, round: passed.round, ...spentWithout(passed.spent, id) };
}

/**
 * What players get: without the hidden ones, nobody's turn during theirs, and a round that only goes on once someone they see
 * acts in it.
 */
export function shown(fight: Fight, hidden: (id: string) => boolean): Fight {
  const order = fight.order.filter(f => !hidden(f.id));
  if (!order.length || fight.turn === null) return { order, turn: null, round: 0 };
  const seen = fight.spent && Object.fromEntries(Object.entries(fight.spent).filter(([id]) => !hidden(id)));
  if (!hidden(fight.turn)) return { order, turn: fight.turn, round: fight.round, ...(seen && Object.keys(seen).length ? { spent: seen } : {}) };
  const at = fight.order.findIndex(f => f.id === fight.turn);
  const begun = fight.order.slice(0, at).some(f => !hidden(f.id));
  return { order, turn: null, round: begun ? fight.round : fight.round - 1, ...(seen && Object.keys(seen).length ? { spent: seen } : {}) };
}

/** What's left of the effects once their bearer's turn is over, and what ended. */
export function afterTurn(effects: Effect[]): { left: Effect[]; ended: Effect[] } {
  const left: Effect[] = [], ended: Effect[] = [];
  for (const e of effects) {
    if (e.turns === null) { const { fresh: _, ...rest } = e; left.push(e.fresh ? rest : e); }
    else if (e.fresh) { const { fresh: _, ...rest } = e; left.push(rest); }
    else if (e.turns > 1) left.push({ ...e, turns: e.turns - 1 });
    else ended.push(e);
  }
  return { left, ended };
}

/** The effects as they were before that turn ended; what was put on or taken off since stays so. */
export function beforeTurn(now: Effect[], was: Effect[], ended: Effect[]): Effect[] {
  const back = was.filter(e => now.some(x => x.id === e.id) || ended.some(x => x.id === e.id));
  return [...back, ...now.filter(e => !was.some(x => x.id === e.id))];
}
