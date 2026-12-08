// chat.repository.ts — the messages of each session (session_messages).
import { LIMITS, type ChatMessage } from "@criticaltable/shared";
import type { Db } from "../../core/db";

const parse = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);

const toMessage = (r: any): ChatMessage => ({
  id: Number(r.message_id), author: r.author_key, name: r.author_name, kind: r.kind,
  body: r.body, result: parse(r.result), mentions: parse(r.mentions) ?? [], ...(r.is_private ? { private: true } : {}),
  at: new Date(r.created_at).toISOString(),
});

export const createChatRepository = (db: Db) => ({
  /** The last messages, oldest first; with the private ones or not. */
  async last(sessionId: string, count: number, withPrivate: boolean): Promise<ChatMessage[]> {
    return (await db.rows(
      `SELECT * FROM (SELECT * FROM session_messages WHERE session_id = ?${withPrivate ? "" : " AND is_private = 0"} ORDER BY message_id DESC LIMIT ?) m
       ORDER BY message_id`, [sessionId, count])).map(toMessage);
  },

  async add(sessionId: string, m: Omit<ChatMessage, "id" | "at">): Promise<number> {
    const r = await db.run(
      "INSERT INTO session_messages (session_id, author_key, author_name, kind, body, result, mentions, is_private) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [sessionId, m.author, m.name.slice(0, 100), m.kind, m.body.slice(0, LIMITS.chatText),
        m.result === null ? null : JSON.stringify(m.result), m.mentions.length ? JSON.stringify(m.mentions) : null, m.private ? 1 : 0]);
    return Number(r.insertId);
  },

  async one(sessionId: string, id: number): Promise<ChatMessage | null> {
    const [r] = await db.rows("SELECT * FROM session_messages WHERE session_id = ? AND message_id = ?", [sessionId, id]);
    return r ? toMessage(r) : null;
  },

  /** A roll's result changed (applied, undone). */
  async setResult(sessionId: string, id: number, result: ChatMessage["result"]) {
    await db.run("UPDATE session_messages SET result = ? WHERE session_id = ? AND message_id = ?", [JSON.stringify(result), sessionId, id]);
  },

  /** One message of that session; whether it was there. */
  async remove(sessionId: string, id: number): Promise<boolean> {
    return (await db.run("DELETE FROM session_messages WHERE session_id = ? AND message_id = ?", [sessionId, id])).affectedRows > 0;
  },

  /** Deletes messages older than `days`, in small batches so it never locks the table for long. */
  async removeOlderThan(days: number): Promise<number> {
    const BATCH = 5000;
    for (let removed = 0; ;) {
      const { affectedRows } = await db.run(
        "DELETE FROM session_messages WHERE created_at < NOW() - INTERVAL ? DAY LIMIT ?", [days, BATCH]);
      removed += affectedRows;
      if (affectedRows < BATCH) return removed;
    }
  },
});
export type ChatRepository = ReturnType<typeof createChatRepository>;
