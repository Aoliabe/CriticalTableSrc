// characters.repository.ts — characters and their files in the database.
import { randomUUID } from "crypto";
import type { CharacterFile, CharacterSystem, Crop, Marks, SheetShadow, SheetValue, SheetValues } from "@criticaltable/shared";
import type { Db } from "../../core/db";
import type { StoredFile } from "../../core/files";

/** A character by itself, without its files. */
export type CharacterRow = {
  id: number; owner: number; name: string; portrait: number | null; portraitCrop: Crop; publicSheet: boolean; forToken: boolean;
  system: CharacterSystem | null; favorite: boolean; played: string | null;
};
/** A character's file, and which monster of it when it's a bestiary. */
export type SheetFile = StoredFile & { part: string | null; partId: string | null };
export type SheetVersion = { id: number; asset: number; draft: boolean; created: string; updated: string };
export type CharacterChanges = Partial<Pick<CharacterRow, "name" | "portrait" | "portraitCrop" | "publicSheet" | "system">>;

const SELECT = `SELECT c.character_id, c.user_id, c.name, c.portrait_asset, c.portrait_scale, c.portrait_x, c.portrait_y, c.public_sheet, c.for_token,
    COALESCE(c.favorite, c.on_card) AS favorite, c.played_at,
    c.system_asset, a.title AS system_title, c.system_session, s.name AS table_name
  FROM user_characters c LEFT JOIN user_assets a ON a.asset_id = c.system_asset LEFT JOIN sessions s ON s.session_id = c.system_session`;

const toCharacter = (r: any): CharacterRow => ({
  id: r.character_id, owner: r.user_id, name: r.name, portrait: r.portrait_asset,
  portraitCrop: { scale: Number(r.portrait_scale) || 1, x: Number(r.portrait_x) || 0, y: Number(r.portrait_y) || 0 },
  publicSheet: !!r.public_sheet, forToken: !!r.for_token, favorite: !!r.favorite, played: r.played_at ?? null,
  system: r.system_asset ? { asset: r.system_asset, title: r.system_title ?? "" } : r.system_session ? { session: r.system_session, title: r.table_name ?? "" } : null,
});

/** The columns each change is written to. */
const COLUMNS: { [K in keyof CharacterChanges]-?: (v: NonNullable<CharacterChanges[K]> | null) => Record<string, unknown> } = {
  name: v => ({ name: v }),
  portrait: v => ({ portrait_asset: v }),
  portraitCrop: v => ({ portrait_scale: v!.scale, portrait_x: v!.x, portrait_y: v!.y }),
  publicSheet: v => ({ public_sheet: v ? 1 : 0 }),
  system: v => ({ system_asset: v && "asset" in v ? v.asset : null, system_session: v && "session" in v ? v.session : null }),
};

export const createCharacterRepository = (db: Db) => ({
  async ofUser(userId: number): Promise<CharacterRow[]> {
    return (await db.rows(`${SELECT} WHERE c.user_id = ? ORDER BY c.name`, [userId])).map(toCharacter);
  },

  async find(id: number): Promise<CharacterRow | null> {
    const r = await db.row(`${SELECT} WHERE c.character_id = ?`, [id]);
    return r ? toCharacter(r) : null;
  },

  /** Their own, or those made for tokens. */
  async count(userId: number, forToken: boolean): Promise<number> {
    return (await db.row("SELECT COUNT(*) AS n FROM user_characters WHERE user_id = ? AND for_token = ?", [userId, forToken ? 1 : 0])).n;
  },

  async create(userId: number, c: { name: string; portrait: number | null; publicSheet: boolean; forToken: boolean; system: CharacterSystem | null }): Promise<number> {
    const r = await db.run("INSERT INTO user_characters (user_id, name, portrait_asset, public_sheet, for_token, system_asset, system_session) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [userId, c.name, c.portrait, c.publicSheet ? 1 : 0, c.forToken ? 1 : 0, ...Object.values(COLUMNS.system(c.system))]);
    return r.insertId;
  },

  async update(id: number, changes: CharacterChanges) {
    const set: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(changes)) Object.assign(set, (COLUMNS as any)[k](v));
    const columns = Object.keys(set);
    if (columns.length)
      await db.run(`UPDATE user_characters SET ${columns.map(c => `${c} = ?`).join(", ")} WHERE character_id = ?`,
        [...Object.values(set), id]);
  },

  /** Off, one that isn't on the player card goes back to "not chosen": put on the card later, it counts again. */
  async setFavorite(id: number, on: boolean) {
    await db.run("UPDATE user_characters SET favorite = IF(?, 1, IF(on_card, 0, NULL)) WHERE character_id = ?", [on ? 1 : 0, id]);
  },
  /** Of these characters, `userId`'s are being played now. */
  async played(userId: number, ids: number[]) {
    if (ids.length) await db.run("UPDATE user_characters SET played_at = NOW() WHERE user_id = ? AND character_id IN (?)", [userId, ids]);
  },

  /** Sheets copied into these characters go with them (one taken down stays, as evidence). */
  async removeCopies(ids: number[], assetId?: number) {
    await db.run(`DELETE a FROM user_assets a JOIN character_files f ON f.asset_id = a.asset_id
        JOIN user_characters c ON c.character_id = f.character_id AND c.user_id = a.user_id
      WHERE a.provider = 'copy' AND a.taken_down_at IS NULL AND f.character_id IN (?)${assetId ? " AND a.asset_id = ?" : ""}`, assetId ? [ids, assetId] : [ids]);
  },
  /** A sheet of the character's own (058): a hidden file of its owner's, with its text here. */
  async attachCopy(id: number, owner: number, title: string, sheet: string): Promise<number> {
    return db.transaction(async tx => {
      const { insertId } = await tx.run(
        `INSERT INTO user_assets (user_id, provider, link, file_type, share_rule, title, created_at, updated_at, is_user_token, file_extension, json_kind, hidden_at)
         VALUES (?, 'copy', ?, 'json', 'private', ?, NOW(), NOW(), 0, 'json', 'sheet', NOW())`, [owner, randomUUID(), title]);
      await tx.run("INSERT INTO asset_sheets (asset_id, sheet) VALUES (?, ?)", [insertId, sheet]);
      await tx.run("INSERT INTO character_files (character_id, asset_id) VALUES (?, ?)", [id, insertId]);
      return insertId;
    });
  },
  /** The text of a copied sheet, by its link. */
  async copiedSheet(owner: number, link: string): Promise<string | null> {
    return (await db.row(`SELECT t.sheet FROM asset_sheets t JOIN user_assets a ON a.asset_id = t.asset_id
      WHERE a.provider = 'copy' AND a.user_id = ? AND a.link = ?`, [owner, link]))?.sheet ?? null;
  },

  async remove(id: number) { await db.run("DELETE FROM user_characters WHERE character_id = ?", [id]); },

  /** Of these characters, those made for tokens. */
  async madeForTokens(ids: number[]): Promise<number[]> {
    if (!ids.length) return [];
    return (await db.rows("SELECT character_id FROM user_characters WHERE for_token = 1 AND character_id IN (?)", [ids])).map((r: any) => r.character_id);
  },
  /** Every one made for a token over a day ago. */
  async oldForTokens(): Promise<number[]> {
    return (await db.rows("SELECT character_id FROM user_characters WHERE for_token = 1 AND created_at < NOW() - INTERVAL 1 DAY")).map((r: any) => r.character_id);
  },
  async removeForTokens(ids: number[]) { await db.run("DELETE FROM user_characters WHERE for_token = 1 AND character_id IN (?)", [ids]); },
  /** An ordinary character from now on. */
  async keep(id: number) { await db.run("UPDATE user_characters SET for_token = 0 WHERE character_id = ? AND for_token = 1", [id]); },

  /** The files of several characters, by character. */
  async files(ids: number[]): Promise<Map<number, CharacterFile[]>> {
    const by = new Map<number, CharacterFile[]>(ids.map(id => [id, []]));
    if (!ids.length) return by;
    const rows = await db.rows(
      `SELECT f.character_id, f.part, f.part_id, a.asset_id, a.title, a.file_type, a.provider FROM character_files f
         JOIN user_assets a ON a.asset_id = f.asset_id
        WHERE f.character_id IN (?) ORDER BY f.added_at`, [ids]);
    for (const r of rows) by.get(r.character_id)!.push({ id: r.asset_id, title: r.part ?? r.title, type: r.file_type, ...(r.provider === "copy" ? { copy: true as const } : {}), ...(r.part ? { part: r.part } : {}), ...(r.part_id ? { partId: r.part_id } : {}) });
    return by;
  },

  /** Where to fetch a file of this character from; `part`: which monster of it. */
  async storedFile(id: number, assetId: number): Promise<SheetFile | null> {
    return (await db.row<SheetFile>(
      `SELECT a.user_id AS owner, a.provider, a.link, f.part, f.part_id AS partId FROM character_files f JOIN user_assets a ON a.asset_id = f.asset_id
        WHERE f.character_id = ? AND f.asset_id = ? AND a.taken_down_at IS NULL`, [id, assetId])) ?? null;
  },

  async attach(id: number, assetId: number, part: string | null = null, partId: string | null = null) {
    await db.run("INSERT IGNORE INTO character_files (character_id, asset_id, part, part_id) VALUES (?, ?, ?, ?)", [id, assetId, part, part ? partId : null]);
  },
  // ---------------------------------------------------------------- corrections of a sheet's model
  /** A person's own, or a table's. */
  async marks(of: { user?: number; session?: string }, model: string): Promise<Marks> {
    const r = of.user
      ? await db.row("SELECT marks FROM sheet_marks WHERE user_id = ? AND model = ?", [of.user, model])
      : await db.row("SELECT marks FROM sheet_marks WHERE session_id = ? AND model = ?", [of.session, model]);
    return typeof r?.marks === "string" ? JSON.parse(r.marks) : r?.marks ?? {};
  },
  async saveMarks(of: { user?: number; session?: string }, model: string, marks: Marks) {
    await db.run("INSERT INTO sheet_marks (user_id, session_id, model, marks) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE marks = VALUES(marks)",
      [of.user ?? null, of.user ? null : of.session, model, JSON.stringify(marks)]);
  },

  // ---------------------------------------------------------------- what's typed in a sheet
  async sheetValues(id: number, assetId: number): Promise<SheetValues> {
    const r = await db.row("SELECT field_values FROM character_sheet_values WHERE character_id = ? AND asset_id = ?", [id, assetId]);
    return typeof r?.field_values === "string" ? JSON.parse(r.field_values) : r?.field_values ?? {};
  },
  /** Field by field (null removes one): two people typing in other fields don't undo each other. */
  async changeSheetValues(id: number, assetId: number, change: Record<string, SheetValue | null>) {
    const json = JSON.stringify(change);
    await db.run(`INSERT INTO character_sheet_values (character_id, asset_id, field_values) VALUES (?, ?, JSON_MERGE_PATCH('{}', ?))
      ON DUPLICATE KEY UPDATE field_values = JSON_MERGE_PATCH(field_values, ?)`, [id, assetId, json, json]);
  },

  async clearSheetValues(id: number, assetId: number) {
    await db.run("DELETE FROM character_sheet_values WHERE character_id = ? AND asset_id = ?", [id, assetId]);
  },
  /** What a table's converter made of the file (051). */
  async shadow(id: number, assetId: number): Promise<SheetShadow | null> {
    const r = await db.row("SELECT sheet, made_by FROM character_sheet_shadows WHERE character_id = ? AND asset_id = ?", [id, assetId]);
    return r ? { sheet: r.sheet, by: r.made_by } : null;
  },
  async keepShadow(id: number, assetId: number, s: SheetShadow) {
    await db.run(`INSERT INTO character_sheet_shadows (character_id, asset_id, sheet, made_by) VALUES (?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE sheet = VALUES(sheet), made_by = VALUES(made_by)`, [id, assetId, s.sheet, s.by]);
  },
  /** How much what an account's sheets keep here takes: what's typed, its versions, what converters made, copied sheets. */
  async bytesOf(userId: number): Promise<number> {
    const of = (table: string) => `(SELECT COALESCE(SUM(t.bytes), 0) FROM ${table} t JOIN user_characters c ON c.character_id = t.character_id WHERE c.user_id = ?)`;
    const copies = "(SELECT COALESCE(SUM(t.bytes), 0) FROM asset_sheets t JOIN user_assets a ON a.asset_id = t.asset_id WHERE a.user_id = ?)";
    return Number((await db.row(`SELECT ${[...["character_sheet_values", "character_sheet_versions", "character_sheet_shadows"].map(of), copies].join(" + ")} AS n`, [userId, userId, userId, userId])).n);
  },
  /** The characters whose sheet has this file. */
  async charactersWith(assetId: number): Promise<number[]> {
    return (await db.rows("SELECT character_id FROM character_files WHERE asset_id = ?", [assetId])).map((r: any) => r.character_id);
  },

  // ---------------------------------------------------------------- tables that control sheet changes (032)
  async controlled(sessionId: string): Promise<boolean> {
    return !!(await db.row("SELECT control_sheets FROM sessions WHERE session_id = ?", [sessionId]))?.control_sheets;
  },
  async setControlled(sessionId: string, on: boolean) {
    await db.run("UPDATE sessions SET control_sheets = ? WHERE session_id = ?", [on ? 1 : 0, sessionId]);
  },
  /** Which of these tables control sheet changes. */
  async controlledOf(sessionIds: string[]): Promise<string[]> {
    if (!sessionIds.length) return [];
    return (await db.rows("SELECT session_id FROM sessions WHERE control_sheets = 1 AND session_id IN (?)", [sessionIds])).map((r: any) => r.session_id);
  },
  /** The versions of what's typed in a character's files, oldest first. */
  async versions(id: number, assetId?: number): Promise<SheetVersion[]> {
    const rows = await db.rows(
      `SELECT version_id, asset_id, draft, created_at, updated_at FROM character_sheet_versions
        WHERE character_id = ?${assetId ? " AND asset_id = ?" : ""} ORDER BY version_id`, assetId ? [id, assetId] : [id]);
    return rows.map((r: any) => ({ id: r.version_id, asset: r.asset_id, draft: !!r.draft, created: r.created_at, updated: r.updated_at }));
  },
  async version(versionId: number): Promise<{ id: number; character: number; asset: number; draft: boolean; values: SheetValues } | null> {
    const r = await db.row("SELECT version_id, character_id, asset_id, draft, field_values FROM character_sheet_versions WHERE version_id = ?", [versionId]);
    return r ? { id: r.version_id, character: r.character_id, asset: r.asset_id, draft: !!r.draft,
                 values: typeof r.field_values === "string" ? JSON.parse(r.field_values) : r.field_values ?? {} } : null;
  },
  async addVersion(id: number, assetId: number, values: SheetValues, draft: boolean): Promise<number> {
    return (await db.run("INSERT INTO character_sheet_versions (character_id, asset_id, field_values, draft) VALUES (?, ?, ?, ?)",
      [id, assetId, JSON.stringify(values), draft ? 1 : 0])).insertId;
  },
  async setVersion(versionId: number, values: SheetValues) {
    await db.run("UPDATE character_sheet_versions SET field_values = ? WHERE version_id = ?", [JSON.stringify(values), versionId]);
  },
  async changeVersion(versionId: number, change: Record<string, SheetValue | null>) {
    await db.run("UPDATE character_sheet_versions SET field_values = JSON_MERGE_PATCH(field_values, ?) WHERE version_id = ?", [JSON.stringify(change), versionId]);
  },
  async sealVersion(versionId: number) { await db.run("UPDATE character_sheet_versions SET draft = 0 WHERE version_id = ?", [versionId]); },
  /** The file and version a table uses for this character, if it picked one. */
  async choice(sessionId: string, id: number): Promise<{ asset: number; version: number | null } | null> {
    const r = await db.row("SELECT asset_id, version_id FROM session_sheet_choices WHERE session_id = ? AND character_id = ?", [sessionId, id]);
    return r ? { asset: r.asset_id, version: r.version_id } : null;
  },
  async choose(sessionId: string, id: number, assetId: number, versionId: number | null, by: number) {
    await db.run(`INSERT INTO session_sheet_choices (session_id, character_id, asset_id, version_id, chosen_by) VALUES (?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE asset_id = VALUES(asset_id), version_id = VALUES(version_id), chosen_by = VALUES(chosen_by)`,
      [sessionId, id, assetId, versionId, by]);
  },
  /** The tables that picked this file of the character. */
  async choosing(id: number, assetId: number): Promise<string[]> {
    return (await db.rows("SELECT session_id FROM session_sheet_choices WHERE character_id = ? AND asset_id = ?", [id, assetId])).map((r: any) => r.session_id);
  },
  /** Those tables pick none of the character's files again (they show them all). */
  async unchoose(sessionIds: string[], id: number) {
    if (sessionIds.length) await db.run("DELETE FROM session_sheet_choices WHERE character_id = ? AND session_id IN (?)", [id, sessionIds]);
  },
  /** Where the character's picture is kept. */
  async portraitFile(id: number): Promise<StoredFile | null> {
    return (await db.row<StoredFile>(
      `SELECT a.user_id AS owner, a.provider, a.link FROM user_characters c JOIN user_assets a ON a.asset_id = c.portrait_asset
        WHERE c.character_id = ? AND a.taken_down_at IS NULL`, [id])) ?? null;
  },

  async detach(id: number, assetId: number) {
    await db.run("DELETE FROM character_files WHERE character_id = ? AND asset_id = ?", [id, assetId]);
  },
});
export type CharacterRepository = ReturnType<typeof createCharacterRepository>;
