// cloud.repository.ts — the cloud accounts people linked.
import type { Db } from "../../core/db";
import type { CloudTokens } from "./providers";

export type LinkedAccount = { access: string; refresh: string | null; expiresAt: Date };

export const createCloudRepository = (db: Db) => ({
  async find(userId: number, provider: string): Promise<LinkedAccount | null> {
    const r = await db.row(
      "SELECT access_token, refresh_token, expires_at FROM user_authorizations WHERE user_id = ? AND provider = ?", [userId, provider]);
    return r ? { access: r.access_token, refresh: r.refresh_token, expiresAt: new Date(r.expires_at) } : null;
  },

  /** Without a new refresh token, the one we have stays. */
  async save(userId: number, provider: string, t: CloudTokens) {
    await db.run(
      `INSERT INTO user_authorizations (user_id, provider, access_token, refresh_token, expires_at)
       VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))
       ON DUPLICATE KEY UPDATE access_token = VALUES(access_token),
         refresh_token = COALESCE(VALUES(refresh_token), refresh_token),
         expires_at = VALUES(expires_at), updated_at = NOW()`,
      [userId, provider, t.access, t.refresh ?? null, Math.floor(t.expiresInSec)]);
  },

  async remove(userId: number, provider: string) {
    await db.run("DELETE FROM user_authorizations WHERE user_id = ? AND provider = ?", [userId, provider]);
  },
});
export type CloudRepository = ReturnType<typeof createCloudRepository>;
