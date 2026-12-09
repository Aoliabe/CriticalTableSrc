// tutorial.repository.ts — the tutorial's template table (site_settings), and each person's copy of it (sessions.tutorial_of / tutorial_for).
import type { Db } from "../../core/db";

/** Who plays a copy: an account, or a guest (no account; known by their cookie). */
export type TutorialPlayer = { userId: number } | { guest: { id: string; name: string } };
export type ResourceRow = { resource_id: number; name: string; color: string; kind: string; targetable: number; pinned: number; to_sheet: number; sort_order: number };

export const createTutorialRepository = (db: Db) => ({
  async setting(name: string): Promise<string | null> {
    return (await db.row("SELECT value FROM site_settings WHERE name = ?", [name]))?.value ?? null;
  },
  async setSetting(name: string, value: string | null) {
    if (value === null) await db.run("DELETE FROM site_settings WHERE name = ?", [name]);
    else await db.run("INSERT INTO site_settings (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [name, value]);
  },

  /** The site's files in that account's library (the tutorial library). */
  async siteFiles(userId: number): Promise<{ id: number; title: string; type: string; file: string }[]> {
    return (await db.rows(`SELECT asset_id, title, file_type, link FROM user_assets
      WHERE user_id = ? AND provider = 'site' AND taken_down_at IS NULL ORDER BY title`, [userId]))
      .map(r => ({ id: r.asset_id, title: r.title || r.link, type: r.file_type, file: r.link }));
  },

  /** A table that isn't anyone's copy, with its owner. */
  async table(id: string): Promise<{ session_id: string; name: string; user_id: number; tutorial_for: number | null } | null> {
    return (await db.row("SELECT session_id, name, user_id, tutorial_for FROM sessions WHERE session_id = ?", [id])) ?? null;
  },

  /** Their copies, newest first. */
  /** (a guest's copy is the tutorial account's own: not one of its copies) */
  async copiesOf(userId: number): Promise<string[]> {
    return (await db.rows("SELECT session_id FROM sessions WHERE tutorial_for = ? AND user_id <> tutorial_for ORDER BY created_at DESC", [userId])).map(r => r.session_id);
  },

  /** The copy a guest plays, if it's still there. */
  async copyOfGuest(guestId: string): Promise<string | null> {
    return (await db.row(
      `SELECT s.session_id FROM session_join_requests r JOIN sessions s ON s.session_id = r.session_id
        WHERE r.request_id = ? AND r.user_id IS NULL AND r.status = 'approved' AND s.tutorial_for IS NOT NULL`, [guestId]))?.session_id ?? null;
  },

  async countCopies(): Promise<number> {
    return Number((await db.row("SELECT COUNT(*) AS n FROM sessions WHERE tutorial_for IS NOT NULL"))?.n ?? 0);
  },

  /** Copies nobody has touched (the table or its maps) for that many days. */
  async staleCopies(days: number): Promise<string[]> {
    return (await db.rows(
      `SELECT s.session_id FROM sessions s LEFT JOIN session_maps m ON m.session_id = s.session_id
        WHERE s.tutorial_for IS NOT NULL
        GROUP BY s.session_id, s.updated_at, s.created_at
       HAVING GREATEST(COALESCE(s.updated_at, s.created_at), COALESCE(MAX(m.updated_at), s.created_at)) < NOW() - INTERVAL ? DAY`, [days])).map(r => r.session_id);
  },

  /** A copy of a character for `ownerId` (a guest's ready-made one): its name, picture, sheets and what's written in them. */
  async copyCharacter(id: number, ownerId: number): Promise<number | null> {
    const { insertId, affectedRows } = await db.run(
      `INSERT INTO user_characters (user_id, name, portrait_asset, portrait_scale, portrait_x, portrait_y, public_sheet)
       SELECT ?, name, portrait_asset, portrait_scale, portrait_x, portrait_y, public_sheet FROM user_characters WHERE character_id = ?`, [ownerId, id]);
    if (!affectedRows) return null;
    await db.run("INSERT INTO character_files (character_id, asset_id) SELECT ?, asset_id FROM character_files WHERE character_id = ?", [insertId, id]);
    await db.run("INSERT INTO character_sheet_values (character_id, asset_id, field_values) SELECT ?, asset_id, field_values FROM character_sheet_values WHERE character_id = ?", [insertId, id]);
    return insertId;
  },

  /** A new character of `ownerId`'s with one sheet file (a guest's pick from the tutorial library). */
  async makeCharacter(ownerId: number, name: string, assetId: number): Promise<number> {
    const { insertId } = await db.run("INSERT INTO user_characters (user_id, name) VALUES (?, ?)", [ownerId, name]);
    await db.run("INSERT INTO character_files (character_id, asset_id) VALUES (?, ?)", [insertId, assetId]);
    return insertId;
  },

  /** Those of the tutorial account's characters (a guest's ready-made ones, gone with their copy). */
  async removeCharacters(ids: number[], ownerId: number) {
    if (ids.length) await db.run(`DELETE FROM user_characters WHERE user_id = ? AND character_id IN (${ids.map(() => "?").join(",")})`, [ownerId, ...ids]);
  },

  async removeCopy(id: string) {
    await db.run("DELETE FROM sessions WHERE session_id = ? AND tutorial_for IS NOT NULL", [id]);
  },

  /** The new table's own rows: the session, its player, resources, handouts, music tracks, shared notes and sheet marks.
   *  The maps are written by the scene repository. Returns the new resource ids by the template's. */
  async copyRows(from: string, to: string, ownerId: number, player: TutorialPlayer): Promise<Map<number, number>> {
    // a guest's copy is the tutorial account's own (tutorial_for), so the week's cleanup finds it; the guest plays it by an approved request
    const forId = "userId" in player ? player.userId : ownerId;
    await db.run(
      `INSERT INTO sessions (session_id, name, user_id, system_id, description, control_sheets, public, mode, tutorial_of, tutorial_for)
       SELECT ?, name, ?, system_id, description, control_sheets, 0, mode, session_id, ? FROM sessions WHERE session_id = ?`, [to, ownerId, forId, from]);
    if ("userId" in player)
      await db.run("INSERT INTO session_invites (user_id, session_id, role, status) VALUES (?, ?, 'player', 'accepted')", [player.userId, to]);
    else
      await db.run("INSERT INTO session_join_requests (request_id, session_id, guest_name, status, role) VALUES (?, ?, ?, 'approved', 'player')",
        [player.guest.id, to, player.guest.name]);
    const ids = new Map<number, number>();
    for (const r of await db.rows<ResourceRow>("SELECT * FROM session_resource_types WHERE session_id = ? ORDER BY sort_order, resource_id", [from])) {
      const { insertId } = await db.run(
        "INSERT INTO session_resource_types (session_id, name, color, kind, targetable, pinned, to_sheet, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [to, r.name, r.color, r.kind, r.targetable, r.pinned, r.to_sheet, r.sort_order]);
      ids.set(r.resource_id, insertId);
    }
    await db.run("INSERT INTO session_handouts (session_id, title, body, asset, shown_to) SELECT ?, title, body, asset, shown_to FROM session_handouts WHERE session_id = ? ORDER BY handout_id", [to, from]);
    await db.run("INSERT INTO session_tracks (session_id, title, seconds, asset, sort_order) SELECT ?, title, seconds, asset, sort_order FROM session_tracks WHERE session_id = ? ORDER BY track_id", [to, from]);
    await db.run("INSERT INTO session_notes (session_id, author_key, author_name, title, body, shared) SELECT ?, author_key, author_name, title, body, shared FROM session_notes WHERE session_id = ? AND shared = 1 ORDER BY note_id", [to, from]);
    await db.run("INSERT INTO sheet_marks (session_id, model, marks) SELECT ?, model, marks FROM sheet_marks WHERE session_id = ?", [to, from]);
    return ids;
  },
});
export type TutorialRepository = ReturnType<typeof createTutorialRepository>;
