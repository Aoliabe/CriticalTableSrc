// handouts.repository.ts — the handouts of each session (session_handouts).
import type { AssetMeta, Handout, HandoutChanges, ShownTo } from "@criticaltable/shared";
import type { Db } from "../../core/db";

/** As it's kept: always with who sees it. */
export type KeptHandout = Handout & { to: ShownTo };

const parse = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v ?? null);
// "all" may come as it is or still as JSON
const shownTo = (v: unknown): ShownTo => (v === "all" || v === '"all"' ? "all" : parse(v) ?? []);
const SELECT = "SELECT handout_id, title, body, asset, shown_to FROM session_handouts";
const toHandout = (r: any): KeptHandout => ({ id: r.handout_id, title: r.title, text: r.body, asset: parse(r.asset), to: shownTo(r.shown_to) });

export const createHandoutRepository = (db: Db) => ({
  /** Newest first. */
  async list(sessionId: string): Promise<KeptHandout[]> {
    return (await db.rows(`${SELECT} WHERE session_id = ? ORDER BY handout_id DESC`, [sessionId])).map(toHandout);
  },

  async find(sessionId: string, id: number): Promise<KeptHandout | null> {
    const r = await db.row(`${SELECT} WHERE session_id = ? AND handout_id = ?`, [sessionId, id]);
    return r ? toHandout(r) : null;
  },

  async add(sessionId: string, h: { title: string; text: string; asset: AssetMeta | null }): Promise<number> {
    return (await db.run("INSERT INTO session_handouts (session_id, title, body, asset, shown_to) VALUES (?, ?, ?, ?, '[]')",
      [sessionId, h.title, h.text, h.asset && JSON.stringify(h.asset)])).insertId;
  },

  async change(id: number, c: HandoutChanges) {
    const set = {
      ...(c.title !== undefined ? { title: c.title } : {}), ...(c.text !== undefined ? { body: c.text } : {}),
      ...(c.asset !== undefined ? { asset: c.asset && JSON.stringify(c.asset) } : {}), ...(c.to !== undefined ? { shown_to: JSON.stringify(c.to) } : {}),
    };
    if (Object.keys(set).length) await db.run("UPDATE session_handouts SET ? WHERE handout_id = ?", [set, id]);
  },

  async remove(id: number) { await db.run("DELETE FROM session_handouts WHERE handout_id = ?", [id]); },
});
export type HandoutRepository = ReturnType<typeof createHandoutRepository>;
