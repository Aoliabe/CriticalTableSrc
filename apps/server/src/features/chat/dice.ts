// dice.ts — dice expressions, rolled on the server with a cryptographic RNG. The whole notation is in docs/dice.md.
//   1d20+5   2d6+1d4+3   d%   4dF (Fate)   4d6kh3 (keep highest 3)   2d20kl1 (keep lowest)   5d6dl1 (drop lowest)
//   3d6! (a 6 rolls one more)   5d10!9 (9 or more does)   2d6r1 (a 1 is rolled again, once)   1d20r<3
//   6d10>=8 (dice alone: how many show 8 or more)   6d10f1>=8 (each 1 takes one away)   1d20+5>=15   1d100<=45 (the total)
//   max(2d8+2) = 18   min(2d8+2) = 4   avg(2d8+2) = 11 (each die at its highest, lowest or middle; the average rounds down)
// Anything after the expression is a label:  "1d20+5 attack"  →  label "attack".
import { randomInt } from "crypto";
import type { Die, Goal, Roll, RollPart } from "@criticaltable/shared";
import { Refusal } from "../../core/errors";

const MAX_DICE = 100;       // per group, as written
const MAX_ROLLED = 200;     // per group, with those that exploded or were rolled again
const MAX_SIDES = 1000;
const MAX_PARTS = 20;

/** The expression can't be rolled; the message says why. */
export class DiceError extends Refusal {
  constructor(message: string) { super("invalid", message); }
}

type Dice = Extract<RollPart, { kind: "dice" }>;
/** Not rolled: each die shows its highest face, its lowest, or the middle of them. */
export type Fixed = NonNullable<Roll["fixed"]>;
type Mods = { reroll?: number; explode?: number; keep?: { how: string; n: number }; fails?: number };

/** One group of dice, with what was written after it done in this order: rolled again, exploded, kept or dropped. */
function rollDice(sign: 1 | -1, count: number, sides: number, fate: boolean, mods: Mods, written: string, fixed?: Fixed): Dice {
  const low = fate ? -1 : 1, high = fate ? 1 : sides;
  const one = () => (fixed === "max" ? high : fixed === "min" ? low : fixed === "avg" ? (low + high) / 2 : randomInt(low, high + 1));
  // a fixed die is never rolled again, and doesn't explode (at its highest, it would forever)
  if (fixed) mods = { ...mods, reroll: undefined, explode: undefined };
  const rolls: Die[] = [];
  const add = (die: Die) => { if (rolls.length >= MAX_ROLLED) throw new DiceError(`That would roll more than ${MAX_ROLLED} dice.`); rolls.push(die); };
  for (let i = 0; i < count; i++) {
    let value = one();
    if (mods.reroll !== undefined && value <= mods.reroll) { add({ value, kept: false, rerolled: true }); value = one(); }
    add({ value, kept: true });
    // each die that explodes rolls one more, which may explode too
    while (mods.explode !== undefined && value >= mods.explode) { value = one(); add({ value, kept: true, extra: true }); }
  }
  if (mods.keep) {
    const { how, n } = mods.keep, live = rolls.map((r, i) => ({ v: r.value, i })).filter(o => rolls[o.i]!.kept).sort((a, b) => a.v - b.v);   // low → high
    const all = live.length;
    const drop = how === "kh" ? live.slice(0, Math.max(0, all - n)) : how === "kl" ? live.slice(Math.min(all, n)) : how === "dh" ? live.slice(Math.max(0, all - n)) : live.slice(0, Math.min(all, n));
    for (const o of drop) rolls[o.i]!.kept = false;
  }
  const subtotal = rolls.filter(r => r.kept).reduce((s, r) => s + r.value, 0);
  return { kind: "dice", sign, count, sides: fate ? 3 : sides, keep: written || null, rolls, subtotal, ...(fate ? { fate: true as const } : {}), ...(mods.fails !== undefined ? { fails: mods.fails } : {}) };
}

const twice = () => new DiceError("Write each of r, !, kh, f… once after the dice.");
/** What's written after the dice, in any order, each once. Null: something else is (a label, then). */
function readMods(text: string, at: number, sides: number, fate: boolean): { mods: Mods; written: string; end: number } | null {
  const mod = /(?:r(<=?)?(\d+)|!(\d*)|(kh|kl|dh|dl)(\d+)|f(\d+))/y, mods: Mods = {};
  let pos = at;
  for (;;) {
    mod.lastIndex = pos;
    const m = mod.exec(text);
    if (!m) break;
    if (m[2] !== undefined) {
      if (mods.reroll !== undefined) throw twice();
      mods.reroll = Number(m[2]) - (m[1] === "<" ? 1 : 0);
    } else if (m[3] !== undefined) {
      if (mods.explode !== undefined) throw twice();
      if (fate) throw new DiceError("Fate dice don't explode.");
      mods.explode = m[3] ? Number(m[3]) : sides;
      if (mods.explode < 2) throw new DiceError("Dice can only explode on 2 or more.");
    } else if (m[4] !== undefined) {
      if (mods.keep) throw twice();
      mods.keep = { how: m[4], n: Number(m[5]) };
    } else {
      if (mods.fails !== undefined) throw twice();
      mods.fails = Number(m[6]);
    }
    pos = mod.lastIndex;
  }
  if (mods.reroll !== undefined && mods.reroll >= (fate ? 1 : sides)) throw new DiceError("Every face would be rolled again.");
  return /^(?:[\s+<>-]|$)/.test(text.slice(pos)) ? { mods, written: text.slice(at, pos), end: pos } : null;
}

/** Rolls `input` (without the "/r "). Throws DiceError with a friendly message on bad input. `flat`: plain numbers will do (a heal of 8). */
export function roll(input: string, flat = false): Roll {
  // max(…), min(…) or avg(…) around the dice: what's inside is read as it is, then what comes after the ")"
  const whole = input.trim(), wrap = /^(max|min|avg)\s*\(([^()]*)\)/i.exec(whole);
  const fixed = wrap ? (wrap[1]!.toLowerCase() as Fixed) : undefined, inside = wrap ? wrap[2]!.trim() : "";
  const src = wrap ? `${inside} ${whole.slice(wrap[0].length).trim()}`.trim() : whole;
  const lower = src.toLowerCase();
  // one term: optional sign, then NdM (or Nd% or NdF) and what's written after it, or a plain number; a term must
  // end at a space, a sign or the end, so a label like "dodge" or "heal" is never read as dice
  const term = /\s*([+-]?)\s*(?:(\d*)d(\d+|%|f)|(\d+)(?=[\s+<>-]|$))/y;
  const parts: RollPart[] = [];
  let pos = 0;
  while (pos < lower.length) {
    term.lastIndex = pos;
    const t = term.exec(lower);
    // stop at the first thing that isn't a term — or a term without + / - after the first: that's the label
    if (!t || (parts.length && !t[1])) break;
    const sign: 1 | -1 = t[1] === "-" ? -1 : 1;
    if (t[4] !== undefined) {
      parts.push({ kind: "number", sign, value: Number(t[4]) });
      pos = term.lastIndex;
    } else {
      const count = t[2] === "" ? 1 : Number(t[2]), fate = t[3] === "f";
      const sides = fate ? 3 : t[3] === "%" ? 100 : Number(t[3]);
      const read = readMods(lower, term.lastIndex, sides, fate);
      if (!read) break;
      if (count < 1 || count > MAX_DICE) throw new DiceError(`Roll between 1 and ${MAX_DICE} dice at a time.`);
      if (sides < 2 || sides > MAX_SIDES) throw new DiceError(`Dice need between 2 and ${MAX_SIDES} sides.`);
      parts.push(rollDice(sign, count, sides, fate, read.mods, read.written, fixed));
      pos = read.end;
    }
    if (parts.length > MAX_PARTS) throw new DiceError(`That's a lot of parts — keep it to ${MAX_PARTS}.`);
  }
  if (wrap && pos < inside.length) throw new DiceError(`Only dice and numbers go inside ${fixed}( ) — for example ${fixed}(2d8+2)`);
  if (!parts.length) throw new DiceError("Write what to roll after /r — for example /r 1d20+5");
  if (!flat && !parts.some(p => p.kind === "dice")) throw new DiceError("There are no dice in that — try something like /r 1d20+5");
  const only = parts.length === 1 && parts[0]!.kind === "dice" ? parts[0]! : null, against = /\s*(<=?|>=?)\s*(\d{1,5})(?=\s|$)/y;
  let goal: Goal | null = null;
  against.lastIndex = pos;
  const g = against.exec(src);
  if (g) {
    const op = g[1]!.startsWith("<") ? "<=" as const : ">=" as const, value = Number(g[2]) + (g[1]!.length > 1 ? 0 : op === "<=" ? -1 : 1);
    goal = { op, value, ...(op === ">=" && only ? { each: true as const } : {}), passed: false };
    pos = against.lastIndex;
  }
  if (parts.some(p => p.kind === "dice" && p.fails !== undefined) && !goal?.each) throw new DiceError("Failures (f) only count in a pool — for example 6d10f1>=8");
  const written = src.slice(0, pos).replace(/\s+/g, ""), inner = inside.replace(/\s+/g, "");
  const expression = wrap ? `${fixed}(${inner})${written.slice(inner.length)}` : written;
  const label = src.slice(pos).trim().slice(0, 100);
  const sum = Math.floor(parts.reduce((s, p) => s + p.sign * (p.kind === "dice" ? p.subtotal : p.value), 0));
  const mark = fixed ? { fixed } : {};
  if (!goal) return { expression, label, parts, total: sum, ...mark };
  const { value, each, op } = goal, live = only?.rolls.filter(d => d.kept) ?? [];
  const total = each ? live.filter(d => d.value >= value).length - (only!.fails === undefined ? 0 : live.filter(d => d.value <= only!.fails!).length) : sum;
  return { expression, label, parts, total, ...mark, goal: { ...goal, passed: each ? total > 0 : op === "<=" ? total <= value : total >= value } };
}
