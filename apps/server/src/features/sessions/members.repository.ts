// members.repository.ts — who belongs to a session. People with an account are in session_invites (except the owner,
// whom only sessions.user_id names); guests are approved join requests.
import type { Member, Role } from "@criticaltable/shared";
import type { Db } from "../../core/db";

export type Invitation = { role: Role; status: "pending" | "canceled" | "accepted" | "banned" };

export const createMemberRepository = (db: Db) => ({
  // ---------------------------------------------------------------- reading
  async userRole(sessionId: string, userId: number): Promise<Role | null> {
    const own = await db.row("SELECT 1 FROM sessions WHERE session_id = ? AND user_id = ?", [sessionId, userId]);
    if (own) return "owner";
    const r = await db.row(
      "SELECT role FROM session_invites WHERE session_id = ? AND user_id = ? AND status = 'accepted'", [sessionId, userId]);
    return r?.role ?? null;
  },

  async guestRole(sessionId: string, guestId: string): Promise<Role | null> {
    const r = await db.row(
      "SELECT role FROM session_join_requests WHERE request_id = ? AND session_id = ? AND user_id IS NULL AND status = 'approved'",
      [guestId, sessionId]);
    return r?.role ?? null;
  },

  async invitation(sessionId: string, userId: number): Promise<Invitation | null> {
    return (await db.row<Invitation>(
      "SELECT role, status FROM session_invites WHERE session_id = ? AND user_id = ?", [sessionId, userId])) ?? null;
  },

  async list(sessionId: string): Promise<Member[]> {
    const rows = await db.rows(
      `SELECT CONCAT('u:', u.user_id) AS k, u.display_name AS name, 'owner' AS role, 0 AS guest
         FROM sessions s JOIN users u ON u.user_id = s.user_id WHERE s.session_id = ?
       UNION ALL
       SELECT CONCAT('u:', u.user_id), u.display_name, si.role, 0
         FROM session_invites si JOIN users u ON u.user_id = si.user_id
        WHERE si.session_id = ? AND si.status = 'accepted'
       UNION ALL
       SELECT CONCAT('g:', request_id), guest_name, role, 1
         FROM session_join_requests WHERE session_id = ? AND user_id IS NULL AND status = 'approved'`,
      [sessionId, sessionId, sessionId]);
    return rows.map(r => ({ k: r.k, name: r.name, role: r.role, guest: Number(r.guest) }));
  },

  // ---------------------------------------------------------------- people with an account
  /** A new invitation, or an old one again. */
  async invite(sessionId: string, userId: number, role: Role) {
    await db.run(
      `INSERT INTO session_invites (user_id, session_id, role, status) VALUES (?, ?, ?, 'pending')
       ON DUPLICATE KEY UPDATE role = VALUES(role), status = 'pending'`, [userId, sessionId, role]);
  },

  async acceptInvitation(sessionId: string, userId: number): Promise<boolean> {
    return (await db.run(
      "UPDATE session_invites SET status = 'accepted' WHERE user_id = ? AND session_id = ? AND status = 'pending'",
      [userId, sessionId])).affectedRows > 0;
  },

  /** Refusing an invitation, or leaving. A ban stays a ban. */
  async leave(sessionId: string, userId: number): Promise<boolean> {
    return (await db.run(
      "UPDATE session_invites SET status = 'canceled' WHERE user_id = ? AND session_id = ? AND status IN ('pending','accepted')",
      [userId, sessionId])).affectedRows > 0;
  },

  /** Taken off the list, whatever they were on it (this also lifts a ban). */
  async remove(sessionId: string, userId: number) {
    await db.run("UPDATE session_invites SET status = 'canceled' WHERE session_id = ? AND user_id = ?", [sessionId, userId]);
  },

  async setUserRole(sessionId: string, userId: number, role: Role) {
    await db.run(
      "UPDATE session_invites SET role = ? WHERE session_id = ? AND user_id = ? AND status = 'accepted'", [role, sessionId, userId]);
  },

  async banUser(sessionId: string, userId: number) {
    await db.transaction(async tx => {
      await tx.run("UPDATE session_invites SET status = 'banned' WHERE session_id = ? AND user_id = ?", [sessionId, userId]);
      await tx.run(
        "UPDATE session_join_requests SET status = 'denied', role = NULL WHERE session_id = ? AND user_id = ?", [sessionId, userId]);
    });
  },

  /**
   * Hands the session over: all of it happens, or none of it. The new owner's membership row goes away and the old
   * owner (who never had one) gets one, as admin. False when `from` no longer owns it.
   */
  async transfer(sessionId: string, from: number, to: number): Promise<boolean> {
    return db.transaction(async tx => {
      const own = await tx.row("SELECT 1 FROM sessions WHERE session_id = ? AND user_id = ? FOR UPDATE", [sessionId, from]);
      if (!own) return false;                                // handed over by another click meanwhile
      await tx.run("DELETE FROM session_invites WHERE session_id = ? AND user_id = ?", [sessionId, to]);
      await tx.run(
        `INSERT INTO session_invites (user_id, session_id, role, status) VALUES (?, ?, 'admin', 'accepted')
         ON DUPLICATE KEY UPDATE role = 'admin', status = 'accepted'`, [from, sessionId]);
      await tx.run("UPDATE sessions SET user_id = ? WHERE session_id = ?", [to, sessionId]);
      return true;
    });
  },

  // ---------------------------------------------------------------- guests
  async setGuestRole(sessionId: string, guestId: string, role: Role) {
    await db.run(
      "UPDATE session_join_requests SET role = ? WHERE session_id = ? AND request_id = ? AND status = 'approved'",
      [role, sessionId, guestId]);
  },
  async removeGuest(sessionId: string, guestId: string) {
    await db.run(
      "UPDATE session_join_requests SET status = 'denied', role = NULL WHERE session_id = ? AND request_id = ?", [sessionId, guestId]);
  },
});
export type MemberRepository = ReturnType<typeof createMemberRepository>;
