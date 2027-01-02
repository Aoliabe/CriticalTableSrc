// formula.ts — a sheet's formulas: "10+floor(%Nível/2)+%Destreza+4", "1d8+%Força", "1d20+%{Ataque corpo a corpo}". A name
// after % is another entry's number (or, in the chat's roll pop-up, the roller's); %{…} or %"…" holds a name with spaces. Numbers,
// dice, + − × ÷, brackets, and floor ceil round abs min max pick. Dice may be added and multiplied by a number, nothing more: what
// comes out is dice with what's added ("2d6+7"), or a number. Nothing is run as code. Words in square brackets are a note, skipped
// ("2 + [Arma Mágica] 1" is 3, as Roll20 writes it), shown where the formula is.

/**
 * Why a formula can't be worked out: it isn't one, a name isn't there, a name leads back to itself, dice where a number goes,
 * a name whose entry holds words, not a number.
 */
export type FormulaWhy = "syntax" | "name" | "loop" | "dice" | "number";
export class FormulaError extends Error {
  constructor(readonly why: FormulaWhy, readonly ref = "") { super(ref ? `${why}: ${ref}` : why); }
}

export const FORMULA_LIMIT = { text: 300, tokens: 120, depth: 20, dice: 100, sides: 1000 } as const;
/** A number and dice: sides → how many. */
type Sum = { k: number; d: Map<number, number> };
type Token = { n?: number; dice?: [number, number]; ref?: string; word?: string; op?: string };

/** A note in a formula: "[Arma Mágica]". */
export const NOTE = /\[([^[\]\n]{0,80})\]/g;
/** Its notes, as written, once each. */
export const notesOf = (text: string) => [...new Set([...text.matchAll(NOTE)].map(m => m[1]!.trim()).filter(Boolean))];
/** Worked out, not kept as it is: starts with "=", names an entry ("%Força"), or is numbers and dice with a note ("2 + [Arma Mágica] 1";
 *  words with one, "Espada [+1]", stay words). */
export const formulaLike = (v: unknown): v is string => typeof v === "string" && (/^\s*=/.test(v) || v.includes("%")
  || (/\[[^[\]\n]{0,80}\]/.test(v) && /^[\s\d+\-*/×÷().d]*$/i.test(v.replace(NOTE, ""))));

const TOKEN = /\s*(?:(\d{0,3})d(\d{1,4})(?![\p{L}\p{N}_])|(\d+(?:\.\d+)?)|%[{"“]\s*([^{}"“”%]{1,80}?)\s*[}"”]|%([\p{L}\p{N}_]{1,80})|([a-z]+)|([-+*/×÷(),])|\[[^[\]\n]{0,80}\])\s*/iuy;
const FUNCTIONS: Record<string, (...n: number[]) => number> = {
  floor: Math.floor, ceil: Math.ceil, round: Math.round, abs: Math.abs, min: Math.min, max: Math.max,
  /** pick(n, a, b, c…): the nth of the rest, from 1 (a cost by circle: pick(%Círculo, 1, 3, 6, 10, 15)) */
  pick: (n, ...rest) => { const v = rest[Math.round(n) - 1]; if (v === undefined) throw new FormulaError("syntax"); return v; },
};

function tokens(text: string): Token[] {
  if (text.length > FORMULA_LIMIT.text) throw new FormulaError("syntax");
  const out: Token[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const at = TOKEN.lastIndex, m = TOKEN.exec(text);
    if (!m || TOKEN.lastIndex === at || out.length >= FORMULA_LIMIT.tokens) throw new FormulaError("syntax");
    if (m[2]) {
      const n = m[1] === "" ? 1 : Number(m[1]), s = Number(m[2]);
      if (n < 1 || s < 1 || n > FORMULA_LIMIT.dice || s > FORMULA_LIMIT.sides) throw new FormulaError("syntax");
      out.push({ dice: [n, s] });
    } else if (m[3]) out.push({ n: Number(m[3]) });
    else if (m[4] || m[5]) out.push({ ref: (m[4] ?? m[5])!.replace(/\s+/g, " ") });
    else if (m[6]) out.push({ word: m[6].toLowerCase() });
    else if (m[7]) out.push({ op: m[7] === "×" ? "*" : m[7] === "÷" ? "/" : m[7] });
    else if (!/^\s*(\[|$)/.test(m[0])) throw new FormulaError("syntax");     // a note is skipped
  }
  return out;
}

const plain = (k: number): Sum => ({ k, d: new Map() });
const hasDice = (s: Sum) => [...s.d.values()].some(c => c !== 0);
const numberOf = (s: Sum) => { if (hasDice(s)) throw new FormulaError("dice"); return s.k; };
function plus(a: Sum, b: Sum, sign: 1 | -1): Sum {
  const d = new Map(a.d);
  for (const [s, c] of b.d) d.set(s, (d.get(s) ?? 0) + sign * c);
  return { k: a.k + sign * b.k, d };
}
const scaled = (a: Sum, by: number): Sum => ({ k: a.k * by, d: new Map([...a.d].map(([s, c]) => [s, c * by])) });

/** Works a formula out; `lookup` gives a name's number (or throws FormulaError "name"/"loop"). A leading "=" is fine. */
export function calc(text: string, lookup: (ref: string) => number): Sum {
  const list = tokens(text.replace(/^\s*=/, ""));
  let i = 0, depth = 0;
  const peek = () => list[i], isOp = (op: string) => list[i]?.op === op;
  const expect = (op: string) => { if (!isOp(op)) throw new FormulaError("syntax"); i++; };
  const sum = (): Sum => {
    if (++depth > FORMULA_LIMIT.depth) throw new FormulaError("syntax");
    let out = product();
    while (isOp("+") || isOp("-")) { const sign = list[i++]!.op === "+" ? 1 : -1; out = plus(out, product(), sign); }
    depth--;
    return out;
  };
  const product = (): Sum => {
    let out = unary();
    while (isOp("*") || isOp("/")) {
      const op = list[i++]!.op, next = unary();
      if (op === "*") out = hasDice(out) ? scaled(out, numberOf(next)) : scaled(next, out.k);
      else {
        const by = numberOf(next);
        if (by === 0) throw new FormulaError("syntax");
        out = plain(numberOf(out) / by);
      }
    }
    return out;
  };
  const unary = (): Sum => {
    if (isOp("-")) { i++; return scaled(unary(), -1); }
    if (isOp("+")) { i++; return unary(); }
    return atom();
  };
  const atom = (): Sum => {
    const t = peek();
    if (!t) throw new FormulaError("syntax");
    i++;
    if (t.n !== undefined) return plain(t.n);
    if (t.dice) return { k: 0, d: new Map([[t.dice[1], t.dice[0]]]) };
    if (t.ref !== undefined) return plain(lookup(t.ref));
    if (t.op === "(") { const out = sum(); expect(")"); return out; }
    const f = t.word !== undefined ? FUNCTIONS[t.word] : undefined;
    if (!f) throw new FormulaError("syntax");
    expect("(");
    const args = [numberOf(sum())];
    while (isOp(",")) { i++; args.push(numberOf(sum())); }
    expect(")");
    if (t.word === "pick" ? args.length < 2 : (t.word === "min" || t.word === "max") ? args.length < 1 : args.length !== 1) throw new FormulaError("syntax");
    return plain(f(...args));
  };
  const out = sum();
  if (i < list.length) throw new FormulaError("syntax");
  if (!Number.isFinite(out.k)) throw new FormulaError("syntax");
  return out;
}

/** "2d6+7", "1d20-1", "+5" with `signedAlone` (a roll's modifier), or "5". Dice counts must come out whole. */
export function sumText(s: Sum, signedAlone = false): string {
  const parts: string[] = [];
  for (const [sides, c] of s.d) {
    if (c === 0) continue;
    if (!Number.isInteger(c)) throw new FormulaError("dice");
    parts.push(`${c < 0 ? "-" : parts.length ? "+" : ""}${Math.abs(c)}d${sides}`);
  }
  const k = Math.round(s.k);
  if (!parts.length) return signedAlone && k >= 0 ? `+${k}` : String(k);
  return k ? `${parts.join("")}${k > 0 ? "+" : ""}${k}` : parts.join("");
}
export const sumHasDice = hasDice;
/** How many dice a roll has: "2d10+1d6+4" → 3. Those taken away don't count. */
export const diceIn = (roll: string) => [...roll.replace(/\s/g, "").matchAll(/(-?)(\d*)d\d+/gi)].reduce((n, [, minus, c]) => (minus ? n : n + Number(c || 1)), 0);
/** A plain number, written as one or as text ("+3", "7,5"); undefined for anything else. */
export const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && /^[+-]?\d+(\.\d+|,\d{1,2})?$/.test(v.trim()) ? Number(v.replace(",", ".")) : undefined);
/** The number a roll has besides its dice: "1d20+7" is 7. */
export const fixedOf = (roll: string) => (roll.replace(/\s/g, "").replace(/[+-]?\d*d\d+/gi, "").match(/[+-]?\d+/g) ?? []).reduce((n, x) => n + Number(x), 0);

/** A name as it's matched: any case, spaces tidied; `bare` also without accents ("Nivel" finds "Nível"). */
export const nameKey = (name: string, bare = false) => {
  const k = name.trim().replace(/\s+/g, " ").normalize("NFC").toLowerCase();
  return bare ? k.normalize("NFD").replace(/[̀-ͯ]/g, "") : k;
};
