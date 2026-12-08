// joining.repository.ts — the two doors into a session: requests to join, and shareable invite links.
import type { InviteLink, JoinRequest, JoinWants, Role } from "@criticaltable/shared";
import type { Db } from "../../core/db";

export type RequestStatus = "pending" | "approved" | "denied";
export type RequestRow = { id: string; sessionId: string; userId: number | null; status: RequestStatus; wants: JoinWants | null };

const SELECT = "SELECT request_id AS id, session_id AS sessionId, user_id AS userId, status, wants FROM session_join_requests";
const ACTIVE = "revoked = 0 AND (expires_at IS NULL OR expires_at > NOW())";

export const createJoiningRepository = (db: Db) => ({
  // ---------------------------------------------------------------- requests
  async request(id: string): Promise<RequestRow | null> {
    return (await db.row<RequestRow>(`${SELECT} WHERE request_id = ?`, [id])) ?? null;
  },
  async requestOfUser(sessionId: string, userId: number): Promise<RequestRow | null> {
    return (await db.row<RequestRow>(`${SELECT} WHERE session_id = ? AND user_id = ?`, [sessionId, userId])) ?? null;
  },
  /** A guest's own request, in this session only. */
  async requestOfGuest(sessionId: string, guestId: string): Promise<RequestRow | null> {
    return (await db.row<RequestRow>(
      `${SELECT} WHERE request_id = ? AND session_id = ? AND user_id IS NULL`, [guestId, sessionId])) ?? null;
  },

  async pending(sessionId: string): Promise<JoinRequest[]> {
    const rows = await db.rows(
      `SELECT r.request_id, r.user_id IS NULL AS guest, COALESCE(u.display_name, r.guest_name) AS name, r.wants
         FROM session_join_requests r LEFT JOIN users u ON u.user_id = r.user_id
        WHERE r.session_id = ? AND r.status = 'pending' ORDER BY r.created_at`, [sessionId]);
    return rows.map(r => ({ request_id: r.request_id, name: r.name, guest: !!r.guest, wants: r.wants ?? null }));
  },
  async countPending(sessionId: string): Promise<number> {
    return (await db.row(
      "SELECT COUNT(*) AS n FROM session_join_requests WHERE session_id = ? AND status = 'pending'", [sessionId])).n;
  },

  async createRequest(id: string, sessionId: string, by: { userId: number } | { guestName: string }, wants: JoinWants | null = null) {
    await db.run("INSERT INTO session_join_requests (request_id, session_id, user_id, guest_name, wants) VALUES (?, ?, ?, ?, ?)",
      [id, sessionId, "userId" in by ? by.userId : null, "guestName" in by ? by.guestName : null, wants]);
  },
  async reopenRequest(id: string, guestName: string | null = null, wants: JoinWants | null = null) {
    await db.run(
      `UPDATE session_join_requests SET status = 'pending', role = NULL, guest_name = COALESCE(?, guest_name), wants = ?
        WHERE request_id = ?`, [guestName, wants, id]);
  },


  /** Records the decision on a pending request; an approved account becomes a member. False when it was decided already. */
  async decide(r: RequestRow, role: Role | null): Promise<boolean> {
    return db.transaction(async tx => {
      const claim = await tx.run(
        "UPDATE session_join_requests SET status = ?, role = ? WHERE request_id = ? AND status = 'pending'",
        [role ? "approved" : "denied", role, r.id]);
      if (!claim.affectedRows) return false;
      if (role && r.userId) await becomeMember(tx, r.sessionId, r.userId, role);
      return true;
    });
  },

  // ---------------------------------------------------------------- invite links
  async links(sessionId: string): Promise<InviteLink[]> {
    return db.rows<InviteLink>(
      `SELECT token, role, expires_at, uses FROM session_invite_links
        WHERE session_id = ? AND ${ACTIVE} ORDER BY created_at DESC LIMIT 20`, [sessionId]);
  },
  /** The role an active link gives, or null. */
  async linkRole(sessionId: string, token: string): Promise<Role | null> {
    const r = await db.row(`SELECT role FROM session_invite_links WHERE token = ? AND session_id = ? AND ${ACTIVE}`, [token, sessionId]);
    return r?.role ?? null;
  },
  /** `days` = 0: it never expires. */
  async createLink(link: { token: string; sessionId: string; role: Role; by: number; days: number }) {
    await db.run(
      `INSERT INTO session_invite_links (token, session_id, role, created_by, expires_at)
       VALUES (?, ?, ?, ?, ${link.days ? "NOW() + INTERVAL ? DAY" : "NULL"})`,
      [link.token, link.sessionId, link.role, link.by, ...(link.days ? [link.days] : [])]);
  },
  async revokeLink(sessionId: string, token: string) {
    await db.run("UPDATE session_invite_links SET revoked = 1 WHERE token = ? AND session_id = ?", [token, sessionId]);
  },

  /** An account joins through a link; a request it had waiting is settled. */
  async joinUser(sessionId: string, token: string, userId: number, role: Role) {
    await db.transaction(async tx => {
      await becomeMember(tx, sessionId, userId, role);
      await tx.run(
        "UPDATE session_join_requests SET status = 'approved', role = ? WHERE session_id = ? AND user_id = ? AND status = 'pending'",
        [role, sessionId, userId]);
      await countUse(tx, token);
    });
  },
  /** A guest joins through a link, with a request of this session (an old one of theirs, or a new one). */
  async joinGuest(sessionId: string, token: string, guest: { id: string; name: string; isNew: boolean }, role: Role) {
    await db.transaction(async tx => {
      if (guest.isNew)
        await tx.run(
          "INSERT INTO session_join_requests (request_id, session_id, guest_name, status, role) VALUES (?, ?, ?, 'approved', ?)",
          [guest.id, sessionId, guest.name, role]);
      else
        await tx.run(
          "UPDATE session_join_requests SET guest_name = ?, status = 'approved', role = ? WHERE request_id = ? AND session_id = ?",
          [guest.name, role, guest.id, sessionId]);
      await countUse(tx, token);
    });
  },
});
export type JoiningRepository = ReturnType<typeof createJoiningRepository>;

async function becomeMember(db: Db, sessionId: string, userId: number, role: Role) {
  await db.run(
    `INSERT INTO session_invites (user_id, session_id, role, status) VALUES (?, ?, ?, 'accepted')
     ON DUPLICATE KEY UPDATE role = VALUES(role), status = 'accepted'`, [userId, sessionId, role]);
}
const countUse = (db: Db, token: string) => db.run("UPDATE session_invite_links SET uses = uses + 1 WHERE token = ?", [token]);
