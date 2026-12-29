// values.ts — what a sheet says about a resource of the table: "HP", "PV", "Defense", or anything else that's called the same on the
// sheet. Plain rules: how fields are named, the words printed beside them, and the numbers printed beside words.
import { rectOf, segmentsOf, type Segment } from "./text";
import type { Rect, SheetField, SheetWord } from "./types";

/** As the table keeps it: now, and at most. */
export type Found = { v: number; m: number | null };
export type Wanted = { name: string; kind: "bar" | "value" };

// ------------------------------------------------------------------ words
/** "PVs Totais", "HPMax", "vidaAtual" → their words, plain. */
const wordsOf = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z]{2,})/g, "$1 $2").replace(/(\p{L})(\d)/gu, "$1 $2").replace(/(\d)(\p{L})/gu, "$1 $2")
  .toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Different words for the same thing. */
const SAME: readonly (readonly string[])[] = [
  ["hp", "hit points", "hit point", "health", "health points", "life", "life points", "pv", "pvs", "pontos de vida", "ponto de vida", "vida", "pg", "puntos de golpe", "puntos de vida",
    "points de vie", "tp", "lp", "trefferpunkte", "lebenspunkte", "punti ferita", "pf"],
  ["mp", "mana", "mana points", "magic points", "pm", "pms", "pontos de mana", "ponto de mana", "pontos de magia", "puntos de mana", "puntos de magia", "points de mana"],
  ["ac", "armor class", "armour class", "armor", "defense", "defence", "ca", "classe de armadura", "defesa", "def", "clase de armadura", "defensa", "classe d armure", "rk", "ruestungsklasse", "rustungsklasse"],
  ["speed", "movement", "move", "deslocamento", "desloc", "movimento", "velocidad", "vitesse", "bewegungsrate"],
  ["sanity", "sanidade", "san", "cordura"],
  ["spell slots", "magic slots", "slots", "espacos de magia", "espacos de magias", "slots de magia"],
].map(g => g.map(x => wordsOf(x).join(" ")));

const KNOWN = SAME.flat().sort((a, b) => b.length - a.length);

const MOST = new Set(["max", "maximum", "maximo", "maxima", "maximos", "total", "totais", "tot", "totales", "limit", "limite"]);
const NOW = new Set(["current", "cur", "curr", "now", "atual", "atuais", "actual", "actuales", "corrente", "remaining", "restante", "restantes", "left"]);
const LITTLE = new Set(["de", "do", "da", "dos", "das", "the", "of", "del", "d", "your", "seu", "sua", "e", "o", "a"]);

/** How a resource may be called on a sheet: each a run of words. */
export function callsFor(name: string): string[] {
  const own = wordsOf(name).join(" ");
  if (!own) return [];
  return SAME.find(g => g.includes(own))?.slice() ?? [own, ...(own.endsWith("s") ? [own.slice(0, -1)] : [`${own}s`])];
}

type Which = "max" | "now" | null;
/** If some words are only what it's called, with whether it's the most or the present: otherwise it's about something else. */
function saying(words: string[], calls: string[]): { which: Which } | null {
  const text = ` ${words.join(" ")} `, call = calls.filter(c => text.includes(` ${c} `)).sort((a, b) => b.length - a.length)[0];
  if (!call) return null;
  const rest = text.replace(` ${call} `, " ").split(" ").filter(w => w && !LITTLE.has(w));
  const most = rest.some(w => MOST.has(w)), now = rest.some(w => NOW.has(w));
  if (rest.some(w => !MOST.has(w) && !NOW.has(w)) || (most && now)) return null;
  return { which: most ? "max" : now ? "now" : null };
}

// ------------------------------------------------------------------ numbers
/** "54", "30 ft.", "7,5 m", "9m/12m": the first of them; "40/54": two. Nothing with a sign, and no dice. */
function numberIn(text: string): { n: number; of: number | null } | null {
  const m = /^\s*(\d{1,5}(?:[.,]\d{1,2}(?!\d))?)\s*(?:\/\s*(\d{1,5}))?\s*(?:(?:ft|feet|m|metros?|meters?|pes|sq|quadrados?)\.?(?:\s*\/.*)?)?[*†‡§]*\s*$/iu.exec(text);
  return m ? { n: Number(m[1]!.replace(",", ".")), of: m[2] ? Number(m[2]) : null } : null;
}

type Candidate = { n: number; of: number | null; which: Which; score: number };
const middleX = (r: Rect) => (r[0] + r[2]) / 2;

// ------------------------------------------------------------------ what's printed
/** Where a label is on the page, when a piece of text has several ("CURRENT HIT POINTS  MAX HIT POINTS"). */
function labelsIn(s: Segment, calls: string[]): { rect: Rect; which: Which; from: number; end: number; whole: boolean }[] {
  const tokens = [...s.text.matchAll(/[\p{L}\p{N}]+/gu)].map(m => ({ at: m.index, end: m.index + m[0].length, word: wordsOf(m[0]).join(" ") }));
  const out: ReturnType<typeof labelsIn> = [];
  for (let i = 0; i < tokens.length; i++) {
    const call = calls.map(c => c.split(" ")).filter(c => c.every((w, k) => tokens[i + k]?.word === w)).sort((a, b) => b.length - a.length)[0];
    if (!call) continue;
    let from = i, to = i + call.length - 1, which: Which = null;
    const before = tokens[i - 1]?.word, after = tokens[to + 1]?.word;
    if (before && (MOST.has(before) || NOW.has(before))) { from--; which = MOST.has(before) ? "max" : "now"; }
    else if (after && (MOST.has(after) || NOW.has(after)) && !tokens.slice(to + 2).some(t => t.word === call[0])) { to++; which = MOST.has(after) ? "max" : "now"; }
    out.push({ rect: rectOf(s, tokens[from]!.at, tokens[to]!.end), which, from: tokens[from]!.at, end: tokens[to]!.end, whole: from === 0 });
    i = to;
  }
  return out;
}

/** Nothing but labels we know. */
function isLabel(text: string): boolean {
  let rest = ` ${wordsOf(text).filter(w => !MOST.has(w) && !NOW.has(w)).join(" ")} `;
  for (const c of KNOWN) rest = rest.replace(` ${c} `, " ");
  return !rest.trim();
}

/** Nearest first: right of it on its line, below it, above it. */
function beside<T>(label: Rect, all: readonly T[], rect: (t: T) => Rect): T | null {
  const h = label[3] - label[1], mid = (label[1] + label[3]) / 2, x = middleX(label);
  const measured = all.flatMap(t => {
    const r = rect(t), rm = (r[1] + r[3]) / 2, right = r[0] - label[2];
    if (Math.abs(rm - mid) < Math.max(h, r[3] - r[1]) * 0.5 && right > -4 && right < 46) return [{ t, far: right }];
    const over = r[0] - 6 <= x && x <= r[2] + 6 || Math.abs(middleX(r) - x) < 14;
    if (over && r[3] <= label[1] + h * 0.6 && label[1] - r[3] < 16) return [{ t, far: 20 + label[1] - r[3] }];
    if (over && r[1] >= label[3] - h * 0.6 && r[1] - label[3] < 16) return [{ t, far: 30 + r[1] - label[3] }];
    return [];
  });
  return measured.sort((a, b) => a.far - b.far)[0]?.t ?? null;
}

// ------------------------------------------------------------------ all of it
export function valueOf(wanted: Wanted, fields: SheetField[], words: SheetWord[], segments: Segment[] = segmentsOf(words)): Found | null {
  const calls = callsFor(wanted.name), found: Candidate[] = [];
  if (!calls.length) return null;
  const add = (text: string, which: Which, score: number) => { const x = numberIn(text); if (x) found.push({ ...x, which, score }); };

  // fields, by their names
  for (const f of fields) {
    const s = saying(wordsOf(f.name), calls);
    if (s) add(f.text, s.which, 100 - f.page * 5 + (f.uses.length >= 2 ? 3 : 0));
  }
  // labels, with the field or the number beside them
  const numbers = segments.filter(s => numberIn(s.text));
  for (const s of segments) {
    if (s.text.length > 60) continue;                            // running text
    for (const l of labelsIn(s, calls)) {
      const score = 70 - s.page * 5 + Math.min(6, s.h / 2);
      // "Armor Class 19", "Hit Points 44 (Hit Dice 5d10)", "HP: 40/54"
      const inline = l.whole && /^\s*[:=]?\s*(\d{1,4}(?:[.,]\d{1,2}(?!\d))?(?:\s*\/\s*\d{1,4})?)(?:\s*(?:ft|feet|m)\b\.?)?\s*(?:$|[(;,|*†]|or\b|ou\b)/u.exec(s.text.slice(l.end));
      if (inline) { add(inline[1]!, l.which, score + 8); continue; }
      // words around it, unless they're labels too: "Hit Point Dice", "Temporary Hit Points"
      if (!isLabel(s.text.slice(l.end).replace(/^\s*[:=]/, "")) || !isLabel(s.text.slice(0, l.from))) continue;
      const here = fields.filter(f => f.page === s.page), field = beside(l.rect, here, f => f.rect);
      // a field whose name says it's something else is something else
      if (field && numberIn(field.text) && !/outr|other|bonus|temp|penal|mod/i.test(field.name)) add(field.text, l.which, score + (field.uses.length >= 2 ? 10 : 0));
      const n = beside(l.rect, numbers.filter(x => x.page === s.page && x !== s), x => rectOf(x, 0, x.text.length));
      if (n && !here.length) add(n.text, l.which, score - 5);
    }
  }
  if (!found.length) return null;

  const best = (...which: Which[]) => found.filter(c => which.includes(c.which)).sort((a, b) => b.score - a.score)[0];
  if (wanted.kind === "value") { const c = best(null, "max") ?? best("now"); return c ? { v: c.n, m: null } : null; }
  const pair = found.filter(c => c.of).sort((a, b) => b.score - a.score)[0];
  if (pair) return { v: pair.n, m: pair.of };
  const most = best("max") ?? best(null), now = best("now") ?? (best("max") ? best(null) : undefined) ?? most, m = (most ?? now)!.n;
  return m ? { v: now!.n || m, m } : null;                         // nothing filled in yet
}

/** Of several at once; those the sheet says nothing about aren't there. */
export function valuesOf<T extends Wanted>(wanted: readonly T[], fields: SheetField[], words: SheetWord[]): Map<T, Found> {
  const segments = segmentsOf(words);
  return new Map(wanted.flatMap(w => { const v = valueOf(w, fields, words, segments); return v ? [[w, v] as const] : []; }));
}

/**
 * The field that holds what a bar is at now, to write it back: one named for it as "current", or the plain one when another
 * says the most ("HP" beside "HP Max"). Only fields that hold one number or nothing; never a "40/54" one.
 */
export function fieldOf(wanted: Wanted, fields: SheetField[], words: SheetWord[]): SheetField | null {
  const calls = callsFor(wanted.name);
  if (wanted.kind !== "bar" || !calls.length) return null;
  const single = (f: SheetField) => !f.printed && !f.uses.length && (!f.text.trim() || (numberIn(f.text)?.of ?? null) === null && !!numberIn(f.text));
  const named = fields.flatMap(f => { const s = saying(wordsOf(f.name), calls); return s ? [{ f, which: s.which }] : []; });
  // labels printed beside fields count as their names
  for (const s of segmentsOf(words)) {
    if (s.text.length > 60) continue;
    for (const l of labelsIn(s, calls)) {
      if (!isLabel(s.text.slice(l.end).replace(/^\s*[:=]/, "")) || !isLabel(s.text.slice(0, l.from))) continue;
      const f = beside(l.rect, fields.filter(x => x.page === s.page), x => x.rect);
      if (f && !/outr|other|bonus|temp|penal|mod/i.test(f.name) && !named.some(n => n.f === f)) named.push({ f, which: l.which });
    }
  }
  const now = named.filter(n => n.which === "now" && single(n.f));
  if (now.length) return now.sort((a, b) => a.f.page - b.f.page)[0]!.f;
  const plain = named.filter(n => n.which === null && single(n.f)), most = named.some(n => n.which === "max");
  return most && plain.length ? plain.sort((a, b) => a.f.page - b.f.page)[0]!.f : null;
}
