// notes.repository.ts — the notes of each session (session_notes).
import type { Note, NoteChanges } from "@criticaltable/shared";
import type { Db } from "../../core/db";

const SELECT = "SELECT note_id, author_key, author_name, title, body, shared, created_at FROM session_notes";
const toNote = (r: any): Note => ({
  id: r.note_id, author: r.author_key, name: r.author_name, title: r.title, text: r.body, shared: !!r.shared,
  at: new Date(r.created_at).toISOString(),
});

export const createNoteRepository = (db: Db) => ({
  /** Theirs and the shared ones, newest first. */
  async readable(sessionId: string, author: string): Promise<Note[]> {
    return (await db.rows(`${SELECT} WHERE session_id = ? AND (author_key = ? OR shared = 1) ORDER BY note_id DESC`, [sessionId, author])).map(toNote);
  },

  async find(sessionId: string, id: number): Promise<Note | null> {
    const r = await db.row(`${SELECT} WHERE session_id = ? AND note_id = ?`, [sessionId, id]);
    return r ? toNote(r) : null;
  },

  async count(sessionId: string, author: string): Promise<number> {
    return (await db.row("SELECT COUNT(*) AS n FROM session_notes WHERE session_id = ? AND author_key = ?", [sessionId, author])).n;
  },

  async add(sessionId: string, author: string, name: string): Promise<number> {
    return (await db.run("INSERT INTO session_notes (session_id, author_key, author_name, title, body) VALUES (?, ?, ?, '', '')",
      [sessionId, author, name])).insertId;
  },

  async change(id: number, c: NoteChanges) {
    const set = { ...(c.title !== undefined ? { title: c.title } : {}), ...(c.text !== undefined ? { body: c.text } : {}),
      ...(c.shared !== undefined ? { shared: c.shared ? 1 : 0 } : {}) };
    if (Object.keys(set).length) await db.run("UPDATE session_notes SET ? WHERE note_id = ?", [set, id]);
  },

  async remove(id: number) { await db.run("DELETE FROM session_notes WHERE note_id = ?", [id]); },
});
export type NoteRepository = ReturnType<typeof createNoteRepository>;
