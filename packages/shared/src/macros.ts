// Macros: chat lines behind a button above the chat box, at each table: each person's own, and those that whoever runs the table
// shares, which everyone who plays uses with their own token. The page fills in a line's names
// (%Name, @me: apps/web/src/shared/macroLines.ts) and sends it as if it had been typed; the backend only keeps them.

import { someKinds, type TokenKind } from "./tokens";

export type Macro = {
  id: number;
  name: string;
  /** an emoji or a letter or two; "" for none */
  icon: string;
  /** "#rrggbb", or null: the page's own */
  color: string | null;
  /** 1 to 10 chat lines */
  lines: string[];
  /** the table's: only those who run it change it */
  shared?: true;
  /** a shared one: the kinds of token it's offered to; none: all */
  for?: TokenKind[];
  /** a shared one that whoever asked keeps out of their own bar */
  hidden?: true;
};
export type MacroDraft = Omit<Macro, "id" | "hidden">;
/** One a system file carries: shared with the table that loads it. */
export type SystemMacro = Omit<MacroDraft, "shared">;
/** `size`s in characters; `each`: of one person at one table; `shared`: the table's. */
export const MACROS = { each: 50, shared: 30, name: 40, icon: 8, lines: 10, line: 500 } as const;

const plain = (v: unknown) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim() : "");
/** The macros of a system file, within limits: each name once. One without a name or lines, or with too many or too long, is left out. */
export function cleanSystemMacros(raw: unknown): SystemMacro[] {
  const out: SystemMacro[] = [], seen = new Set<string>();
  for (const m of Array.isArray(raw) ? raw : []) {
    if (out.length >= MACROS.shared) break;
    const name = plain(m?.name).replace(/[<>]/g, "").trim().slice(0, MACROS.name), lines = (Array.isArray(m?.lines) ? m.lines : []).map(plain).filter(Boolean) as string[];
    if (!name || seen.has(name.toLowerCase()) || !lines.length || lines.length > MACROS.lines || lines.some(l => l.length > MACROS.line)) continue;
    seen.add(name.toLowerCase());
    const kinds = someKinds(m.for), color = typeof m.color === "string" && /^#[0-9a-f]{6}$/i.test(m.color) ? m.color.toLowerCase() : null;
    out.push({ name, icon: plain(m.icon).replace(/[<>]/g, "").slice(0, MACROS.icon), color, lines, ...(kinds ? { for: kinds } : {}) });
  }
  return out;
}
