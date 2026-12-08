// finder.repository.ts — public tables: their cards (session_cards), whether they're listed (sessions.public), and the search.
import type { Db } from "../../core/db";

export type TableCardRow = {
  session_id: string; name: string; user_id: number; display_name: string; public: number;
  system_name: string | null; languages: string | null; hours: string | null; about: string | null;
  player_spots: number | null; spectator_spots: number | null; players: number; spectators: number;
};
export type TableCardSave = { system: string; languages: string; hours: string; about: string; playerSpots: number; spectatorSpots: number };
export type Search = { viewer: number; spots: "player_spots" | "spectator_spots"; system: string; language: string };

/** How many are at the table with that role: accounts, and guests let in. */
const taken = (role: "player" | "spectator") => `(
  (SELECT COUNT(*) FROM session_invites i WHERE i.session_id = s.session_id AND i.status = 'accepted' AND i.role = '${role}')
  + (SELECT COUNT(*) FROM session_join_requests g WHERE g.session_id = s.session_id AND g.user_id IS NULL
       AND g.status = 'approved' AND g.role = '${role}'))`;
const COLUMNS = `s.session_id, s.name, s.user_id, u.display_name, s.public,
  c.system_name, c.languages, c.hours, c.about, c.player_spots, c.spectator_spots,
  ${taken("player")} AS players, ${taken("spectator")} AS spectators`;
const like = (text: string) => "%" + text.replace(/[\\%_]/g, "\\$&") + "%";

export const createFinderRepository = (db: Db) => ({
  async card(sessionId: string): Promise<TableCardRow | null> {
    return (await db.row<TableCardRow>(
      `SELECT ${COLUMNS} FROM sessions s JOIN users u ON u.user_id = s.user_id
         LEFT JOIN session_cards c ON c.session_id = s.session_id WHERE s.session_id = ?`, [sessionId])) ?? null;
  },
  async save(sessionId: string, c: TableCardSave) {
    await db.run(
      `INSERT INTO session_cards (session_id, system_name, languages, hours, about, player_spots, spectator_spots) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE system_name = VALUES(system_name), languages = VALUES(languages), hours = VALUES(hours),
         about = VALUES(about), player_spots = VALUES(player_spots), spectator_spots = VALUES(spectator_spots)`,
      [sessionId, c.system, c.languages, c.hours, c.about, c.playerSpots, c.spectatorSpots]);
  },
  async setPublic(sessionId: string, on: boolean) {
    await db.run("UPDATE sessions SET public = ? WHERE session_id = ?", [on ? 1 : 0, sessionId]);
  },

  /** Public tables with spots of that kind still free, newest cards first; never one the viewer is at, was banned from,
   *  or whose owner blocked them. */
  async search({ viewer, spots, system, language }: Search): Promise<TableCardRow[]> {
    const where = [`c.${spots} > ${taken(spots === "player_spots" ? "player" : "spectator")}`], args: unknown[] = [];
    if (system) { where.push("c.system_name LIKE ?"); args.push(like(system)); }
    if (language) { where.push("FIND_IN_SET(?, c.languages)"); args.push(language); }
    return db.rows<TableCardRow>(
      `SELECT ${COLUMNS} FROM sessions s JOIN session_cards c ON c.session_id = s.session_id JOIN users u ON u.user_id = s.user_id
        WHERE s.public = 1 AND u.banned_at IS NULL AND s.user_id <> ? AND ${where.join(" AND ")}
          AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.user_id = s.user_id AND b.blocked_id = ?)
          AND NOT EXISTS (SELECT 1 FROM session_invites i WHERE i.session_id = s.session_id AND i.user_id = ? AND i.status IN ('accepted','banned'))
        ORDER BY c.updated_at DESC LIMIT 300`, [viewer, ...args, viewer, viewer]);
  },

  /** The tables this user runs (owner or admin), to edit their cards. */
  async managed(userId: number): Promise<{ session_id: string; name: string; public: number }[]> {
    return db.rows(
      `SELECT s.session_id, s.name, s.public FROM sessions s
        WHERE s.user_id = ? OR EXISTS (SELECT 1 FROM session_invites i WHERE i.session_id = s.session_id AND i.user_id = ?
                                        AND i.status = 'accepted' AND i.role = 'admin')
        ORDER BY s.name`, [userId, userId]);
  },
});
export type FinderRepository = ReturnType<typeof createFinderRepository>;
