// macros.repository.ts — each person's macros at each table (session_macros, 052).
import type { Macro, MacroDraft } from "@criticaltable/shared";
import type { Db } from "../../core/db";

const toMacro = (r: any): Macro => ({
  id: r.macro_id, name: r.name, icon: r.icon, color: r.color ?? null,
  lines: typeof r.macro_lines === "string" ? JSON.parse(r.macro_lines) : r.macro_lines,
});
const MINE = "session_id = ? AND owner_key = ?";

export const createMacroRepository = (db: Db) => ({
  /** Theirs, in their order. */
  async list(sessionId: string, owner: string): Promise<Macro[]> {
    return (await db.rows(`SELECT macro_id, name, icon, color, macro_lines FROM session_macros WHERE ${MINE} ORDER BY sort_order, macro_id`, [sessionId, owner])).map(toMacro);
  },
  /** At the end of their bar. */
  async add(sessionId: string, owner: string, m: MacroDraft) {
    const { at } = await db.row(`SELECT COALESCE(MAX(sort_order), 0) + 1 AS at FROM session_macros WHERE ${MINE}`, [sessionId, owner]);
    await db.run("INSERT INTO session_macros (session_id, owner_key, name, icon, color, macro_lines, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [sessionId, owner, m.name, m.icon, m.color, JSON.stringify(m.lines), at]);
  },
  async change(sessionId: string, owner: string, id: number, m: MacroDraft) {
    await db.run(`UPDATE session_macros SET name = ?, icon = ?, color = ?, macro_lines = ? WHERE ${MINE} AND macro_id = ?`,
      [m.name, m.icon, m.color, JSON.stringify(m.lines), sessionId, owner, id]);
  },
  /** `ids`: theirs, in the new order. */
  async order(sessionId: string, owner: string, ids: number[]) {
    for (const [i, id] of ids.entries()) await db.run(`UPDATE session_macros SET sort_order = ? WHERE ${MINE} AND macro_id = ?`, [i + 1, sessionId, owner, id]);
  },
  async remove(sessionId: string, owner: string, id: number) {
    await db.run(`DELETE FROM session_macros WHERE ${MINE} AND macro_id = ?`, [sessionId, owner, id]);
  },
});
export type MacroRepository = ReturnType<typeof createMacroRepository>;
