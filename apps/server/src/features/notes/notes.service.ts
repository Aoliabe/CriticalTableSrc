// notes.service.ts — notes of a session. Only their author writes them; until shared, nobody else reads them.
import {
  LIMITS, canEditNote, canReadNote, canRemoveNote, canWriteNotes, personKey, type Identity, type Note, type NoteChanges, type NoteList, type TableMode,
} from "@criticaltable/shared";
import { idOf, oneLine } from "../../core/clean";
import { forbidden, invalid, notFound } from "../../core/errors";
import type { Live } from "../../core/live";
import type { Access } from "../sessions/access";
import { LIGHT_REFUSAL } from "../sessions/lightGuard";
import type { NoteRepository } from "./notes.repository";

export type NoteNeeds = {
  repo: NoteRepository;
  access: Access;
  live: Live;
  people: { nameOf(userId: number): Promise<string | null> };
  /** light tables have no notes */
  mode: (sessionId: string) => Promise<TableMode | null>;
};

/** Text as it was typed, without control characters. */
const clean = (v: unknown) => String(v).replace(/\r\n/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").slice(0, LIMITS.noteText);

function changesIn(raw: any): NoteChanges {
  const c: NoteChanges = {};
  if (typeof raw?.title === "string") c.title = oneLine(raw.title, LIMITS.noteTitle);
  if (typeof raw?.text === "string") c.text = clean(raw.text);
  if (typeof raw?.shared === "boolean") c.shared = raw.shared;
  return c;
}

export function createNoteService({ repo, access, live, people, mode }: NoteNeeds) {
  const noNotesOnLight = async (sessionId: string) => { if (await mode(sessionId) === "light") throw forbidden(LIGHT_REFUSAL); };
  /** A note they may read; any other doesn't exist for them. */
  async function find(sessionId: string, who: Identity, noteId: unknown) {
    const role = await access.belongs(sessionId, who), me = personKey(who), id = idOf(noteId);
    const note = id && await repo.find(sessionId, id);
    if (!note || !canReadNote(me, note)) throw notFound("That note is gone");
    return { note, role, me };
  }
  /** Tells the table; the author's own list doesn't need it. */
  const show = (sessionId: string, note: Note) => live.toTable(sessionId).emit("note:shown", note);
  const gone = (sessionId: string, note: Note) => live.toTable(sessionId).emit("note:gone", { id: note.id, author: note.author });

  return {
    async list(sessionId: string, who: Identity): Promise<NoteList> {
      const role = await access.belongs(sessionId, who), me = personKey(who);
      return { notes: await repo.readable(sessionId, me), me, role };
    },

    /** A new, empty one. */
    async add(sessionId: string, who: Identity): Promise<Note> {
      const role = await access.belongs(sessionId, who), me = personKey(who);
      if (!canWriteNotes(role)) throw forbidden("Spectators only read");
      await noNotesOnLight(sessionId);
      if (await repo.count(sessionId, me) >= LIMITS.notes) throw invalid("That's a lot of notes: delete some first");
      const name = who.userId ? await people.nameOf(who.userId) : who.guest?.name;
      return (await repo.find(sessionId, await repo.add(sessionId, me, name || "Someone")))!;
    },

    async change(sessionId: string, who: Identity, noteId: unknown, raw: unknown): Promise<Note> {
      const { note, role, me } = await find(sessionId, who, noteId);
      if (!canEditNote(role, me, note)) throw forbidden("Only its author can change a note");
      await noNotesOnLight(sessionId);
      const changes = changesIn(raw), now = { ...note, ...changes };
      await repo.change(note.id, changes);
      if (now.shared) show(sessionId, now);
      else if (note.shared) gone(sessionId, now);
      return now;
    },

    async remove(sessionId: string, who: Identity, noteId: unknown) {
      const { note, role, me } = await find(sessionId, who, noteId);
      if (!canRemoveNote(role, me, note)) throw forbidden("You can't delete that note");
      await repo.remove(note.id);
      if (note.shared) live.toTable(sessionId).emit("note:gone", { id: note.id });
    },
  };
}
export type NoteService = ReturnType<typeof createNoteService>;
