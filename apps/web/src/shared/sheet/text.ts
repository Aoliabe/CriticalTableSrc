// text.ts — what's printed on a page, put back together: pieces that stand together on a line, and the paragraphs they make.
import type { Rect, SheetWord } from "./types";

/** Pieces of text side by side, as one. */
export type Segment = {
  page: number; text: string; x: number; y: number; w: number; h: number;
  /** where each word's text begins in `text` */
  parts: { word: SheetWord; at: number }[];
};
/** Segments below each other that belong together; `text` has a line break between them. */
export type Paragraph = { page: number; text: string; lines: { segment: Segment; at: number }[] };

const GAP = 1.5;                   // of its height: wider, and it's something else (a column, the next cell)

/** Roughly how wide a letter is, next to others. */
const widthOf = (c: string) => (/[ilIj.,;:'’|!()[\]/ ]/.test(c) ? 0.55 : /[mwMW@—]/.test(c) ? 1.5 : /[A-Z+−–<>=]/.test(c) ? 1.2 : 1);
const widths = (s: string) => { let n = 0; for (const c of s) n += widthOf(c); return n; };

export function segmentsOf(words: SheetWord[]): Segment[] {
  const out: Segment[] = [];
  for (const page of new Set(words.map(w => w.page))) {
    const left = words.filter(w => w.page === page && w.text.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
    // lines first: what's at the same height
    const lines: SheetWord[][] = [];
    for (const w of left) {
      const line = lines.find(l => Math.abs(l[0]!.y - w.y) <= 0.3 * Math.min(l[0]!.h, w.h));
      if (line) line.push(w); else lines.push([w]);
    }
    for (const line of lines) {
      line.sort((a, b) => a.x - b.x);
      let s: Segment | null = null;
      for (const w of line) {
        const gap: number = s ? w.x - (s.x + s.w) : 0;
        // a change of type (bold to regular, big to small) needs less room to part them
        const h = Math.min(s?.h ?? w.h, w.h), before = s?.parts.at(-1)?.word, other = before && before.font !== w.font;
        if (!s || gap > (other ? 1 : GAP) * h || gap < -2 * w.h) out.push(s = { page, text: "", x: w.x, y: w.y, w: 0, h: w.h, parts: [] });
        const space = s.text && gap > 0.12 * w.h && !/\s$/.test(s.text) && !/^\s/.test(w.text) ? " " : "";
        s.parts.push({ word: w, at: s.text.length + space.length });
        s.text += space + w.text;
        s.w = Math.max(s.w, w.x + w.w - s.x);
        s.h = Math.max(s.h, Math.min(w.h, s.h * 1.3));
      }
    }
  }
  return out;
}

export function paragraphsOf(segments: Segment[]): Paragraph[] {
  const next = new Map<Segment, Segment>(), taken = new Set<Segment>();
  const order = [...segments].sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
  for (const a of order) {
    const b = order.find(b => b.page === a.page && !taken.has(b) && b !== a && a.y - b.y > 0.5 * a.h && a.y - b.y <= 1.6 * Math.max(a.h, b.h)
      && Math.abs(a.h - b.h) <= 0.2 * a.h && b.x - a.x <= 16 && a.x - b.x <= 12);
    if (b) { next.set(a, b); taken.add(b); }
  }
  return order.filter(s => !taken.has(s)).map(first => {
    const p: Paragraph = { page: first.page, text: "", lines: [] };
    for (let s: Segment | undefined = first; s; s = next.get(s)) {
      if (p.text) p.text += "\n";
      p.lines.push({ segment: s, at: p.text.length });
      p.text += s.text;
    }
    return p;
  });
}

/** Where a piece of a segment's text is on the page. */
export function rectOf(s: Segment, from: number, to: number): Rect {
  const x = (at: number) => {
    const part = [...s.parts].reverse().find(p => p.at <= at) ?? s.parts[0]!, inside = Math.min(at - part.at, part.word.text.length);
    const all = widths(part.word.text) || 1;
    return part.word.x + part.word.w * (widths(part.word.text.slice(0, inside)) / all);
  };
  // the end is measured where the piece ends, not where the next one begins
  const last = [...s.parts].reverse().find(p => p.at < to) ?? s.parts[0]!, all = widths(last.word.text) || 1;
  const end = last.word.x + last.word.w * (widths(last.word.text.slice(0, to - last.at)) / all);
  return [x(from) - 2, s.y - 0.3 * s.h, end + 2, s.y + 0.95 * s.h];
}

/** The same, of a paragraph's text (within one of its lines). */
export function placeOf(p: Paragraph, from: number, to: number): { segment: Segment; rect: Rect } {
  const line = [...p.lines].reverse().find(l => l.at <= from)!;
  return { segment: line.segment, rect: rectOf(line.segment, from - line.at, to - line.at) };
}
