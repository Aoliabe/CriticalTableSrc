// Macros: chat lines behind a button above the chat box, at each table: each person's own, and those that whoever runs the table
// shares, which everyone who plays uses with their own token. The page fills in a line's names
// (%Name, @me: apps/web/src/shared/macroLines.ts) and sends it as if it had been typed; the backend only keeps them.

import type { TokenKind } from "./tokens";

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
};
export type MacroDraft = Omit<Macro, "id">;
/** `size`s in characters; `each`: of one person at one table; `shared`: the table's. */
export const MACROS = { each: 50, shared: 30, name: 40, icon: 8, lines: 10, line: 500 } as const;
