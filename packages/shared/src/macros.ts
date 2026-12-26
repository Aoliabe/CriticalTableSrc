// Macros: chat lines behind a button above the chat box; each person's own, at each table. The page fills in a line's names
// (%Name, @me: apps/web/src/shared/macroLines.ts) and sends it as if it had been typed; the backend only keeps them.

export type Macro = {
  id: number;
  name: string;
  /** an emoji or a letter or two; "" for none */
  icon: string;
  /** "#rrggbb", or null: the page's own */
  color: string | null;
  /** 1 to 10 chat lines */
  lines: string[];
};
export type MacroDraft = Omit<Macro, "id">;
/** `size`s in characters; `each`: of one person at one table. */
export const MACROS = { each: 50, name: 40, icon: 8, lines: 10, line: 500 } as const;
