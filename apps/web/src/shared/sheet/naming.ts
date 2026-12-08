// naming.ts — what something printed is called: by the words around it on the page.
import type { Paragraph, Segment } from "./text";
import { ALONE, DICE, SCORED, INLINE, KIND, number, tidy, isWords, names, ATTACK, ENTRY_END } from "./patterns";

/** Left of it on its line, or above it. */
export function labelOf(s: Segment, all: Segment[], paragraphOf: Map<Segment, Paragraph>): string | null {
  const here = all.filter(x => x.page === s.page && x !== s), center = s.x + s.w / 2;
  const nice = (x: Segment) => { const t = tidy(x.text); return names(t) && !/[+\-–−]\d{1,2}[^,;]{0,3}[,;]/.test(t) && !ALONE.test(x.text) && !SCORED.test(x.text) ? t : null; };
  const left = here.filter(x => Math.abs(x.y - s.y) <= 0.6 * Math.max(x.h, s.h) && x.x + x.w <= s.x + 2 && !(x.h < 0.75 * s.h && /^\s*\d\s*$/.test(x.text))).sort((a, b) => b.x - a.x)[0];
  const right = here.filter(x => onLine(s, x) && x.x >= s.x + s.w).sort((a, b) => a.x - b.x)[0];
  // the one on the left has its own number below it
  const taken = left && here.some(x => left.y - x.y > 0 && left.y - x.y < 3 * x.h && Math.abs(x.x + x.w / 2 - left.x - left.w / 2) < 14 && (ALONE.test(x.text) || SCORED.test(x.text)));
  if (left && right && taken && right.x - s.x - s.w < 26 && s.x - left.x - left.w > 1.3 * (right.x - s.x - s.w) && nice(right) && !INLINE.test(right.text)) return nice(right);
  if (left && s.x - (left.x + left.w) < 60 && nice(left) && !isRunning(left, paragraphOf)) {
    // on two lines, its number in the middle
    const more = here.find(x => x !== left && Math.abs(x.y - left.y) < 1.4 * left.h && Math.abs(x.y - left.y) > 0.6 * left.h && Math.abs(x.x - left.x) < 6
      && x.parts[0]!.word.font === left.parts[0]!.word.font && Math.abs(s.y - (x.y + left.y) / 2) < 0.4 * left.h && nice(x));
    return more ? tidy(more.y > left.y ? `${more.text} ${left.text}` : `${left.text} ${more.text}`) : nice(left);
  }
  const near = here.filter(x => x.y - s.y > 0.4 * s.h && x.y - s.y < Math.max(26, 2.6 * s.h) && x.x <= center && x.x + x.w > s.x - 60 && isWords(x.text) && !KIND.test(tidy(x.text)));
  // a text beside it isn't above it
  const above = near.some(x => x.x + x.w > s.x) ? near.filter(x => x.x + x.w > s.x || !isRunning(x, paragraphOf)) : near;
  // a score in between: "STR", 16, +3
  const score = here.find(x => /^\s*\d{1,2}\s*$/.test(x.text) && x.y - s.y > 0.4 * s.h && x.y - s.y < 3 * s.h && Math.abs(x.x + x.w / 2 - center) < 14);
  if (score && !above.some(x => x.y < score.y)) { const l = labelOf(score, all, paragraphOf); if (l) return l; }
  const row = Math.min(...above.map(x => x.y - s.y));
  const a = above.filter(x => x.y - s.y < row + 3).sort((x, y) => y.x - x.x)[0];
  if (!a || !nice(a)) {
    // below it, when there's nothing else
    const b = a ? undefined : here.filter(x => s.y - x.y > 0.4 * Math.min(s.h, x.h) && s.y - x.y < Math.max(14, 1.2 * s.h) && Math.abs(x.x + x.w / 2 - center) < 16 && nice(x)).sort((x, y) => y.y - x.y)[0];
    const lines = b ? paragraphOf.get(b)!.lines : [];
    return !b ? null : lines.length === 2 && lines[0]!.segment === b && nice(lines[1]!.segment) ? tidy(`${b.text} ${lines[1]!.segment.text}`) : nice(b);
  }
  // a label on two lines
  const p = paragraphOf.get(a)!, at = p.lines.findIndex(l => l.segment === a), before = p.lines[at - 1]?.segment;
  const whole = before && at === 1 && before.parts[0]!.word.font === a.parts[0]!.word.font && !/\d/.test(before.text) && Math.abs(before.x + before.w / 2 - a.x - a.w / 2) < 12 ? tidy(`${before.text} ${a.text}`) : "";
  return whole && names(whole) ? whole : nice(a);
}

const onLine = (a: Segment, b: Segment) => a !== b && a.page === b.page && Math.abs(a.y - b.y) <= 0.5 * Math.min(a.h, b.h);

/** "**Skills** Stealth": what's named, not what it's one of. */
export function lastKind(s: Segment, text: string): string {
  const to = s.text.indexOf(text) + text.length;
  const i = s.parts.findLastIndex((p, k) => k > 0 && p.word.font !== s.parts[k - 1]!.word.font && isWords(s.text.slice(p.at, to)));
  return i > 0 && isWords(s.text.slice(0, s.parts[i]!.at)) ? s.text.slice(s.parts[i]!.at, to) : text;
}

/** Of a number to hit: what's left of it, and the dice right of it. */
export function rowOf(s: Segment, all: Segment[]) {
  const line = all.filter(x => onLine(s, x)), right = line.filter(x => x.x >= s.x + s.w).sort((a, b) => a.x - b.x)[0];
  const dice = right && right.x - s.x - s.w < 70 && new RegExp(`^\\s*(${DICE.source})`, "iu").exec(right.text)?.[1];
  const left = line.filter(x => x.x + x.w <= s.x + 2 && isWords(x.text)).sort((a, b) => b.x - a.x)[0], label = left && s.x - left.x < 160 ? tidy(left.text) : "";
  return dice && label && names(label) && !KIND.test(label) ? { label, damage: right, dice } : null;
}

/** The words right of it, when others stand in the same way above or below: "+5 Stealth". */
export function rightOf(s: Segment, all: Segment[]): string | null {
  const word = (n: Segment) => {
    const line = all.filter(x => onLine(n, x)), w = line.filter(x => x.x >= n.x + n.w).sort((a, b) => a.x - b.x)[0];
    const l = line.filter(x => x.x + x.w <= n.x + 2 && isWords(x.text)).sort((a, b) => b.x - a.x)[0];
    const gap = w ? w.x - n.x - n.w : 0;
    return w && gap < 26 && names(tidy(w.text)) && !SCORED.test(w.text) && !INLINE.test(w.text) && !(l && n.x - l.x - l.w < gap + 8) ? w : null;
  };
  const w = word(s);
  if (!w) return null;
  const same = all.filter(x => x !== s && x.page === s.page && Math.abs(x.x - s.x) < 6 && Math.abs(x.h - s.h) < 1 && ALONE.test(x.text) && Math.abs((word(x)?.x ?? -99) - w.x) < 3);
  return same.length >= 2 ? tidy(w.text) : null;
}

/** What stands over or under a list. */
export function titleOf(s: Segment, list: Segment[], all: Segment[]): string | null {
  const words = all.filter(x => x.page === s.page && isWords(x.text)), right = words.filter(x => onLine(s, x) && x.x > s.x).sort((a, b) => a.x - b.x)[0];
  if (!right) return null;
  // its lines: the words below each other
  const lines = [right];
  for (const d of [1, -1]) for (let x: Segment | undefined = right; x; ) {
    const from: Segment = x;
    x = words.find(y => Math.abs(y.x - from.x) < 3 && Math.abs(y.h - from.h) < 1 && (y.y - from.y) * d > 0.5 * from.h && (y.y - from.y) * d < 2.6 * from.h);
    if (x) lines.push(x);
  }
  const top = Math.max(...lines.map(x => x.y)), bottom = Math.min(...lines.map(x => x.y)), x1 = s.x, x2 = Math.max(...lines.map(x => x.x + x.w));
  const far = (x: Segment) => (x.y > top ? x.y - top : bottom - x.y);
  const title = words.filter(x => !lines.includes(x) && (x.y > top + 2 || x.y < bottom - 2) && far(x) < 45 && x.x + x.w / 2 > x1 && x.x + x.w / 2 < x2 + 10 && names(tidy(x.text)) && !list.includes(x)).sort((a, b) => far(a) - far(b))[0];
  return title ? tidy(title.text) : null;
}

/** A line of a text. */
function isRunning(s: Segment, paragraphOf: Map<Segment, Paragraph>) {
  const lines = paragraphOf.get(s)!.lines.map(l => l.segment.text.length);
  return lines.length >= 3 && lines.reduce((a, b) => a + b, 0) / lines.length > 24;
}

/** "(Hit Dice 2d8)" */
export function inBrackets(text: string, inside: readonly [number, number] | undefined, d: { 0: string; index: number }) {
  const t = inside && d.index + d[0].length === inside[1] - 1 ? tidy(text.slice(inside[0] + 1, d.index).split(/[,;]/).pop()!) : "";
  return isWords(t) && !/\d/.test(t) && t.length <= 30 && t.split(" ").length <= 3 ? t : null;
}

/** Names with their numbers, one after the other, or behind what they are ("Skills Stealth +7"). */
export function entriesOf(p: Paragraph, signed: { 0: string; index: number }[]) {
  const parts = p.lines.flatMap(l => l.segment.parts.map(x => ({ at: l.at + x.at, font: x.word.font })));
  const found: { name: string; value: string; at: number; end: number; lead: string; first: boolean; alone: boolean }[] = [];
  let before = 0;                                                 // where the one before ended
  for (const m of signed) {
    const from = m.index, tail = ENTRY_END.exec(p.text.slice(from + m[0].length));
    if (!tail) continue;
    // a line of its own: "Spell Attack Modifier: +5"
    const top = p.text.lastIndexOf("\n", from - 1) + 1, own = /^\p{Lu}[^,;.:]*:\s*$/u.test(p.text.slice(top, from)) ? top : 0;
    const stop = Math.max(before, own, 1 + [...p.text.slice(0, from).matchAll(/[,;.•|]|:(?!\s*$)/g)].reduce((_, x) => x.index, -1));
    // a change of type, with words behind it
    let turn = parts.length - 1;
    while (turn > 0 && !(parts[turn]!.at < from && parts[turn]!.font !== parts[turn - 1]!.font && /\p{L}/u.test(p.text.slice(parts[turn]!.at, from)))) turn--;
    const behind = turn > 0 && parts[turn]!.at > stop, start = behind ? parts[turn]!.at : stop, name = tidy(p.text.slice(start, from));
    if (!/^\p{Lu}[\p{L}'’\-/ ]{1,30}(?:\([^()]{1,20}\))?$/u.test(name) || name.split(" ").length > 4) continue;
    before = from + m[0].length + tail[0].length;
    let first = turn - 1;
    while (behind && first > 0 && parts[first - 1]!.font === parts[first]!.font && !p.text.slice(parts[first - 1]!.at, parts[first]!.at).includes("\n")) first--;
    const lead = behind ? tidy(p.text.slice(parts[first]!.at, start)) : "", line = p.text.slice(p.text.lastIndexOf("\n", start) + 1, before).trim();
    found.push({ name, value: m[0], at: from, end: before, lead: names(lead) ? lead : "", first: names(lead), alone: line.startsWith(name) && /:\s*$/.test(p.text.slice(start, from)) });
  }
  const near = (a?: { end: number; at: number }, b?: { end: number; at: number }) => !!a && !!b && b.at - a.end < 40;
  return found.filter((e, i) => {
    if (!e.lead && near(found[i - 1], e)) e.lead = found[i - 1]!.lead;
    return e.first || e.alone || near(found[i - 1], e) || near(e, found[i + 1]);
  });
}

/** Whose attack it is: before its kind, when that's there. */
export function attackName(text: string): string | null {
  const pieces = text.split(/[.:;•|]|\s{3,}/).map(tidy).filter(isWords);
  if (pieces.length > 1 && ATTACK.test(pieces.at(-1)!)) pieces.pop();
  const last = pieces.pop();
  return last && last.length <= 40 && last.split(" ").length <= 6 ? last : null;
}

/** The last words before a number to hit. */
export function nameBefore(text: string): string | null {
  const pieces = text.replace(/\[[^\]]*\]/g, "|").replace(/^\s*\p{L}+(?=\s*\|)/u, "").split(/[|,;:•\n.]|\s{3,}/).map(tidy).filter(isWords);
  const last = pieces.pop();
  return last && last.length <= 40 && last.split(" ").length <= 6 ? last : null;
}

/** Dice in running text: how their entry begins (in bold, or so), and the words right after them. */
export function nameOf(p: Paragraph, from: number, to: number, segments: Segment[]): string {
  const own = leadOf(p, from), lead = (!own || own.property ? headingOf(p, segments) : null) ?? own?.text ?? "", after = /^\s*((?:\p{L}[\p{L}’'-]*\s*){1,3})/u.exec(p.text.slice(to).replace(/\n/g, " "))?.[1] ?? "";
  const words: string[] = [];
  for (const w of after.trim().split(/\s+/)) { if (!w || LITTLE.test(w)) break; words.push(w); }
  const what = words.join(" ");
  return (lead && what && !lead.toLowerCase().includes(what.toLowerCase()) ? `${lead}: ${what}` : lead || what || "Roll").slice(0, 56);
}
const LITTLE = /^(to|of|for|from|in|on|and|or|plus|at|with|that|when|if|you|your|the|a|an|is|are|per|instead|each|until|de|do|da|e|ou|em|para|com|por|se|o|os|as)$/i;

/** The title over it: bigger, where its lines begin. */
function headingOf(p: Paragraph, all: Segment[]): string | null {
  const here = all.filter(x => x.page === p.page);
  for (let s = p.lines[0]!.segment, n = 0; n < 40; n++) {
    const up = here.filter(x => x.y - s.y > 0.5 * s.h && x.y - s.y < 2.5 * s.h && Math.abs(x.x - s.x) < 12).sort((a, b) => a.y - b.y)[0];
    if (!up) return null;
    if (up.h > 1.15 * s.h) return names(tidy(up.text)) && /^\p{Lu}/u.test(tidy(up.text)) ? tidy(up.text) : null;
    s = up;
  }
  return null;
}

/** `property`: one of many about the same thing ("Range: 30 feet"). */
function leadOf(p: Paragraph, index: number): { text: string; property: boolean } | null {
  const i = p.lines.length - 1 - [...p.lines].reverse().findIndex(l => l.at <= index);
  const chars = new Map<string | undefined, number>();
  for (const { segment } of p.lines) for (const { word } of segment.parts) chars.set(word.font, (chars.get(word.font) ?? 0) + word.text.length);
  const body = [...chars].sort((a, b) => b[1] - a[1])[0]![0];
  const xs = p.lines.map(l => l.segment.x), outer = Math.min(...xs), hanging = xs.some(x => x > outer + 4);
  for (let k = i; k >= 0; k--) {
    if (hanging && p.lines[k]!.segment.x > outer + 3) continue;
    const parts = p.lines[k]!.segment.parts.filter(x => isWords(x.word.text) && !/^\s*\[.*\]\s*$/.test(x.word.text));
    if (!parts.length || parts[0]!.word.font === body) continue;
    const bold: string[] = [];
    for (const { word } of parts) { if (word.font === body) break; bold.push(word.text); }
    const lead = tidy(bold.join(" ").split(/\(|:|\.\s/)[0]!);
    if (/^\p{Lu}/u.test(lead) && lead.length <= 40) return { text: lead, property: /:\s*$/.test(bold.join(" ")) };
  }
  const first = tidy(p.lines[0]!.segment.text.replace(DICE, "").split(/[:([.,]/)[0]!);
  return p.lines.length <= 3 && /^\p{Lu}/u.test(first) && first.split(" ").length <= 4 ? { text: first, property: false } : null;
}
