// channel.repository.ts — the Discord channel of each table.
import { cleanDiscordSettings, type DiscordSettings } from "@criticaltable/shared";
import type { Db } from "../../core/db";
import type { Hook } from "./webhooks";

export type Channel = Hook & { settings: DiscordSettings };

export const createChannelRepository = (db: Db) => ({
  async find(sessionId: string): Promise<Channel | null> {
    const r = await db.row("SELECT * FROM session_discord WHERE session_id = ?", [sessionId]);
    return r ? {
      id: r.webhook_id, token: r.webhook_token, guild: r.guild_id, channel: r.channel_id,
      settings: cleanDiscordSettings(typeof r.settings === "string" ? JSON.parse(r.settings) : r.settings),
    } : null;
  },
  async save(sessionId: string, c: Channel, by: number) {
    await db.run(
      `INSERT INTO session_discord (session_id, webhook_id, webhook_token, guild_id, channel_id, settings, connected_by) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE webhook_id = VALUES(webhook_id), webhook_token = VALUES(webhook_token), guild_id = VALUES(guild_id),
         channel_id = VALUES(channel_id), settings = VALUES(settings), connected_by = VALUES(connected_by)`,
      [sessionId, c.id, c.token, c.guild, c.channel, JSON.stringify(c.settings), by]);
  },
  async choose(sessionId: string, s: DiscordSettings) {
    await db.run("UPDATE session_discord SET settings = ? WHERE session_id = ?", [JSON.stringify(s), sessionId]);
  },
  /** Only if it's still that one. */
  async remove(sessionId: string, webhookId: string) {
    await db.run("DELETE FROM session_discord WHERE session_id = ? AND webhook_id = ?", [sessionId, webhookId]);
  },
});
export type ChannelRepository = ReturnType<typeof createChannelRepository>;
