// cards.repository.ts — public player cards, the characters on them, and who's related to whom (for who may see one).
import type { Crop } from "@criticaltable/shared";
import type { Db } from "../../core/db";
import type { StoredFile } from "../../core/files";

export type CardRow = {
  user_id: number; display_name: string; created_at: string; language: string | null;
  bio: string | null; i_am: string | null; languages: string | null; systems: string | null; hours: string | null;
  looking: number | null; seen_by: string | null;
};
export type CardCharacterRow = { id: number; name: string; onCard: boolean; note: string; portraitType: string | null; crop: Crop };
export type CardSave = { bio: string; iAm: string | null; languages: string; systems: string; hours: string; looking: boolean; seenBy: string };

/** The tables someone is at: as owner, or invited and accepted. */
const TABLES = `SELECT session_id FROM sessions WHERE user_id = ?
  UNION SELECT session_id FROM session_invites WHERE user_id = ? AND status = 'accepted'`;

export const createCardRepository = (db: Db) => ({
  /** The account's part and the card's (null fields: no card saved yet). */
  async card(userId: number): Promise<CardRow | null> {
    return (await db.row<CardRow>(
      `SELECT u.user_id, u.display_name, u.created_at, u.language,
              c.bio, c.i_am, c.languages, c.systems, c.hours, c.looking, c.seen_by
         FROM users u LEFT JOIN player_cards c ON c.user_id = u.user_id
        WHERE u.user_id = ? AND u.banned_at IS NULL`, [userId])) ?? null;
  },

  async save(userId: number, c: CardSave) {
    await db.run(
      `INSERT INTO player_cards (user_id, bio, i_am, languages, systems, hours, looking, seen_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE bio = VALUES(bio), i_am = VALUES(i_am), languages = VALUES(languages), systems = VALUES(systems),
         hours = VALUES(hours), looking = VALUES(looking), seen_by = VALUES(seen_by)`,
      [userId, c.bio, c.iAm, c.languages, c.systems, c.hours, c.looking ? 1 : 0, c.seenBy]);
  },

  /** All of someone's characters (`onlyShown`: those on the card), with what their portrait is. */
  async characters(userId: number, onlyShown: boolean): Promise<CardCharacterRow[]> {
    const rows = await db.rows(
      `SELECT c.character_id, c.name, c.on_card, c.card_note, c.portrait_scale, c.portrait_x, c.portrait_y, a.file_type
         FROM user_characters c LEFT JOIN user_assets a ON a.asset_id = c.portrait_asset AND a.taken_down_at IS NULL
        WHERE c.user_id = ? AND c.for_token = 0 ${onlyShown ? "AND c.on_card = 1" : ""} ORDER BY c.name`, [userId]);
    return rows.map((r: any) => ({
      id: r.character_id, name: r.name, onCard: !!r.on_card, note: r.card_note ?? "", portraitType: r.file_type ?? null,
      crop: { scale: Number(r.portrait_scale) || 1, x: Number(r.portrait_x) || 0, y: Number(r.portrait_y) || 0 },
    }));
  },
  /** Puts these of the user's characters on the card, with their lines, and takes the others off. */
  async showCharacters(userId: number, shown: { id: number; note: string }[]) {
    await db.transaction(async tx => {
      await tx.run("UPDATE user_characters SET on_card = 0 WHERE user_id = ?", [userId]);
      for (const c of shown)
        await tx.run("UPDATE user_characters SET on_card = 1, card_note = ? WHERE character_id = ? AND user_id = ?", [c.note, c.id, userId]);
    });
  },

  /** The profile picture's file. */
  async pictureFile(userId: number): Promise<(StoredFile & { type: string; crop: Crop }) | null> {
    const r = await db.row(
      `SELECT provider, link, file_type, token_scale, token_x, token_y FROM user_assets
        WHERE user_id = ? AND is_user_token = 1 AND taken_down_at IS NULL LIMIT 1`, [userId]);
    return r ? { owner: userId, provider: r.provider, link: r.link, type: r.file_type,
                 crop: { scale: Number(r.token_scale) || 1, x: Number(r.token_x) || 0, y: Number(r.token_y) || 0 } } : null;
  },
  /** A character's portrait file; `onlyShown`: only while it's on the card. */
  async portraitFile(userId: number, characterId: number, onlyShown: boolean): Promise<StoredFile | null> {
    return (await db.row<StoredFile>(
      `SELECT a.user_id AS owner, a.provider, a.link FROM user_characters c JOIN user_assets a ON a.asset_id = c.portrait_asset
        WHERE c.character_id = ? AND c.user_id = ? ${onlyShown ? "AND c.on_card = 1" : ""} AND a.taken_down_at IS NULL`,
      [characterId, userId])) ?? null;
  },

  // ---------------------------------------------------------------- who's related to whom
  async blocks(by: number, whom: number): Promise<boolean> {
    return !!(await db.row("SELECT 1 FROM user_blocks WHERE user_id = ? AND blocked_id = ?", [by, whom]));
  },
  async areFriends(a: number, b: number): Promise<boolean> {
    return !!(await db.row(
      "SELECT 1 FROM friends WHERE status = 'accepted' AND ((user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?))",
      [a, b, b, a]));
  },
  /** At the same table, now. */
  async playTogether(a: number, b: number): Promise<boolean> {
    return !!(await db.row(`SELECT 1 FROM (${TABLES}) x JOIN (${TABLES}) y USING (session_id) LIMIT 1`, [a, a, b, b]));
  },
});
export type CardRepository = ReturnType<typeof createCardRepository>;
