// moderation.repository.ts — reports of assets, takedowns, banned emails, the admins' log, and who gets the newsletter.
import type { Db } from "../../core/db";

/** What a report says, with what the asset was when it was reported. */
export type Report = {
  id: number; assetId: number | null; reason: string; details: string; status: "open" | "dismissed" | "actioned";
  createdAt: Date; handledAt: Date | null; ncmecReportId: string | null;
  reporterId: number | null; reporterName: string | null; reporterEmail: string | null;
  ownerId: number | null; ownerName: string; ownerEmail: string; ownerBanned: boolean;
  title: string | null; link: string; provider: string; type: string;
  takenDown: boolean; takenDownAt: Date | null; takedownReason: string | null;
  /** how many people reported that asset */
  reports: number;
};
/** The asset as it is now, to copy into a report. */
export type Reported = { id: number; ownerId: number; ownerName: string; ownerEmail: string; title: string | null; link: string; provider: string; type: string };
export type NewReport = { asset: Reported; reporterId: number; reason: string; details: string };
/** Another library item with the same file: `how` it came to be. */
export type Copy = { id: number; how: "copy" | "original" | "link"; title: string | null; type: string; provider: string; link: string;
  ownerId: number; ownerName: string; ownerEmail: string; shareRule: string; createdAt: Date; takenDown: boolean };
export type Ban = { email: string; reason: string; createdAt: Date; bannedBy: string | null };
export type Action = { at: Date; admin: string | null; action: string; target: string; note: string };

const REPORT = `
  SELECT r.report_id AS id, r.asset_id AS assetId, r.reason, r.details, r.status, r.created_at AS createdAt, r.handled_at AS handledAt,
         r.ncmec_report_id AS ncmecReportId,
         r.reporter_id AS reporterId, ru.display_name AS reporterName, ru.email AS reporterEmail,
         r.owner_id AS ownerId, r.owner_name AS ownerName, r.owner_email AS ownerEmail,
         (ou.banned_at IS NOT NULL OR EXISTS (SELECT 1 FROM banned_emails be WHERE be.email = r.owner_email)) AS ownerBanned,
         r.asset_title AS title, r.asset_link AS link, r.asset_provider AS provider, r.asset_type AS type,
         (a.taken_down_at IS NOT NULL) AS takenDown, a.taken_down_at AS takenDownAt, a.takedown_reason AS takedownReason,

         (SELECT COUNT(*) FROM asset_reports o WHERE o.asset_id = r.asset_id) AS reports
    FROM asset_reports r
    LEFT JOIN users ru ON ru.user_id = r.reporter_id
    LEFT JOIN users ou ON ou.user_id = r.owner_id
    LEFT JOIN user_assets a ON a.asset_id = r.asset_id`;
const toReport = (r: any): Report => ({ ...r, ownerBanned: !!r.ownerBanned, takenDown: !!r.takenDown, reports: Number(r.reports) });

export const createModerationRepository = (db: Db) => ({
  /** Only an admin who isn't banned. */
  async isAdmin(id: number): Promise<boolean> {
    return !!(await db.row("SELECT 1 AS yes FROM users WHERE user_id = ? AND is_admin = 1 AND banned_at IS NULL", [id]));
  },

  // ---------------------------------------------------------------- reports
  async reported(assetId: number): Promise<Reported | null> {
    return (await db.row<Reported>(
      `SELECT a.asset_id AS id, a.user_id AS ownerId, u.display_name AS ownerName, u.email AS ownerEmail,
              a.title, a.link, a.provider, a.file_type AS type
         FROM user_assets a JOIN users u ON u.user_id = a.user_id WHERE a.asset_id = ?`, [assetId])) ?? null;
  },
  /** False when they had reported it already. */
  async addReport({ asset: a, reporterId, reason, details }: NewReport): Promise<boolean> {
    const r = await db.run(
      `INSERT IGNORE INTO asset_reports (asset_id, owner_id, owner_email, owner_name, reporter_id, reason, details,
                                         asset_title, asset_link, asset_provider, asset_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [a.id, a.ownerId, a.ownerEmail, a.ownerName, reporterId, reason, details, a.title, a.link, a.provider, a.type]);
    return r.affectedRows > 0;
  },
  /** The open ones: children's safety first, then the oldest. Handled ones: the newest. */
  async reports(status: Report["status"], limit = 100): Promise<Report[]> {
    const order = status === "open" ? "(r.reason = 'child') DESC, r.created_at ASC" : "r.handled_at DESC";
    return (await db.rows(`${REPORT} WHERE r.status = ? ORDER BY ${order}, r.report_id LIMIT ?`, [status, limit])).map(toReport);
  },
  async report(id: number): Promise<Report | null> {
    const r = await db.row(`${REPORT} WHERE r.report_id = ?`, [id]);
    return r ? toReport(r) : null;
  },
  async handle(id: number, status: Report["status"], adminId: number) {
    await db.run("UPDATE asset_reports SET status = ?, handled_by = ?, handled_at = NOW() WHERE report_id = ?", [status, adminId, id]);
  },
  /** Every open report of that asset is dealt with. */
  async handleAsset(assetId: number, status: Report["status"], adminId: number) {
    await db.run("UPDATE asset_reports SET status = ?, handled_by = ?, handled_at = NOW() WHERE asset_id = ? AND status = 'open'",
      [status, adminId, assetId]);
  },
  async sentToNcmec(id: number, ncmecReportId: string) {
    await db.run("UPDATE asset_reports SET ncmec_report_id = ? WHERE report_id = ?", [ncmecReportId, id]);
  },

  // ---------------------------------------------------------------- takedowns
  /** Hidden from everyone, and no longer anyone's picture. */
  async takeDown(assetId: number, reason: string) {
    await db.run("UPDATE user_assets SET taken_down_at = NOW(), takedown_reason = ?, is_user_token = 0 WHERE asset_id = ?", [reason, assetId]);
  },
  async restore(assetId: number) {
    await db.run("UPDATE user_assets SET taken_down_at = NULL, takedown_reason = NULL WHERE asset_id = ?", [assetId]);
  },

  /** The other items with that file: copies made from it and from those, what it was copied from, and those behind the same link. */
  async copies(from: { id: number | null; provider: string; link: string }, limit = 500): Promise<Copy[]> {
    const found = new Map<number, Copy>(), columns = `a.asset_id AS id, a.title, a.file_type AS type, a.provider, a.link, a.share_rule AS shareRule, a.created_at AS createdAt,
      a.taken_down_at IS NOT NULL AS takenDown, a.cloned_from AS clonedFrom, u.user_id AS ownerId, u.display_name AS ownerName, u.email AS ownerEmail`;
    const table = "user_assets a JOIN users u ON u.user_id = a.user_id";
    const add = (rows: any[], how: (r: any) => Copy["how"]) => rows.flatMap(({ clonedFrom, ...r }) => {
      if (r.id === from.id || found.has(r.id) || found.size >= limit) return [];
      found.set(r.id, { ...r, takenDown: !!r.takenDown, how: how({ clonedFrom, ...r }) });
      return [r.id as number];
    });
    let next = from.id ? [from.id] : [];
    if (from.provider === "link") next.push(...add(await db.rows(`SELECT ${columns} FROM ${table} WHERE a.provider = 'link' AND a.link = ? LIMIT ?`, [from.link, limit + 1]), () => "link"));
    while (next.length && found.size < limit) {
      const rows = await db.rows(`SELECT ${columns} FROM ${table} WHERE a.cloned_from IN (?) OR a.asset_id IN (SELECT c.cloned_from FROM user_assets c WHERE c.asset_id IN (?)) LIMIT ?`,
        [next, next, limit + next.length]);
      const of = new Set(next);
      next = add(rows, r => (of.has(r.clonedFrom) ? "copy" : "original"));
    }
    return [...found.values()].sort((a, b) => a.id - b.id);
  },

  // ---------------------------------------------------------------- bans
  /** The account with that email, if any, and how often its logins were ended by now. */
  async ban(email: string, reason: string, adminId: number): Promise<{ id: number; times: number } | null> {
    return db.transaction(async tx => {
      await tx.run("INSERT INTO banned_emails (email, reason, banned_by) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE reason = VALUES(reason)",
        [email, reason, adminId]);
      await tx.run("UPDATE users SET banned_at = COALESCE(banned_at, NOW()), logins_ended = logins_ended + 1 WHERE email = ?", [email]);
      return (await tx.row("SELECT user_id AS id, logins_ended AS times FROM users WHERE email = ?", [email])) ?? null;
    });
  },
  /** False when that email wasn't banned. */
  async unban(email: string): Promise<boolean> {
    return db.transaction(async tx => {
      const had = (await tx.run("DELETE FROM banned_emails WHERE email = ?", [email])).affectedRows > 0;
      await tx.run("UPDATE users SET banned_at = NULL WHERE email = ?", [email]);
      return had;
    });
  },
  async bans(): Promise<Ban[]> {
    return db.rows(
      `SELECT b.email, b.reason, b.created_at AS createdAt, u.display_name AS bannedBy
         FROM banned_emails b LEFT JOIN users u ON u.user_id = b.banned_by ORDER BY b.created_at DESC LIMIT 500`);
  },
  async emailOf(id: number): Promise<string | null> {
    return (await db.row("SELECT email FROM users WHERE user_id = ?", [id]))?.email ?? null;
  },

  // ---------------------------------------------------------------- the log and the newsletter
  async log(adminId: number, action: string, target: string, note = "") {
    await db.run("INSERT INTO admin_actions (admin_id, action, target, note) VALUES (?, ?, ?, ?)",
      [adminId, action, target.slice(0, 255), note.slice(0, 500)]);
  },
  async actions(limit = 200): Promise<Action[]> {
    return db.rows(
      `SELECT x.created_at AS at, u.display_name AS admin, x.action, x.target, x.note
         FROM admin_actions x LEFT JOIN users u ON u.user_id = x.admin_id ORDER BY x.action_id DESC LIMIT ?`, [limit]);
  },
  /** With a language, only those who use the site in it (English for those who never chose). */
  async subscribers(language: string | null = null): Promise<string[]> {
    const rows = language
      ? await db.rows("SELECT email FROM users WHERE newsletter = 1 AND banned_at IS NULL AND COALESCE(language, 'en') = ?", [language])
      : await db.rows("SELECT email FROM users WHERE newsletter = 1 AND banned_at IS NULL");
    return rows.map(r => r.email);
  },
});
export type ModerationRepository = ReturnType<typeof createModerationRepository>;
