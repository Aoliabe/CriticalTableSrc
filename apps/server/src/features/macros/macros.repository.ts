// macros.repository.ts — the macros of each table (session_macros, 052 and 053): each person's own, and the table's shared ones, which
// each person may hide from their own bar (session_macro_hidden, 054).
import { someKinds, type Macro, type MacroDraft } from "@criticaltable/shared";
import type { Db } from "../../core/db";

const toMacro = (r: any): Macro => {
  const kinds = r.shared ? someKinds(r.for_kinds?.split(",")) : undefined;
  return {
    id: r.macro_id, name: r.name, icon: r.icon, color: r.color ?? null,
    lines: typeof r.macro_lines === "string" ? JSON.parse(r.macro_lines) : r.macro_lines,
    ...(r.shared ? { shared: true as const } : {}), ...(kinds ? { for: kinds } : {}), ...(r.shared && r.hidden ? { hidden: true as const } : {}),
  };
};
/** Whose list: a person's own (their key), or the table's shared one (null). */
export type MacroOwner = string | null;
const listOf = (sessionId: string, owner: MacroOwner): [string, unknown[]] =>
  owner === null ? ["session_id = ? AND shared = 1", [sessionId]] : ["session_id = ? AND shared = 0 AND owner_key = ?", [sessionId, owner]];

export const createMacroRepository = (db: Db) => {
  /** The place after the last of that list. */
  async function end(sessionId: string, owner: MacroOwner): Promise<number> {
    const [where, args] = listOf(sessionId, owner);
    return (await db.row(`SELECT COALESCE(MAX(sort_order), 0) + 1 AS at FROM session_macros WHERE ${where}`, args)).at;
  }
  return {
    /** In their order. */
    async list(sessionId: string, owner: MacroOwner): Promise<Macro[]> {
      const [where, args] = listOf(sessionId, owner);
      return (await db.rows(`SELECT macro_id, name, icon, color, macro_lines, shared, for_kinds FROM session_macros WHERE ${where} ORDER BY sort_order, macro_id`, args)).map(toMacro);
    },
    /** The table's, in their order, with those `person` hid marked. */
    async sharedFor(sessionId: string, person: string): Promise<Macro[]> {
      return (await db.rows(`SELECT m.macro_id, m.name, m.icon, m.color, m.macro_lines, m.shared, m.for_kinds, h.macro_id IS NOT NULL AS hidden
        FROM session_macros m LEFT JOIN session_macro_hidden h ON h.macro_id = m.macro_id AND h.person_key = ?
        WHERE m.session_id = ? AND m.shared = 1 ORDER BY m.sort_order, m.macro_id`, [person, sessionId])).map(toMacro);
    },
    async hide(id: number, person: string, hidden: boolean) {
      await db.run(hidden ? "INSERT IGNORE INTO session_macro_hidden (macro_id, person_key) VALUES (?, ?)" : "DELETE FROM session_macro_hidden WHERE macro_id = ? AND person_key = ?", [id, person]);
    },
    /** At the end of its list. `by`: who makes it. */
    async add(sessionId: string, by: string, m: MacroDraft) {
      await db.run("INSERT INTO session_macros (session_id, owner_key, name, icon, color, macro_lines, shared, for_kinds, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [sessionId, by, m.name, m.icon, m.color, JSON.stringify(m.lines), m.shared ? 1 : 0, m.for?.join(",") ?? null, await end(sessionId, m.shared ? null : by)]);
    },
    async change(sessionId: string, id: number, m: MacroDraft) {
      await db.run("UPDATE session_macros SET name = ?, icon = ?, color = ?, macro_lines = ?, for_kinds = ? WHERE session_id = ? AND macro_id = ?",
        [m.name, m.icon, m.color, JSON.stringify(m.lines), m.for?.join(",") ?? null, sessionId, id]);
    },
    /** To the end of the table's list, or of `by`'s own. */
    async move(sessionId: string, id: number, by: string, shared: boolean) {
      await db.run("UPDATE session_macros SET shared = ?, owner_key = ?, sort_order = ? WHERE session_id = ? AND macro_id = ?",
        [shared ? 1 : 0, by, await end(sessionId, shared ? null : by), sessionId, id]);
    },
    /** `ids`: all of one list, in the new order. */
    async order(sessionId: string, ids: number[]) {
      for (const [i, id] of ids.entries()) await db.run("UPDATE session_macros SET sort_order = ? WHERE session_id = ? AND macro_id = ?", [i + 1, sessionId, id]);
    },
    async remove(sessionId: string, id: number) {
      await db.run("DELETE FROM session_macros WHERE session_id = ? AND macro_id = ?", [sessionId, id]);
    },
  };
};
export type MacroRepository = ReturnType<typeof createMacroRepository>;
