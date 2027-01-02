// undo.repository.ts — the last changes at each table (session_logs, 055).
import { LOG_SIZE, type CellSpent, type Effect, type LogKind, type SheetChange, type Token } from "@criticaltable/shared";
import type { Db } from "../../core/db";

/** What a change moved of a token: only what it did. */
export type Part = Partial<Pick<Token, "x" | "y" | "res" | "sizeGave" | "sizeTook">> & { effects?: Effect[] };
/** One token's change; `sheet`: what of it went into its character sheet. */
export type Item = { map: string; token: string; name: string; was: Part; now: Part; sheet?: SheetChange };
export type LogData = {
  names: string[];
  what?: string;
  items: Item[];
  /** what an action took from a sheet with nothing rolled (ammo, charges) */
  spent?: CellSpent[];
  /** deleted tokens, whole; `init`: their place in the turn order, when they had one */
  gone?: { map: string; token: Token; init?: number | null }[];
  /** the deleted tokens' characters: kept while they may come back */
  characters?: number[];
};
export type LogRow = { id: number; at: string; who: string; kind: LogKind; done: boolean; message: number | null; data: LogData };

const parse = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);
const toRow = (r: any): LogRow => ({
  id: Number(r.log_id), at: new Date(r.created_at).toISOString(), who: r.who, kind: r.kind, done: !!r.done,
  message: r.message_id === null ? null : Number(r.message_id), data: parse(r.entry_data),
});

export const createUndoRepository = (db: Db) => ({
  /** Newest first. */
  async list(sessionId: string): Promise<LogRow[]> {
    return (await db.rows("SELECT * FROM session_logs WHERE session_id = ? ORDER BY log_id DESC LIMIT ?", [sessionId, LOG_SIZE])).map(toRow);
  },
  async add(sessionId: string, e: Pick<LogRow, "who" | "kind" | "message" | "data">): Promise<number> {
    const r = await db.run("INSERT INTO session_logs (session_id, who, kind, message_id, entry_data) VALUES (?, ?, ?, ?, ?)",
      [sessionId, e.who.slice(0, 120), e.kind, e.message, JSON.stringify(e.data)]);
    return Number(r.insertId);
  },
  async set(id: number, done: boolean, data: LogData) {
    await db.run("UPDATE session_logs SET done = ?, entry_data = ? WHERE log_id = ?", [done ? 1 : 0, JSON.stringify(data), id]);
  },
  remove: (id: number) => db.run("DELETE FROM session_logs WHERE log_id = ?", [id]),
  /** Leaves only the newest ones; returns the characters of those that went. */
  async trim(sessionId: string): Promise<number[]> {
    const old = (await db.rows("SELECT * FROM session_logs WHERE session_id = ? ORDER BY log_id DESC LIMIT 1000 OFFSET ?", [sessionId, LOG_SIZE])).map(toRow);
    for (const r of old) await db.run("DELETE FROM session_logs WHERE log_id = ?", [r.id]);
    return old.flatMap(r => r.data.characters ?? []);
  },
  /** The characters of a table's deleted tokens that may still come back. */
  async charactersOf(sessionId: string): Promise<number[]> {
    return (await db.rows("SELECT entry_data FROM session_logs WHERE session_id = ? AND kind = 'gone'", [sessionId])).flatMap(r => (parse(r.entry_data) as LogData).characters ?? []);
  },
  /** Which of these characters belong to a deleted token that may still come back, at any table. */
  async waiting(ids: number[]): Promise<Set<number>> {
    if (!ids.length) return new Set();
    const rows = await db.rows("SELECT entry_data FROM session_logs WHERE kind = 'gone' AND JSON_OVERLAPS(JSON_EXTRACT(entry_data, '$.characters'), CAST(? AS JSON))", [JSON.stringify(ids)]);
    const found = new Set(rows.flatMap(r => (parse(r.entry_data) as LogData).characters ?? []));
    return new Set(ids.filter(id => found.has(id)));
  },
});
export type UndoRepository = ReturnType<typeof createUndoRepository>;
