// Markdown.tsx — a handout's words, written as markdown: headings, lists, quotes, code, bold, italics and links.
// It only ever makes React elements, never HTML from the text, so nothing in it can run; links open only http(s) addresses,
// and pictures stay links (a picture would tell its server who is looking).
import type { ReactNode } from "react";

type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "rule" }
  | { kind: "code"; text: string }
  | { kind: "quote"; lines: string[] }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "para"; lines: string[] };

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/, RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/, FENCE = /^\s{0,3}(```|~~~)/;
const BULLET = /^\s{0,3}[-*+]\s+(.*)$/, NUMBERED = /^\s{0,3}\d{1,9}[.)]\s+(.*)$/, QUOTE = /^\s{0,3}>\s?(.*)$/;

export function blocksOf(text: string): Block[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n"), out: Block[] = [];
  for (let i = 0; i < lines.length;) {
    const line = lines[i]!;
    if (!line.trim()) { i++; continue; }
    const fence = FENCE.exec(line);
    if (fence) {
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i]!.trimStart().startsWith(fence[1]!); i++) code.push(lines[i]!);
      i++;
      out.push({ kind: "code", text: code.join("\n") });
      continue;
    }
    const h = HEADING.exec(line);
    if (h) { out.push({ kind: "heading", level: h[1]!.length, text: h[2]! }); i++; continue; }
    if (RULE.test(line)) { out.push({ kind: "rule" }); i++; continue; }
    if (QUOTE.test(line)) {
      const quoted: string[] = [];
      for (; i < lines.length && QUOTE.test(lines[i]!); i++) quoted.push(QUOTE.exec(lines[i]!)![1]!);
      out.push({ kind: "quote", lines: quoted });
      continue;
    }
    const ordered = NUMBERED.test(line);
    if (ordered || BULLET.test(line)) {
      const pattern = ordered ? NUMBERED : BULLET, items: string[] = [];
      for (; i < lines.length && lines[i]!.trim(); i++) {
        const item = pattern.exec(lines[i]!);
        if (item) items.push(item[1]!);
        else if (items.length && /^\s+/.test(lines[i]!)) items[items.length - 1] += " " + lines[i]!.trim();   // the item goes on
        else break;
      }
      out.push({ kind: "list", ordered, items });
      continue;
    }
    const para: string[] = [];
    for (; i < lines.length && lines[i]!.trim() && !HEADING.test(lines[i]!) && !FENCE.test(lines[i]!) && !RULE.test(lines[i]!) && !QUOTE.test(lines[i]!)
      && !(para.length && (BULLET.test(lines[i]!) || NUMBERED.test(lines[i]!))); i++) para.push(lines[i]!);
    out.push({ kind: "para", lines: para });
  }
  return out;
}

/** Only addresses on the web: a "javascript:" link, or one to a file of this computer, stays text. */
const safeHref = (href: string) => (/^https?:\/\//i.test(href.trim()) ? href.trim() : null);

// one inline thing at a time: code, a picture or link, bold, italics, struck out
const INLINE = /`([^`]+)`|!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\*\*(.+?)\*\*|__(.+?)__|\*(?!\s)(.+?)\*|(?<![\w])_(?!\s)(.+?)_(?![\w])|~~(.+?)~~/;

export function inline(text: string, key = "i"): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text, n = 0;
  while (rest) {
    const m = INLINE.exec(rest);
    if (!m) { out.push(rest); break; }
    if (m.index) out.push(rest.slice(0, m.index));
    const k = `${key}.${n++}`;
    const [, code, alt, src, label, href, bold, bold2, em, em2, struck] = m;
    if (code !== undefined) out.push(<code key={k}>{code}</code>);
    else if (src !== undefined) {
      const to = safeHref(src);
      out.push(to ? <a key={k} href={to} target="_blank" rel="noopener noreferrer">{alt || to}</a> : alt);
    } else if (label !== undefined) {
      const to = safeHref(href!);
      out.push(to ? <a key={k} href={to} target="_blank" rel="noopener noreferrer">{inline(label, k)}</a> : <span key={k}>{inline(label, k)}</span>);
    } else if (bold !== undefined || bold2 !== undefined) out.push(<strong key={k}>{inline(bold ?? bold2!, k)}</strong>);
    else if (em !== undefined || em2 !== undefined) out.push(<em key={k}>{inline(em ?? em2!, k)}</em>);
    else out.push(<del key={k}>{inline(struck!, k)}</del>);
    rest = rest.slice(m.index + m[0].length);
  }
  return out;
}

/** Lines kept as they were written: one after the other, not run together. */
const withBreaks = (lines: string[], key: string) => lines.flatMap((l, i) => (i ? [<br key={`${key}.br${i}`} />, ...inline(l, `${key}.${i}`)] : inline(l, `${key}.${i}`)));

export function Markdown({ text, className }: { text: string; className?: string }) {
  return (
    <div className={className}>
      {blocksOf(text).map((b, i) => {
        const k = `b${i}`;
        switch (b.kind) {
          case "heading": { const H = `h${Math.min(6, b.level + 2)}` as "h3"; return <H key={k}>{inline(b.text, k)}</H>; }
          case "rule": return <hr key={k} />;
          case "code": return <pre key={k}><code>{b.text}</code></pre>;
          case "quote": return <blockquote key={k}>{withBreaks(b.lines, k)}</blockquote>;
          case "list": {
            const items = b.items.map((it, j) => <li key={`${k}.${j}`}>{inline(it, `${k}.${j}`)}</li>);
            return b.ordered ? <ol key={k}>{items}</ol> : <ul key={k}>{items}</ul>;
          }
          default: return <p key={k}>{withBreaks(b.lines, k)}</p>;
        }
      })}
    </div>
  );
}
