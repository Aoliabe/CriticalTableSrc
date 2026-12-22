// dice.ts — dice expressions, rolled on the server with a cryptographic RNG. The whole notation is in docs/dice.md.
//   1d20+5   2d6+1d4+3   d%   4dF (Fate)   4d6kh3 (keep highest 3)   2d20kl1 (keep lowest)   5d6dl1 (drop lowest)
//   3d6! (a 6 rolls one more)   5d10!9 (9 or more does)   2d6r1 (a 1 is rolled again, once)   1d20r<3
//   6d10>=8 (dice alone: how many show 8 or more)   6d10f1>=8 (each 1 takes one away)   1d20+5>=15   1d100<=45 (the total)
//   max(2d8+2) = 18   min(2d8+2) = 4   avg(2d8+2) = 11 (each die at its highest, lowest or middle; the average rounds down)
//   4*(1500-(2500/50))+(50)^2 = 8300   (2d6+3)*2   (math: + - * / ^ and brackets; the total rounds down)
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

/** Where dice come from: the `k`-th value of a group's `die` (the first; then what it's rolled again as, or explodes into). */
export type DiceSource = (group: number, die: number, k: number, low: number, high: number) => number;
const chance: DiceSource = (_g, _d, _k, low, high) => randomInt(low, high + 1);
/** The same dice each time they're asked for: an attack rolled better for one target and plain for another shares them. `seen`: a
 *  roll's own dice, to go on from. */
export function replay(seen: RollPart[] = []): DiceSource {
  const kept = new Map<string, number>();
  seen.filter((p): p is Dice => p.kind === "dice").forEach((p, g) => {
    let die = -1, k = 0, again = false;
    for (const r of p.rolls) {
      if (r.extra || again) k++; else { die++; k = 0; }
      kept.set(`${g}|${die}|${k}`, r.value);
      again = !!r.rerolled;
    }
  });
  return (g, d, k, low, high) => { const key = `${g}|${d}|${k}`, v = kept.get(key) ?? randomInt(low, high + 1); kept.set(key, v); return v; };
}

/** One group of dice, with what was written after it done in this order: rolled again, exploded, kept or dropped. */
function rollDice(sign: 1 | -1, count: number, sides: number, fate: boolean, mods: Mods, written: string, fixed?: Fixed, from: DiceSource = chance, group = 0): Dice {
  const low = fate ? -1 : 1, high = fate ? 1 : sides;
  const one = (die: number, k: number) => (fixed === "max" ? high : fixed === "min" ? low : fixed === "avg" ? (low + high) / 2 : from(group, die, k, low, high));
  // a fixed die is never rolled again, and doesn't explode (at its highest, it would forever)
  if (fixed) mods = { ...mods, reroll: undefined, explode: undefined };
  const rolls: Die[] = [];
  const add = (die: Die) => { if (rolls.length >= MAX_ROLLED) throw new DiceError(`That would roll more than ${MAX_ROLLED} dice.`); rolls.push(die); };
  for (let i = 0; i < count; i++) {
    let k = 0, value = one(i, k);
    if (mods.reroll !== undefined && value <= mods.reroll) { add({ value, kept: false, rerolled: true }); value = one(i, ++k); }
    add({ value, kept: true });
    // each die that explodes rolls one more, which may explode too
    while (mods.explode !== undefined && value >= mods.explode) { value = one(i, ++k); add({ value, kept: true, extra: true }); }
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
function readMods(text: string, at: number, sides: number, fate: boolean, follow = /^(?:[\s+<>-]|$)/): { mods: Mods; written: string; end: number } | null {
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
  return follow.test(text.slice(pos)) ? { mods, written: text.slice(at, pos), end: pos } : null;
}

/** Rolls `input` (without the "/r "). Throws DiceError with a friendly message on bad input. `flat`: plain numbers will do (a heal of 8). `from`: where its dice come from. */
export function roll(input: string, flat = false, from: DiceSource = chance): Roll {
  // max(…), min(…) or avg(…) around the dice: what's inside is read as it is, then what comes after the ")"
  const whole = input.trim(), wrap = /^(max|min|avg)\s*\(([^()]*)\)/i.exec(whole);
  const fixed = wrap ? (wrap[1]!.toLowerCase() as Fixed) : undefined, inside = wrap ? wrap[2]!.trim() : "";
  const src = wrap ? `${inside} ${whole.slice(wrap[0].length).trim()}`.trim() : whole;
  const lower = src.toLowerCase();
  if (!wrap) { const m = mathRoll(src, lower, from); if (m) return m; }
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
      parts.push(rollDice(sign, count, sides, fate, read.mods, read.written, fixed, from, parts.filter(p => p.kind === "dice").length));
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

const MATH_FOLLOW = /^(?:[\s+*/^()<>-]|$)/, MATH_MAX = 1e15;
class NotMath extends Error {}
/** Math around numbers and dice: + - * / ^ and brackets. Null when there's none of * / ^ ( ) — the plain reader does that. */
function mathRoll(src: string, lower: string, from: DiceSource): Roll | null {
  let pos = 0, ops = 0, numbers = 0, wrong: DiceError | null = null;   // a die's error counts only once it's math
  const dice: Dice[] = [];
  const peek = () => { while (/\s/.test(lower[pos] ?? "")) pos++; return lower[pos]; };
  const sum = (): number => {
    let v = product();
    for (let c = peek(); c === "+" || c === "-"; c = peek()) { pos++; const r = product(); v = c === "+" ? v + r : v - r; }
    return v;
  };
  const product = (): number => {
    let v = unary();
    for (let c = peek(); c === "*" || c === "/"; c = peek()) {
      pos++; ops++;
      const r = unary();
      if (c === "/" && r === 0) throw new DiceError("Can't divide by zero.");
      v = c === "*" ? v * r : v / r;
    }
    return v;
  };
  const unary = (): number => { const c = peek(); if (c === "-" || c === "+") { pos++; return (c === "-" ? -1 : 1) * unary(); } return power(); };
  const power = (): number => { const b = primary(); if (peek() === "^") { pos++; ops++; return b ** unary(); } return b; };
  const primary = (): number => {
    if (peek() === "(") {
      pos++; ops++;
      const v = sum();
      if (peek() !== ")") throw new DiceError("A bracket was opened and not closed.");
      pos++;
      return v;
    }
    const d = /(\d*)d(\d+|%|f)/y; d.lastIndex = pos;
    const t = d.exec(lower);
    if (t) {
      const count = t[1] === "" ? 1 : Number(t[1]), fate = t[2] === "f", sides = fate ? 3 : t[2] === "%" ? 100 : Number(t[2]);
      const read = readMods(lower, d.lastIndex, sides, fate, MATH_FOLLOW);
      if (!read) throw new NotMath();
      pos = read.end;
      wrong ??= read.mods.fails !== undefined ? new DiceError("Failures (f) only count in a pool — for example 6d10f1>=8")
        : count < 1 || count > MAX_DICE ? new DiceError(`Roll between 1 and ${MAX_DICE} dice at a time.`)
        : sides < 2 || sides > MAX_SIDES ? new DiceError(`Dice need between 2 and ${MAX_SIDES} sides.`) : null;
      if (wrong) return 0;
      const g = rollDice(1, count, sides, fate, read.mods, read.written, undefined, from, dice.length);
      dice.push(g);
      if (dice.length + numbers > MAX_PARTS * 2) throw new DiceError(`That's a lot of parts — keep it to ${MAX_PARTS * 2}.`);
      return g.subtotal;
    }
    const n = /(\d+(?:\.\d+)?)/y; n.lastIndex = pos;
    const m = n.exec(lower);
    if (!m || !MATH_FOLLOW.test(lower.slice(n.lastIndex))) throw new NotMath();
    pos = n.lastIndex; numbers++;
    return Number(m[1]);
  };
  let v: number;
  try { v = sum(); } catch (e) { if (e instanceof NotMath) return null; throw e; }
  if (!ops) return null;
  if (wrong) throw wrong;
  if (!Number.isFinite(v) || Math.abs(v) > MATH_MAX) throw new DiceError("That number is too big.");
  const total = Math.floor(v + 1e-9);
  const against = /\s*(<=?|>=?)\s*(\d{1,5})(?=\s|$)/y;
  against.lastIndex = pos;
  const g = against.exec(src);
  let goal: Goal | undefined;
  if (g) {
    const op = g[1]!.startsWith("<") ? "<=" as const : ">=" as const, value = Number(g[2]) + (g[1]!.length > 1 ? 0 : op === "<=" ? -1 : 1);
    goal = { op, value, passed: op === "<=" ? total <= value : total >= value };
    pos = against.lastIndex;
  }
  const expression = src.slice(0, pos).replace(/\s+/g, ""), label = src.slice(pos).trim().slice(0, 100);
  return { expression, label, parts: dice, total, math: true, ...(goal ? { goal } : {}) };
}
