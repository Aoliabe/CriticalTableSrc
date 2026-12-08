// accounts.repository.ts — people with an account, and their password reset links.
import type { Db } from "../../core/db";

/** `passwordHash` null: they only log in with Google or Discord. `bannedAt`: an admin banned them. */
export type Account = {
  id: number; email: string; displayName: string; passwordHash: string | null; googleId: string | null; discordId: string | null;
  bannedAt: Date | null; newsletter: boolean;
  /** accepted the terms of service in force */
  termsAccepted: boolean;
  /** the site's language they last used, if they chose one */
  language: string | null;
};
type NewAccount = Pick<Account, "email" | "displayName" | "passwordHash"> & Partial<Pick<Account, "googleId" | "discordId" | "termsAccepted">>;
const COLUMN = { googleId: "google_id", discordId: "discord_id" } as const;

const SELECT = `SELECT user_id AS id, email, display_name AS displayName, password AS passwordHash, google_id AS googleId, discord_id AS discordId,
  banned_at AS bannedAt, newsletter, terms_accepted AS termsAccepted, language FROM users`;
const toAccount = (r: any): Account | null => (r ? { ...r, newsletter: !!r.newsletter, termsAccepted: !!r.termsAccepted } : null);

export const createAccountRepository = (db: Db) => ({
  async find(id: number): Promise<Account | null> {
    return toAccount(await db.row(`${SELECT} WHERE user_id = ?`, [id]));
  },
  async findByEmail(email: string): Promise<Account | null> {
    return toAccount(await db.row(`${SELECT} WHERE email = ?`, [email]));
  },
  async findBy(field: keyof typeof COLUMN, id: string): Promise<Account | null> {
    return toAccount(await db.row(`${SELECT} WHERE ${COLUMN[field]} = ?`, [id]));
  },
  async findByName(displayName: string): Promise<Account | null> {
    return toAccount(await db.row(`${SELECT} WHERE display_name = ?`, [displayName]));
  },
  async nameOf(id: number): Promise<string | null> {
    return (await db.row("SELECT display_name FROM users WHERE user_id = ?", [id]))?.display_name ?? null;
  },

  async create(a: NewAccount): Promise<number> {
    const terms = a.termsAccepted || process.env.NODE_ENV !== "production";   // dev only: new test accounts skip the terms screen
    return (await db.run("INSERT INTO users (email, password, display_name, google_id, discord_id, terms_accepted) VALUES (?, ?, ?, ?, ?, ?)",
      [a.email, a.passwordHash, a.displayName, a.googleId ?? null, a.discordId ?? null, terms ? 1 : 0])).insertId;
  },

  async update(id: number, changes: Partial<Omit<Account, "id" | "bannedAt" | "termsAccepted">>) {
    const set = Object.entries({
      email: changes.email, password: changes.passwordHash, display_name: changes.displayName, google_id: changes.googleId, discord_id: changes.discordId,
      newsletter: changes.newsletter === undefined ? undefined : changes.newsletter ? 1 : 0, language: changes.language,
    })
      .filter(([, v]) => v !== undefined);
    if (set.length)
      await db.run(`UPDATE users SET ${set.map(([c]) => `${c} = ?`).join(", ")} WHERE user_id = ?`, [...set.map(([, v]) => v), id]);
  },

  /** A new password; how often their logins were ended by now. */
  async setPassword(id: number, hash: string): Promise<number> {
    await db.run("UPDATE users SET password = ?, logins_ended = logins_ended + 1 WHERE user_id = ?", [hash, id]);
    return (await db.row("SELECT logins_ended AS n FROM users WHERE user_id = ?", [id]))?.n ?? 0;
  },
  /** Banned from the admin page: it can't have an account again. */
  async isBannedEmail(email: string): Promise<boolean> {
    return !!(await db.row("SELECT 1 AS yes FROM banned_emails WHERE email = ?", [email.trim().toLowerCase()]));
  },
  async loginsEnded(): Promise<{ id: number; times: number }[]> {
    return db.rows("SELECT user_id AS id, logins_ended AS times FROM users WHERE logins_ended > 0");
  },

  // ---------------------------------------------------------------- password reset
  /** A new link; the ones not used yet stop working. */
  async createReset(userId: number, tokenHash: string) {
    await db.transaction(async tx => {
      await tx.run("DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL", [userId]);
      await tx.run(
        "INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 MINUTE))",
        [userId, tokenHash]);
    });
  },
  /** Uses a link, once: whose it is, or null when it doesn't work (any more). */
  async useReset(tokenHash: string): Promise<number | null> {
    const claim = await db.run(
      "UPDATE password_resets SET used_at = NOW() WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW()", [tokenHash]);
    if (!claim.affectedRows) return null;
    return (await db.row("SELECT user_id FROM password_resets WHERE token_hash = ?", [tokenHash]))?.user_id ?? null;
  },
});
export type AccountRepository = ReturnType<typeof createAccountRepository>;
