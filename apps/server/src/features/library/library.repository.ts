// library.repository.ts — the files people keep in their library (the bytes stay in their cloud account, or at a link).
import type { Crop } from "@criticaltable/shared";
import type { Db } from "../../core/db";
import type { Page } from "../../core/clean";
import type { StoredFile } from "../../core/files";

/** What a JSON file is made as, when the page that saved it said so: a character sheet (the sheet workshop's shelf lists these). */
export type JsonKind = "sheet" | "system" | "bestiary";
export type LibraryItem = StoredFile & { id: number; type: string; title: string | null; extension: string | null; takenDown: boolean; /** removed from the library while something still uses it */ hidden: boolean; jsonKind: JsonKind | null };
export type NewItem = Omit<LibraryItem, "id" | "takenDown" | "hidden" | "jsonKind"> & { shareRule: string; asPicture: boolean; crop: Crop; jsonKind?: JsonKind | null };

const toItem = (r: any): LibraryItem => ({
  id: r.asset_id, owner: r.user_id, provider: r.provider, link: r.link,
  type: r.file_type, title: r.title, extension: r.file_extension, takenDown: !!r.taken_down_at, hidden: !!r.hidden_at, jsonKind: r.json_kind ?? null,
});

/** Not taken down by an admin, and its owner isn't banned: only such files are shown or passed on. */
const SHOWN = `a.taken_down_at IS NULL AND NOT EXISTS (SELECT 1 FROM users b WHERE b.user_id = a.user_id AND b.banned_at IS NOT NULL)`;

const ARE_FRIENDS = `EXISTS (SELECT 1 FROM friends f WHERE f.status = 'accepted'
  AND ((f.user_id = ? AND f.friend_id = a.user_id) OR (f.friend_id = ? AND f.user_id = a.user_id)))`;

/** Titles (or, without one, links) that hold `name`, whatever its case; `%` and `_` are taken as they are. */
const named = (name: string): { sql: string; args: string[] } => name
  ? { sql: " AND COALESCE(NULLIF(a.title, ''), a.link) LIKE ?", args: [`%${name.replace(/[\\%_]/g, "\\$&")}%`] }
  : { sql: "", args: [] };

/** The characters a file is a sheet, portrait or system of: its owner's by name, other people's only counted. Removing it takes their sheet away. */
const USES = `FROM user_characters c WHERE (c.portrait_asset = a.asset_id OR c.system_asset = a.asset_id
  OR EXISTS (SELECT 1 FROM character_files f WHERE f.character_id = c.character_id AND f.asset_id = a.asset_id))`;
const USED_MINE = `(SELECT GROUP_CONCAT(DISTINCT c.name ORDER BY c.name SEPARATOR ', ') ${USES} AND c.user_id = a.user_id)`;
const USED_OTHERS = `(SELECT COUNT(*) ${USES} AND c.user_id <> a.user_id)`;

/** The tables of the file's owner where its id is written: a picture, a token, a handout, a track, the system's files. */
const AT_TABLES = (() => {
  const says = (column: string) => ["lib", "asset"].flatMap(key => ["", " "].flatMap(gap => [",", "}"].map(end =>
    `${column} LIKE CONCAT('%"${key}":${gap}', a.asset_id, '${end}%')`))).join(" OR ");
  const from = (table: string, columns: string[]) => `EXISTS (SELECT 1 FROM ${table} t JOIN sessions s ON s.session_id = t.session_id
    WHERE (s.user_id = a.user_id OR EXISTS (SELECT 1 FROM session_invites i WHERE i.session_id = s.session_id AND i.user_id = a.user_id))
      AND (${columns.map(c => says(`t.${c}`)).join(" OR ")}))`;
  return [from("session_maps", ["tokens", "background", "pictures"]), from("session_scenes", ["settings"]), from("session_handouts", ["asset"]),
    from("session_tracks", ["asset"])].join(" OR ");
})();

/** How a list is ordered: by name, where the file is (Drive, OneDrive, a link), when it was added, or who sees it. */
export type Order = { by: "name" | "source" | "date" | "share"; desc: boolean };
export const ORDERS: Order["by"][] = ["date", "name", "source", "share"];
const SHOWN_NAME = "COALESCE(NULLIF(a.title, ''), a.link)";
/** The ORDER BY of `o`; ties keep the newest first. Only fixed words go into the SQL. */
const orderOf = (o: Order) => {
  const d = o.desc ? "DESC" : "ASC";
  const by = { name: `${SHOWN_NAME} ${d}`, source: `a.provider ${d}, ${SHOWN_NAME} ASC`,
    share: `FIELD(a.share_rule, 'all', 'friends', 'private') ${d}`, date: `a.created_at ${d}, a.asset_id ${d}` }[o.by];
  return `ORDER BY ${by}, a.created_at DESC, a.asset_id DESC`;
};
const NEWEST: Order = { by: "date", desc: true };

export const createLibraryRepository = (db: Db) => {
const shared = async (userId: number, where: string, whereArgs: unknown[], p: Page, name: string, o: Order): Promise<{ total: number; rows: any[] }> => {
  const n = named(name);
  const from = `FROM user_assets a JOIN users u ON u.user_id = a.user_id WHERE ${where} AND a.taken_down_at IS NULL AND a.hidden_at IS NULL AND u.banned_at IS NULL${n.sql}`;
  const args = [...whereArgs, ...n.args];
  const { total } = await db.row(`SELECT COUNT(*) AS total ${from}`, args);
  const rows = await db.rows(
    `SELECT a.asset_id, a.link, a.file_type, a.share_rule, a.title, a.provider, a.created_at, u.display_name, a.user_id = ? AS mine ${from}
      ${orderOf(o)} LIMIT ? OFFSET ?`, [userId, ...args, p.limit, p.offset]);
  return { total, rows: rows.map(r => ({ ...r, mine: !!r.mine })) };
};

return {
  async find(id: number): Promise<LibraryItem | null> {
    const r = await db.row(`SELECT a.* FROM user_assets a WHERE a.asset_id = ? AND ${SHOWN}`, [id]);
    return r ? toItem(r) : null;
  },

  /** An item `userId` may see: their own, a public one, or one a friend shares. */
  async visible(id: number, userId: number): Promise<LibraryItem | null> {
    const r = await db.row(
      `SELECT a.* FROM user_assets a
        WHERE a.asset_id = ? AND ${SHOWN} AND (a.user_id = ? OR a.share_rule = 'all' OR (a.share_rule = 'friends' AND ${ARE_FRIENDS})
              -- a table's model sheet, given to one of their own characters (of a bestiary they get one monster, not the file)
              OR EXISTS (SELECT 1 FROM character_files f JOIN user_characters c ON c.character_id = f.character_id
                          WHERE f.asset_id = a.asset_id AND f.part IS NULL AND c.user_id = ?))`,
      [id, userId, userId, userId, userId]);
    return r ? toItem(r) : null;
  },

  /** Of these, those on the public shelf of files made as `kind`: anyone may open them, while their owner shares them. */
  async onShelf(ids: number[], kind: JsonKind): Promise<Set<number>> {
    if (!ids.length) return new Set();
    return new Set((await db.rows(`SELECT a.asset_id FROM user_assets a WHERE a.asset_id IN (?) AND a.json_kind = ? AND a.share_rule = 'all' AND a.hidden_at IS NULL AND ${SHOWN}`,
      [ids, kind])).map((r: any) => r.asset_id));
  },

  /** Also one that was taken down, or removed while in use. */
  async findFile(userId: number, provider: string, link: string): Promise<LibraryItem | null> {
    const r = await db.row("SELECT * FROM user_assets WHERE user_id = ? AND provider = ? AND link = ?", [userId, provider, link]);
    return r ? toItem(r) : null;
  },

  /** The rows as the pages read them, newest first unless ordered; `name` narrows them to titles that hold it. */
  async ofUser(userId: number, p: Page, name = "", o: Order = NEWEST): Promise<{ total: number; rows: any[] }> {
    const n = named(name);
    const from = `FROM user_assets a WHERE a.user_id = ? AND a.taken_down_at IS NULL AND a.hidden_at IS NULL${n.sql}`;
    const args = [userId, ...n.args];
    const { total } = await db.row(`SELECT COUNT(*) AS total ${from}`, args);
    const rows = await db.rows(`SELECT a.*, ${USED_MINE} AS used_by, ${USED_OTHERS} AS used_others ${from}
      ${orderOf(o)} LIMIT ? OFFSET ?`, [...args, p.limit, p.offset]);
    return { total, rows: rows.map(r => ({ ...r, used_others: Number(r.used_others) })) };
  },

  /** What `userId`'s friends share (with them, or with everyone). */
  ofFriends: (userId: number, p: Page, name = "", o: Order = NEWEST) =>
    shared(userId, `a.share_rule IN ('friends','all') AND a.user_id <> ? AND ${ARE_FRIENDS}`, [userId, userId, userId], p, name, o),

  /** Everything made public, `userId`'s own too (`mine`); with `kind`, only the JSON files made as that (the sheet shelf). */
  ofEveryone: (userId: number, p: Page, name = "", o: Order = NEWEST, kind: JsonKind | null = null) =>
    shared(userId, kind ? "a.share_rule = 'all' AND a.json_kind = ?" : "a.share_rule = 'all'", kind ? [kind] : [], p, name, o),

  /** Adds an item; as your picture, it takes the place of the one before. */
  async add(item: NewItem): Promise<number> {
    return db.transaction(async tx => {
      if (item.asPicture) await tx.run("UPDATE user_assets SET is_user_token = 0 WHERE user_id = ?", [item.owner]);
      const r = await tx.run(
        `INSERT INTO user_assets (user_id, provider, link, file_type, share_rule, title, created_at, updated_at,
                                  is_user_token, file_extension, token_scale, token_x, token_y, json_kind)
         VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW(), ?, ?, ?, ?, ?, ?)`,
        [item.owner, item.provider, item.link, item.type, item.shareRule, item.title, item.asPicture ? 1 : 0,
         item.extension ?? "", item.crop.scale, item.crop.x, item.crop.y, item.type === "json" ? item.jsonKind ?? null : null]);
      return r.insertId;
    });
  },

  /** `userId`'s copy of the item `sourceId` (a cloud file copied into their own cloud), also one taken down. */
  async clonedOf(userId: number, sourceId: number): Promise<LibraryItem | null> {
    const r = await db.row("SELECT * FROM user_assets WHERE user_id = ? AND cloned_from = ?", [userId, sourceId]);
    return r ? toItem(r) : null;
  },

  /** Marks `id` (of `userId`) as copied from `sourceId`. */
  async markCloned(id: number, userId: number, sourceId: number): Promise<boolean> {
    return (await db.run("UPDATE user_assets SET cloned_from = ? WHERE asset_id = ? AND user_id = ? AND cloned_from IS NULL",
      [sourceId, id, userId])).affectedRows > 0;
  },

  /** Says what `userId`'s JSON file `id` is made as (only a JSON file's, and only its owner's). */
  async markKind(id: number, userId: number, kind: JsonKind): Promise<boolean> {
    return (await db.run("UPDATE user_assets SET json_kind = ? WHERE asset_id = ? AND user_id = ? AND file_type = 'json' AND taken_down_at IS NULL",
      [kind, id, userId])).affectedRows > 0;
  },

  /** What a character or a table uses is only hidden from the library: sheets and tables keep it. One taken down stays, as evidence. */
  async remove(id: number, userId: number): Promise<boolean> {
    const hid = await db.run(`UPDATE user_assets a SET a.hidden_at = NOW(), a.share_rule = 'private', a.is_user_token = 0
      WHERE a.asset_id = ? AND a.user_id = ? AND a.taken_down_at IS NULL AND a.hidden_at IS NULL AND (EXISTS (SELECT 1 ${USES}) OR ${AT_TABLES})`, [id, userId]);
    return hid.affectedRows > 0 || (await db.run("DELETE FROM user_assets WHERE asset_id = ? AND user_id = ? AND taken_down_at IS NULL AND hidden_at IS NULL", [id, userId])).affectedRows > 0;
  },
  /** Back in the library, as it's added again. */
  async unhide(id: number, userId: number, shareRule: string) {
    await db.run("UPDATE user_assets SET hidden_at = NULL, share_rule = ?, created_at = NOW() WHERE asset_id = ? AND user_id = ?", [shareRule, id, userId]);
  },

  async rename(id: number, userId: number, title: string): Promise<boolean> {
    return (await db.run("UPDATE user_assets SET title = ? WHERE asset_id = ? AND user_id = ? AND taken_down_at IS NULL AND hidden_at IS NULL",
      [title, id, userId])).affectedRows > 0;
  },

  async share(id: number, userId: number, rule: string): Promise<boolean> {
    return (await db.run("UPDATE user_assets SET share_rule = ? WHERE asset_id = ? AND user_id = ? AND taken_down_at IS NULL AND hidden_at IS NULL",
      [rule, id, userId])).affectedRows > 0;
  },

  // ---------------------------------------------------------------- the profile picture
  /** The row as the pages read it. */
  async picture(userId: number): Promise<any | null> {
    return (await db.row(
      `SELECT file_type, file_extension, provider, link, token_scale, token_x, token_y
         FROM user_assets WHERE user_id = ? AND is_user_token = 1 AND taken_down_at IS NULL LIMIT 1`, [userId])) ?? null;

  },
  async usePicture(id: number, userId: number, crop: Crop) {
    await db.transaction(async tx => {
      await tx.run("UPDATE user_assets SET is_user_token = 0 WHERE user_id = ?", [userId]);
      await tx.run(
        "UPDATE user_assets SET is_user_token = 1, token_scale = ?, token_x = ?, token_y = ? WHERE asset_id = ? AND user_id = ?",
        [crop.scale, crop.x, crop.y, id, userId]);
    });
  },
  async framePicture(userId: number, crop: Crop): Promise<boolean> {
    return (await db.run(
      "UPDATE user_assets SET token_scale = ?, token_x = ?, token_y = ? WHERE user_id = ? AND is_user_token = 1",
      [crop.scale, crop.x, crop.y, userId])).affectedRows > 0;
  },
  async clearPicture(userId: number) {
    await db.run("UPDATE user_assets SET is_user_token = 0 WHERE user_id = ?", [userId]);
  },
};
};
export type LibraryRepository = ReturnType<typeof createLibraryRepository>;
