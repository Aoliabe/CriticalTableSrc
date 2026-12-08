// printed.ts — what can be rolled on a sheet that's only printed, with nothing to fill in. Numbers with a sign that stand by a word
// are rolled with a d20, also in a list ("Stealth +7, Insight +3"); a number to hit followed by dice is an attack; other dice are
// rolled as they're written. In running text only dice count: it's full of numbers that mean something else.
import type { Rollable, SheetField, SheetWord } from "./types";
import { paragraphsOf, placeOf, rectOf, segmentsOf, type Segment } from "./text";
import { labelOf, rowOf, rightOf, titleOf, inBrackets, entriesOf, attackName, nameBefore, nameOf, lastKind } from "./naming";
import { MINUS, ALONE, DICE, SIGNED, BRACKETS, SCORED, INLINE, number, tidy, names, TO_HIT, ATTACK, INITIATIVE } from "./patterns";
import { diceOf, d20 } from "./written";

/** A place on the page that can be clicked, like a field. */
const spot = (page: number, rect: SheetField["rect"], text: string): SheetField =>
  ({ name: `@${page}:${Math.round(rect[0])}:${Math.round(rect[1])}`, page, rect, text, uses: [], printed: true });

/** `spots`: every place that could be clicked, also those that mean nothing by themselves. */
export type Printed = { rollables: Rollable[]; spots: SheetField[] };

export function detectPrinted(words: SheetWord[]): Printed {
  const segments = apart(segmentsOf(words)), paragraphs = paragraphsOf(segments), out: Rollable[] = [], spots: SheetField[] = [];
  const unused = (label: string | null) => (out.some(r => r.label === label) ? null : label);
  /** A place means one thing: the first that's found. */
  const put = (s: SheetField, r: Omit<Rollable, "field">) => { if (!out.some(x => x.field.name === s.name)) { spots.push(s); out.push({ field: s, ...r }); } };

  // ---------------------------------------------------------------- a number with its word
  const listed: { s: Segment; at: number }[] = [], titled = new Map<number, string>();
  const paragraphOf = new Map(paragraphs.flatMap(p => p.lines.map(l => [l.segment, p] as const)));
  for (const s of segments) {
    // not within running text
    const p = paragraphOf.get(s)!, i = p.lines.findIndex(l => l.segment === s);
    if (i > 0 && p.lines.some((l, k) => k !== i && l.segment.text.length > 34)) continue;
    const m = ALONE.exec(s.text) ?? SCORED.exec(s.text), inline = m ? null : INLINE.exec(s.text), own = inline && names(tidy(inline[1]!)) && tidy(lastKind(s, inline[1]!));
    if (!m && !(own && names(own))) continue;
    const value = m ? m[1]! : inline![2]!, from = s.text.lastIndexOf(value), n = number(value), place = spot(s.page, rectOf(s, from, from + value.length), value);
    // a line of a table: what it is, to hit, damage
    const row = m && rowOf(s, segments);
    if (row) {
      const roll = diceOf(row.dice)!, at = row.damage.text.indexOf(row.dice), hurt = spot(s.page, rectOf(row.damage, at, at + row.dice.length), row.dice);
      put(place, { label: row.label, kind: "attack", roll: d20(n), damage: roll, threat: 20, times: 2 });
      put(hurt, { label: `${row.label} damage`, kind: "damage", of: row.label, roll });
      continue;
    }
    const beside = !own && rightOf(s, segments), label = own || beside || labelOf(s, segments, paragraphOf);
    if (!label) continue;
    put(place, { label, kind: INITIATIVE.test(label) ? "initiative" : "roll", roll: d20(n) });
    if (beside) listed.push({ s, at: out.length - 1 });
  }
  // the same name twice: say which list it's in
  const titles = new Map(listed.map(({ s, at }) => [at, titleOf(s, listed.map(l => l.s), segments)]));
  const unclear = new Set(listed.filter(({ s, at }) => out.some((x, i) => i !== at && x.field.page === s.page && x.label.toLowerCase() === out[at]!.label.toLowerCase())).map(l => titles.get(l.at)));
  for (const [at, title] of titles) if (title && unclear.has(title)) titled.set(at, `${title}: ${out[at]!.label}`);
  for (const [at, label] of titled) out[at] = { ...out[at]!, label };

  // ---------------------------------------------------------------- attacks, and other dice
  for (const p of paragraphs) {
    const inside = [...p.text.matchAll(BRACKETS)].map(m => [m.index, m.index + m[0].length] as const);
    const bracketed = (at: number) => inside.find(([a, b]) => at > a && at < b);
    const signed = [...p.text.matchAll(SIGNED)].filter(m => !bracketed(m.index));
    const dice = [...p.text.matchAll(DICE)], used = new Set<number>(), flat = p.text.replace(/\n/g, " ");
    const at = (from: number, to: number) => { const { rect, segment } = placeOf(p, from, to); return spot(segment.page, rect, p.text.slice(from, to)); };
    /** With what else it does: "plus 1d6 fire", "plus 3 (1d6) fire". */
    const withMore = (d: { 0: string; index: number }) => {
      let damage = diceOf(d[0])!, last = d.index + d[0].length;
      used.add(d.index);
      for (const more of dice.filter(x => x.index > d.index)) {
        const join = flat.slice(last, more.index).replace(/^\s*\)/, "").replace(/\d+\s*\($/, "");
        if (!/^[^.;()\d]{0,24}(?:^|[^\p{L}])(plus|and|mais|e|\+)\s*$/iu.test(join) || (bracketed(more.index) && !bracketed(d.index))) break;
        damage += `+${diceOf(more[0])}`;
        last = more.index + more[0].length;
        used.add(more.index);
      }
      return { damage, last };
    };

    // "Dagger. Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 1d4 + 3 piercing damage."
    const said = signed.filter(m => TO_HIT.test(flat.slice(m.index + m[0].length)) || (ATTACK.exec(flat.slice(0, m.index))?.[1] && dice.some(d => d.index > m.index)));
    const told: [number, number][] = [];
    for (const [i, m] of said.entries()) {
      const next = said[i + 1]?.index ?? p.text.length, after = m.index + m[0].length;
      const d = dice.find(x => x.index > m.index && x.index < next && x.index - after <= 180 && !used.has(x.index));
      const label = attackName(flat.slice(told.at(-1)?.[1] ?? 0, m.index)) ?? "Attack", more = d && withMore(d), last = more?.last ?? after;
      put(at(m.index, after), { label, kind: "attack", roll: d20(number(m[0])), ...(more ? { damage: more.damage } : {}), threat: 20, times: 2 });
      if (d) put(at(d.index, d.index + d[0].length), { label: `${label} damage`, kind: "damage", of: label, roll: more!.damage });
      // "or 1d10 with two hands"
      for (const x of dice) if (d && !used.has(x.index) && x.index > last && x.index < next && x.index - last < 100 && !/\.\s/.test(flat.slice(last, x.index))) {
        put(at(x.index, x.index + x[0].length), { label: `${label} damage`, kind: "damage", of: label, roll: diceOf(x[0])! });
        used.add(x.index);
      }
      told.push([m.index, last]);
    }
    const done = (i: number) => told.some(([a, b]) => i >= a && i <= b);
    let end = 0;                                                  // of the attack before
    for (const d of dice) {
      if (bracketed(d.index) || d.index < end || used.has(d.index)) continue;
      const hit = signed.filter(m => m.index >= end && m.index < d.index && !done(m.index)).pop();
      if (!hit) continue;
      const between = p.text.slice(hit.index + hit[0].length, d.index), bare = between.replace(BRACKETS, " ");
      if (between.length > 160 || bare.trim().length > 30 || /[.;!?]/.test(bare)) continue;
      const label = nameBefore(p.text.slice(end, hit.index));
      if (!label) continue;
      const { damage, last } = withMore(d);
      const attack = (n: number, l = label) => ({ label: l, kind: "attack" as const, roll: d20(n), damage, ...(l !== label ? { of: label } : {}), threat: 20, times: 2 });
      put(at(hit.index, hit.index + hit[0].length), attack(number(hit[0])));
      // the next ones of the same turn: [+7/+2]
      const turn = /^\s*[[{]([^\])}]*)[\])}]/.exec(between);
      if (turn) for (const m of turn[1]!.matchAll(/[+\-–−]\d{1,2}/g)) {
        const from = hit.index + hit[0].length + turn[0].indexOf(turn[1]!) + m.index;
        put(at(from, from + m[0].length), attack(number(m[0]), `${label} (${m[0].replace(MINUS, "-")})`));
      }
      put(at(d.index, d.index + d[0].length), { label: `${label} damage`, kind: "damage", of: label, roll: damage });
      end = last;
    }
    // with the next attacks of the turn, but no dice: what it does is written elsewhere
    for (const m of p.text.matchAll(/[+\-–−]\d{1,2}(?=\s*[[({][+\-–−]\d{1,2}\s*\/\s*[+\-–−]?\d{1,2}[\])}])/g)) {
      const { rect, segment } = placeOf(p, m.index, m.index + m[0].length), s = spot(segment.page, rect, m[0]);
      const label = nameBefore(p.text.slice(0, m.index).split(/\d+d\d+/).pop()!);
      if (label && !spots.some(x => x.name === s.name)) put(s, { label, kind: "attack", roll: d20(number(m[0])), threat: 20, times: 2 });
    }
    // a list: "Dex +5, Int +3"
    for (const e of entriesOf(p, signed.filter(m => !done(m.index)))) {
      const s = at(e.at, e.at + e.value.length), twice = (l: string) => out.some(r => r.label.toLowerCase() === l.toLowerCase() && r.field.name !== s.name);
      if (spots.some(x => x.name === s.name)) continue;
      const label = e.lead && (e.name.length <= 3 || twice(e.name)) ? `${e.lead}: ${e.name}` : e.name;
      put(s, { label, kind: INITIATIVE.test(e.name) ? "initiative" : "roll", roll: d20(number(e.value)) });
    }
    for (const d of dice) {
      const { rect, segment } = placeOf(p, d.index, d.index + d[0].length);
      if (used.has(d.index) || spots.some(x => x.name === spot(segment.page, rect, d[0]).name)) continue;
      put(spot(segment.page, rect, d[0]), { label: inBrackets(flat, bracketed(d.index), d) ?? ((p.text.trim() === d[0] && unused(labelOf(p.lines[0]!.segment, segments, paragraphOf))) || nameOf(p, d.index, d.index + d[0].length, segments)), kind: "roll", roll: diceOf(d[0])! });
    }
  }
  // other numbers that stand alone
  for (const s of segments) {
    const m = /^\s*([+\-–−]?\d{1,3})\s*$/.exec(s.text);
    if (!m) continue;
    const from = s.text.indexOf(m[1]!), other = spot(s.page, rectOf(s, from, from + m[1]!.length), m[1]!);
    if (!spots.some(x => x.name === other.name)) spots.push(other);
  }
  return { rollables: out, spots };
}

/** What was taken for one, and isn't: numbers in a column, close to what's right of them ("+5 Stealth"), and numbers side by side. */
function apart(segments: Segment[]): Segment[] {
  const first = (s: Segment) => s.parts.length > 1 && /^\s*[+\-–−]\d{1,2}\s*$/.test(s.parts[0]!.word.text) && s.parts[1]!.word.font !== s.parts[0]!.word.font && /^\s*\p{Lu}\p{L}/u.test(s.parts[1]!.word.text);
  return segments.flatMap(s => {
    const [n, m] = s.parts;
    if (s.parts.length === 2 && [n!, m!].every(p => /^\s*[+\-–−]?\d{1,3}\s*$/.test(p.word.text)) && m!.word.x - n!.word.x - n!.word.w > s.h)
      return [n!, m!].map(p => ({ ...s, text: p.word.text, x: p.word.x, y: p.word.y, w: p.word.w, h: p.word.h, parts: [{ ...p, at: 0 }] }));
    if (!first(s) || segments.filter(x => x !== s && x.page === s.page && Math.abs(x.x - s.x) < 6 && (first(x) || ALONE.test(x.text))).length < 2) return [s];
    const [a, b] = [s.parts[0]!, s.parts[1]!];
    return [{ ...s, text: s.text.slice(0, b.at).trimEnd(), w: a.word.w, h: a.word.h, parts: [a] },
      { ...s, text: s.text.slice(b.at), x: b.word.x, y: b.word.y, w: s.x + s.w - b.word.x, h: b.word.h, parts: s.parts.slice(1).map(p => ({ ...p, at: p.at - b.at })) }];
  });
}
