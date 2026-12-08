// friends.repository.ts — friendships: one row from whoever asked to whom they asked; and who blocked whom.
import type { Db } from "../../core/db";
import type { Page } from "../../core/clean";

/** As the pages read it. Never the email: anyone can send a request to a name. */
export type FriendRow = { user_id: number; display_name: string };
export type FriendList = { total: number; rows: FriendRow[] };

export const createFriendRepository = (db: Db) => {
  /** `name`: only those whose name has it (any case), or everyone when empty. */
  async function list(from: string, args: unknown[], p: Page, name = ""): Promise<FriendList> {
    if (name) { from += " AND u.display_name LIKE ?"; args = [...args, "%" + name.replace(/[\\%_]/g, "\\$&") + "%"]; }
    const { total } = await db.row(`SELECT COUNT(DISTINCT u.user_id) AS total ${from}`, args);
    const rows = await db.rows<FriendRow>(
      `SELECT DISTINCT u.user_id, u.display_name ${from} ORDER BY u.display_name LIMIT ? OFFSET ?`, [...args, p.limit, p.offset]);
    return { total, rows };
  }

  return {
    friends: (userId: number, p: Page, name?: string) => list(
      `FROM friends f JOIN users u ON (f.user_id = u.user_id AND f.friend_id = ?) OR (f.friend_id = u.user_id AND f.user_id = ?)
       WHERE f.status = 'accepted'`, [userId, userId], p, name),
    /** The ones this user asked. */
    outgoing: (userId: number, p: Page, name?: string) => list(
      "FROM friends f JOIN users u ON f.friend_id = u.user_id WHERE f.user_id = ? AND f.status = 'pending'", [userId], p, name),
    /** The ones who asked this user. */
    incoming: (userId: number, p: Page, name?: string) => list(
      "FROM friends f JOIN users u ON f.user_id = u.user_id WHERE f.friend_id = ? AND f.status = 'pending'", [userId], p, name),

    async areFriends(a: number, b: number): Promise<boolean> {
      return !!(await db.row(
        "SELECT 1 FROM friends WHERE status = 'accepted' AND ((user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?))",
        [a, b, b, a]));
    },

    async request(from: number, to: number) {
      await db.run(
        "INSERT INTO friends (user_id, friend_id, status) VALUES (?, ?, 'pending') ON DUPLICATE KEY UPDATE status = 'pending'", [from, to]);
    },
    /** Answers a request that's still waiting. False when there's none. */
    async answer(from: number, to: number, accept: boolean): Promise<boolean> {
      return (await db.run("UPDATE friends SET status = ? WHERE user_id = ? AND friend_id = ? AND status = 'pending'",
        [accept ? "accepted" : "canceled", from, to])).affectedRows > 0;
    },
    async end(a: number, b: number) {
      await db.run(
        "UPDATE friends SET status = 'canceled' WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)", [a, b, b, a]);
    },

    /** Those this user blocked. */
    blocked: (userId: number, p: Page, name?: string) => list(
      "FROM user_blocks b JOIN users u ON b.blocked_id = u.user_id WHERE b.user_id = ?", [userId], p, name),
    /** Blocking ends a friendship and any waiting request between the two. */
    async block(userId: number, blockedId: number) {
      await db.run("INSERT IGNORE INTO user_blocks (user_id, blocked_id) VALUES (?, ?)", [userId, blockedId]);
      await db.run(
        "UPDATE friends SET status = 'canceled' WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)",
        [userId, blockedId, blockedId, userId]);
    },
    async unblock(userId: number, blockedId: number) {
      await db.run("DELETE FROM user_blocks WHERE user_id = ? AND blocked_id = ?", [userId, blockedId]);
    },
    /** Did `by` block `whom`? */
    async blocks(by: number, whom: number): Promise<boolean> {
      return !!(await db.row("SELECT 1 FROM user_blocks WHERE user_id = ? AND blocked_id = ?", [by, whom]));
    },

    /** Friends whose name starts like this and who aren't at that table yet. */
    async toInvite(userId: number, namePrefix: string, sessionId: string): Promise<FriendRow[]> {
      const like = namePrefix.replace(/[\\%_]/g, "\\$&") + "%";
      return db.rows<FriendRow>(
        `SELECT DISTINCT u.user_id, u.display_name
           FROM users u
           JOIN friends f ON f.status = 'accepted'
            AND ((f.user_id = ? AND f.friend_id = u.user_id) OR (f.friend_id = ? AND f.user_id = u.user_id))
          WHERE u.display_name LIKE ?
            AND u.user_id NOT IN (SELECT user_id FROM sessions WHERE session_id = ?)
            AND u.user_id NOT IN (SELECT user_id FROM session_invites WHERE session_id = ? AND status IN ('pending','accepted'))
          ORDER BY u.display_name LIMIT 8`, [userId, userId, like, sessionId, sessionId]);
    },
  };
};
export type FriendRepository = ReturnType<typeof createFriendRepository>;
