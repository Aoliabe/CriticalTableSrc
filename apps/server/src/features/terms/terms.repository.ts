// terms.repository.ts — the terms of service and the privacy policy (one row per version, `doc` says which; the newest is in
// force), who accepted the terms, and the news items shown in everyone's profile.
import type { Db } from "../../core/db";

export type Doc = "terms" | "privacy";
export type Terms = { version: number; text: string; updatedAt: Date };
export type NewsRow = { id: number; kind: string; on: Date; title: string | null; text: string | null; link: string | null };

export const createTermsRepository = (db: Db) => ({
  async current(doc: Doc = "terms"): Promise<Terms | null> {
    return (await db.row<Terms>(
      "SELECT terms_id AS version, body AS text, COALESCE(updated_at, created_at) AS updatedAt FROM site_terms WHERE doc = ? ORDER BY terms_id DESC LIMIT 1",
      [doc])) ?? null;
  },
  async accepted(userId: number): Promise<boolean> {
    return !!(await db.row("SELECT terms_accepted AS yes FROM users WHERE user_id = ?", [userId]))?.yes;
  },
  async accept(userId: number) {
    await db.run("UPDATE users SET terms_accepted = 1 WHERE user_id = ?", [userId]);
  },

  /** A new version, and a news item that says so. New terms: everyone has to accept them again. */
  async publish(text: string, adminId: number, doc: Doc = "terms"): Promise<number> {
    return db.transaction(async tx => {
      const version = (await tx.run("INSERT INTO site_terms (doc, body, created_by) VALUES (?, ?, ?)", [doc, text, adminId])).insertId;
      if (doc === "terms") await tx.run("UPDATE users SET terms_accepted = 0");
      await tx.run("INSERT INTO site_news (kind, ref_id) VALUES (?, ?)", [doc, version]);
      return version;
    });
  },
  /** A small fix of the version in force: nobody is asked again, no news. */
  async correct(version: number, text: string) {
    await db.run("UPDATE site_terms SET body = ?, updated_at = NOW() WHERE terms_id = ?", [text, version]);
  },

  async news(limit = 50): Promise<NewsRow[]> {
    return db.rows("SELECT news_id AS id, kind, created_at AS `on`, title, body AS text, link FROM site_news ORDER BY news_id DESC LIMIT ?", [limit]);
  },
  /** A news item written on the admin page. */
  async post(title: string, text: string, link: string | null, adminId: number): Promise<number> {
    return (await db.run("INSERT INTO site_news (kind, title, body, link, created_by) VALUES ('post', ?, ?, ?, ?)", [title, text, link, adminId])).insertId;
  },
  async unpost(id: number): Promise<boolean> {
    return (await db.run("DELETE FROM site_news WHERE news_id = ? AND kind = 'post'", [id])).affectedRows > 0;
  },
});
export type TermsRepository = ReturnType<typeof createTermsRepository>;
