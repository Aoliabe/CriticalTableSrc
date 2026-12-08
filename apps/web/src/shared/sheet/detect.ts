// detect.ts — what can be rolled on a fillable sheet. Plain rules: what's written in the fields, how their formulas add up, the words
// printed beside them, their names, and the lines they stand on. Corrections (marks) come before all of it.
import type { Mark, Marks } from "@criticaltable/shared";
import type { GameSystem, Rollable, SheetField, SheetWord } from "./types";
import { INITIATIVE } from "./patterns";
import { detectPrinted, type Printed } from "./printed";
import { criticalOf, d20, damageOf, diceOf, numberOf } from "./written";

export { criticalOf, d20, diceOf, numberOf };

// ------------------------------------------------------------------ words
const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const letters = (s: string) => plain(s).replace(/[^a-z]/g, "");
/** "PerAcroTot2" → per, acro, tot */
const pieces = (name: string) => plain(name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Za-z])(\d)/g, "$1 $2")).split(/[^a-z]+/).filter(Boolean);

// ------------------------------------------------------------------ where
const middle = (f: SheetField) => (f.rect[1] + f.rect[3]) / 2;
const height = (f: SheetField) => f.rect[3] - f.rect[1];
const sameLine = (a: SheetField, b: SheetField) => a.page === b.page && Math.abs(middle(a) - middle(b)) < Math.max(4, Math.min(height(a), height(b)) * 0.5);
const FAR = 200;                   // points: a word further away belongs to something else

/** `system`: a game's words, if they're known; what's found hardly depends on them. */
export function detect(fields: SheetField[], words: SheetWord[], system: GameSystem | null, marks: Marks = {}, printed: Printed = detectPrinted(words)): Rollable[] {
  const out = new Map<SheetField, Rollable>();
  const marked = (f: SheetField): Mark | undefined => marks[f.name];
  const free = (f: SheetField) => !marked(f);
  const used = new Set(fields.flatMap(f => f.uses));
  /** It adds others up. */
  const sums = (f: SheetField) => f.uses.length >= 2;
  /** …and no other does that with it. */
  const result = (f: SheetField) => sums(f) && !used.has(f.name);
  const put = (f: SheetField, r: Omit<Rollable, "field">) => { if (!out.has(f)) out.set(f, { field: f, ...r }); };
  const skill = (f: SheetField, label: string) => {
    const n = numberOf(f.text);
    if (n !== null) put(f, { label, kind: INITIATIVE.test(label) ? "initiative" : "roll", roll: d20(n) });
  };

  // ---------------------------------------------------------------- what someone said
  for (const f of [...fields, ...printed.spots]) {
    const m = marked(f);
    if (!m) continue;
    const label = m.label || (f.printed ? "Roll" : beside(f) || f.name), n = numberOf(f.text), dice = diceOf(f.text);
    if ((m.kind === "d20" || m.kind === "initiative") && (n !== null || dice)) put(f, { label, kind: m.kind === "initiative" ? "initiative" : "roll", roll: dice ?? d20(n!) });
    if (m.kind === "dice" && dice) put(f, { label, kind: "roll", roll: dice });
  }
  /** The last word printed before it on its line. */
  function beside(f: SheetField) {
    return words.filter(w => w.page === f.page && /[a-z]{2}/i.test(w.text) && w.x < f.rect[0] && f.rect[0] - w.x < FAR && Math.abs(middle(f) - (w.y + w.h * 0.3)) < 6)
      .sort((a, b) => b.x - a.x)[0]?.text.trim().replace(/[^\p{L}\p{N} ()]/gu, "").trim();
  }

  // ---------------------------------------------------------------- attacks: the lines with damage
  const is = (f: SheetField, kind: Mark["kind"], word: RegExp) => marked(f)?.kind === kind || (free(f) && word.test(plain(f.name)));
  const isDamage = (f: SheetField) => is(f, "damage", /(^|[^a-z])(dano|dan|damage|dmg)/) && (marked(f)?.kind === "damage" || damageOf(f.text) !== null);
  const isHit = (f: SheetField) => is(f, "hit", /atq|atk|atak|attack|hit|(bonus|teste?s?)[^a-z]*(no |de |do )?.*ataque|^tesa/) && (numberOf(f.text) !== null || !!diceOf(f.text)?.includes("d20"));
  const hits = fields.filter(isHit);
  for (const base of [...fields.filter(isDamage), ...hits]) {
    if (out.has(base)) continue;
    const line = fields.filter(f => sameLine(f, base)).sort((a, b) => a.rect[0] - b.rect[0]);
    const damage = isDamage(base) ? base : line.find(f => f.rect[0] > base.rect[0] && isDamage(f));
    if (damage && out.has(damage)) continue;
    const left = line.filter(f => f.rect[0] < (damage ?? base).rect[0] || f === base);
    const hit = isDamage(base) ? left.filter(f => f !== base && isHit(f)).pop() : base;
    const before = line.filter(f => f.rect[0] < (hit ?? damage ?? base).rect[0]);
    const named = before.filter(f => /\p{L}{2}/u.test(f.text) && !diceOf(f.text) && letters(f.text) !== "nd");
    const name = hit ? named.pop() : named[0];                  // without a roll to hit, something else is written in its place
    const crit = line.filter(f => f.rect[0] > (damage ?? base).rect[0]).find(f => marked(f)?.kind === "critical" || (free(f) && criticalOf(f.text) && /crit|marg|ameac|mult/.test(plain(f.name))));
    const label = (marked(hit ?? base)?.label || name?.text.trim() || beside(hit ?? base) || "Attack").slice(0, 60);
    if (!name && !damage && !fields.some(sums) && !beside(base)) continue;          // …its words may be elsewhere
    const c = crit && criticalOf(crit.text), n = hit && numberOf(hit.text), roll = hit ? diceOf(hit.text) ?? d20(n!) : "", hurt = damage && damageOf(damage.text);
    if (hit) put(hit, { label, kind: "attack", roll, ...(hurt ? { damage: hurt } : {}), threat: c?.threat ?? 20, times: c?.times ?? 2 });
    if (hit && name && free(name) && !out.has(name)) put(name, { label, kind: "attack", roll, ...(hurt ? { damage: hurt } : {}), threat: c?.threat ?? 20, times: c?.times ?? 2 });
    if (damage && hurt) put(damage, hit ? { label: `${label} damage`, kind: "damage", of: label, roll: hurt } : { label, kind: "roll", roll: hurt });
  }

  // ---------------------------------------------------------------- skills: the word printed beside their total
  const found = new Set<string>();
  const skills = (system?.skills ?? []).map(([label, ...more]) => ({ label, names: [label, ...more].map(letters) }));
  for (const w of words) {
    const word = letters(w.text), s = skills.find(x => x.names.some(n => word === n || (word.startsWith(n) && word.length <= n.length + 3)));
    if (!s) continue;
    const line = fields.filter(f => f.page === w.page && f.rect[0] > w.x && f.rect[0] - w.x < FAR && Math.abs(middle(f) - (w.y + w.h * 0.3)) < 7).sort((a, b) => a.rect[0] - b.rect[0]);
    const f = line.find(result) ?? line.find(sums) ?? (line.length === 1 ? line[0] : undefined);
    if (!f) continue;
    if (free(f)) skill(f, s.label);                             // a corrected one doesn't pass it on to its parts
    found.add(s.label);
  }

  // ---------------------------------------------------------------- …or their names; only when many agree, so it's no accident
  const byName: [SheetField, string][] = [];
  for (const f of fields) {
    if (!free(f) || out.has(f) || !result(f)) continue;
    const p = pieces(f.name);
    const s = skills.filter(x => !found.has(x.label) && p.some(piece => x.names.some(n => piece === n || (piece.length >= 4 && n.startsWith(piece)))));
    if (s.length === 1) byName.push([f, s[0]!.label]);
  }
  if (new Set(byName.map(([, l]) => l)).size >= 8) for (const [f, label] of byName) skill(f, label);

  // ---------------------------------------------------------------- results in a column, whatever they're called
  const results = fields.filter(f => free(f) && result(f));
  for (const f of results) {
    if (out.has(f) || numberOf(f.text) === null) continue;
    const column = results.filter(g => g.page === f.page && Math.abs(g.rect[0] - f.rect[0]) < 4);
    if (column.length < 5) continue;
    // the words beside them, when all of them have their own; otherwise how they're called
    const named = new Set(column.map(beside).filter(Boolean)).size >= column.length * 0.5;
    skill(f, (named && beside(f)) || pretty(f.name));
  }

  // ---------------------------------------------------------------- attributes
  const attributes = (system?.attributes ?? []).flatMap(([label, name]) => {
    const c = fields.filter(f => free(f) && name.test(f.name.trim()) && numberOf(f.text) !== null);
    const f = c.find(x => /^mod/i.test(x.name)) ?? c[0];
    return f ? [[f, label] as const] : [];
  });
  if (attributes.length >= 4) for (const [f, label] of attributes) skill(f, label);

  // ---------------------------------------------------------------- a sheet that adds up nothing: as if it were printed
  if (!fields.some(sums)) {
    const short = fields.filter(f => f.text && f.text.length <= 40 && height(f) < 40), listed = short.filter(f => /^\d{1,2}$/.test(f.text.trim()) && numbered(f));
    const read: SheetWord[] = short.map(f => {
      const h = Math.min(10, 0.7 * height(f));
      return { page: f.page, text: listed.includes(f) ? `+${f.text.trim()}` : f.text, x: f.rect[0], y: middle(f) - 0.3 * h, w: Math.min(6, f.rect[2] - f.rect[0]), h, font: "field" };
    });
    for (const r of detectPrinted([...words, ...read]).rollables) {
      const at = (r.field.rect[1] + r.field.rect[3]) / 2, f = short.find(f => f.page === r.field.page && Math.abs(f.rect[0] - 2 - r.field.rect[0]) < 3 && f.rect[1] <= at && f.rect[3] >= at);
      if (f && free(f) && r.label !== "Roll") put(f, { label: r.label, kind: r.kind, roll: r.roll, ...(r.damage ? { damage: r.damage } : {}), ...(r.of ? { of: r.of } : {}), ...(r.threat ? { threat: r.threat, times: r.times } : {}) });
    }
    // it says what it adds, if not to what
    for (const f of short) if (free(f) && (/^[+\-–−]\s?\d{1,2}$/.test(f.text.trim()) || (/mod/i.test(f.name) && /^\d{1,2}$/.test(f.text.trim())))) skill(f, pretty(f.name));
  }
  /** One of many in a column, each with a word beside it: without a sign it's a bonus all the same. */
  function numbered(f: SheetField) {
    const width = (g: SheetField) => g.rect[2] - g.rect[0];
    const named = (g: SheetField) => words.some(w => w.page === g.page && /\p{L}{2}/u.test(w.text) && Math.abs(middle(g) - (w.y + w.h * 0.3)) < 5 && ((w.x >= g.rect[2] - 2 && w.x - g.rect[2] < 20) || (w.x + w.w <= g.rect[0] + 2 && g.rect[0] - w.x - w.w < 20)));
    const column = fields.filter(g => g.page === f.page && Math.abs(g.rect[0] - f.rect[0]) < 3 && Math.abs(width(g) - width(f)) < 3 && named(g));
    return named(f) && column.length >= 6;
  }

  // ---------------------------------------------------------------- whatever else holds dice
  for (const f of fields) {
    const dice = free(f) && diceOf(f.text);
    if (!dice) continue;
    const word = beside(f), other = word && [...out.values()].some(r => r.label.includes(word));
    put(f, { label: (!other && word) || f.name.replace(/[_.]+/g, " ").slice(0, 40), kind: "roll", roll: dice });
  }

  // ---------------------------------------------------------------- what's only printed, where there's no field
  const inField = (s: SheetField) => fields.some(f => f.page === s.page && f.rect[0] < s.rect[2] && f.rect[2] > s.rect[0] && f.rect[1] < s.rect[3] && f.rect[3] > s.rect[1]);
  for (const r of printed.rollables) if (free(r.field) && !inField(r.field)) put(r.field, { ...r });
  return [...out.values()];
}

const NOISE = /^(per|pericia|skill|tot|total|mod|txt|text|campo|field|val|value|num|box|check|bonus)$/;
/** "PerLutaTot" → "Luta" */
const pretty = (name: string) => {
  const p = name.replace(/([a-zà-ÿ])([A-Z])/g, "$1 $2").replace(/[_.]+/g, " ").split(" ").filter(x => x && !NOISE.test(plain(x)));
  return (p.join(" ").replace(/\s*mod$/i, "") || name).slice(0, 44);
};

/** Sheets of the same model have the same fields, whoever filled them in. */
export async function modelOf(names: readonly string[]): Promise<string | null> {
  if (!names.length) return null;
  const bytes = new TextEncoder().encode([...new Set(names)].sort().join("\n"));
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(b => b.toString(16).padStart(2, "0")).join("");
}
