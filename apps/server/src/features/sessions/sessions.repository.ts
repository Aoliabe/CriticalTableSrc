// sessions.repository.ts — the sessions (tables) themselves.
import type { SessionMember, SessionSummary, TableMode } from "@criticaltable/shared";
import type { Db } from "../../core/db";
import type { Page } from "../../core/clean";

const MINE = `FROM sessions s
  LEFT JOIN session_invites si ON si.session_id = s.session_id AND si.user_id = ?
  WHERE s.user_id = ? OR si.status IN ('pending','accepted')`;

export const createSessionRepository = (db: Db) => ({
  async create(id: string, name: string, ownerId: number, mode: TableMode) {
    await db.run("INSERT INTO sessions (session_id, name, user_id, mode) VALUES (?, ?, ?, ?)", [id, name, ownerId, mode]);
  },

  /** How many tables someone owns. */
  async owned(userId: number): Promise<number> {
    return (await db.row("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?", [userId])).n;
  },

  async modeOf(id: string): Promise<TableMode | null> {
    return (await db.row("SELECT mode FROM sessions WHERE session_id = ?", [id]))?.mode ?? null;
  },

  /** Light to full only: a full table stays full. */
  async makeFull(id: string) {
    await db.run("UPDATE sessions SET mode = 'full' WHERE session_id = ?", [id]);
  },

  /** The whole row. */
  async find(id: string): Promise<any | null> {
    return (await db.row("SELECT * FROM sessions WHERE session_id = ?", [id])) ?? null;
  },

  async ownerOf(id: string): Promise<number | null> {
    return (await db.row("SELECT user_id FROM sessions WHERE session_id = ?", [id]))?.user_id ?? null;
  },

  /** Their own sessions, and the ones they belong or were invited to. */
  async listFor(userId: number, p: Page): Promise<{ total: number; sessions: SessionSummary[] }> {
    const { total } = await db.row(`SELECT COUNT(*) AS total ${MINE}`, [userId, userId]);
    const sessions = await db.rows<SessionSummary>(
      `SELECT s.*,
         CASE WHEN s.user_id = ? THEN 'owner' ELSE si.role END AS role,
         CASE WHEN si.status = 'pending' THEN 0 ELSE 1 END AS is_member,
         (s.created_at >= CURDATE()) AS is_new
       ${MINE}
       -- 1) created today (newest first)  2) upcoming, soonest first
       -- 3) not scheduled yet  4) already happened (most recent first)
       ORDER BY
         CASE
           WHEN s.created_at >= CURDATE() THEN 0
           WHEN s.scheduled_at >= NOW() THEN 1
           WHEN s.scheduled_at IS NULL THEN 2
           ELSE 3
         END,
         CASE WHEN s.created_at < CURDATE() AND s.scheduled_at >= NOW() THEN s.scheduled_at END ASC,
         CASE WHEN s.created_at < CURDATE() AND s.scheduled_at < NOW() THEN s.scheduled_at END DESC,
         s.created_at DESC, s.session_id
       LIMIT ? OFFSET ?`, [userId, userId, userId, p.limit, p.offset]);
    return { total, sessions };
  },

  /** The owner and everyone invited, whatever they answered. */
  async people(id: string, p: Page): Promise<SessionMember[]> {
    return db.rows<SessionMember>(
      `SELECT * FROM (
         SELECT u.user_id, u.display_name, 'owner' AS role, 'owner' AS status
           FROM sessions s JOIN users u ON s.user_id = u.user_id WHERE s.session_id = ?
         UNION
         SELECT u.user_id, u.display_name, si.role, si.status
           FROM session_invites si JOIN users u ON si.user_id = u.user_id
          WHERE si.session_id = ? AND si.status <> 'canceled') p
       ORDER BY status <> 'owner', display_name LIMIT ? OFFSET ?`, [id, id, p.limit, p.offset]);
  },

  async countPeople(id: string): Promise<number> {
    return (await db.row(
      `SELECT (SELECT COUNT(*) FROM sessions WHERE session_id = ? AND user_id IS NOT NULL)
            + (SELECT COUNT(*) FROM session_invites WHERE session_id = ? AND status <> 'canceled') AS n`, [id, id])).n;
  },

  async schedule(id: string, when: Date | null) {
    await db.run("UPDATE sessions SET scheduled_at = ? WHERE session_id = ?", [when, id]);
  },

  async remove(id: string, ownerId: number) {
    await db.run("DELETE FROM sessions WHERE session_id = ? AND user_id = ?", [id, ownerId]);
  },
});
export type SessionRepository = ReturnType<typeof createSessionRepository>;
