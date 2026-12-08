// music.repository.ts — the music of each session (session_tracks), and what's playing (session_music).
import type { AssetMeta, Repeat, Track } from "@criticaltable/shared";
import type { Db } from "../../core/db";

/** What's playing, as it's kept: it was at `from` (seconds) when it was `at` (ms). */
export type KeptMusic = { track: number | null; playing: boolean; from: number; at: number; repeat: Repeat; volume: number };

const parse = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v ?? null);

export const createMusicRepository = (db: Db) => ({
  /** In their order. */
  async tracks(sessionId: string): Promise<Track[]> {
    const rows = await db.rows("SELECT track_id, title, seconds, asset FROM session_tracks WHERE session_id = ? ORDER BY sort_order, track_id", [sessionId]);
    return rows.map((r: any) => ({ id: r.track_id, title: r.title, seconds: r.seconds, asset: parse(r.asset) }));
  },

  /** As the last one. */
  async add(sessionId: string, t: Omit<Track, "id">): Promise<number> {
    const last = await db.row("SELECT MAX(sort_order) AS n FROM session_tracks WHERE session_id = ?", [sessionId]);
    return (await db.run("INSERT INTO session_tracks (session_id, title, seconds, asset, sort_order) VALUES (?, ?, ?, ?, ?)",
      [sessionId, t.title, t.seconds, JSON.stringify(t.asset), Number(last?.n ?? 0) + 1])).insertId;
  },
  async rename(id: number, title: string) { await db.run("UPDATE session_tracks SET title = ? WHERE track_id = ?", [title, id]); },
  async setAsset(id: number, asset: AssetMeta) { await db.run("UPDATE session_tracks SET asset = ? WHERE track_id = ?", [JSON.stringify(asset), id]); },
  async order(ids: number[]) {
    for (const [i, id] of ids.entries()) await db.run("UPDATE session_tracks SET sort_order = ? WHERE track_id = ?", [i + 1, id]);
  },
  async remove(id: number) { await db.run("DELETE FROM session_tracks WHERE track_id = ?", [id]); },

  async state(sessionId: string): Promise<KeptMusic | null> {
    return parse((await db.row("SELECT state FROM session_music WHERE session_id = ?", [sessionId]))?.state);
  },
  async save(sessionId: string, state: KeptMusic) {
    const json = JSON.stringify(state);
    await db.run("INSERT INTO session_music (session_id, state) VALUES (?, ?) ON DUPLICATE KEY UPDATE state = ?", [sessionId, json, json]);
  },
});
export type MusicRepository = ReturnType<typeof createMusicRepository>;
