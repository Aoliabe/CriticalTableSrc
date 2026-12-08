// Notes of a session: each has one author, and only they read it until they share it with the table.
import { plays, runsTable, type Role } from "./roles";

export type Note = {
  id: number;
  /** "u:<userId>" or "g:<guestId>" */
  author: string;
  name: string;
  title: string;
  text: string;
  shared: boolean;
  /** ISO date it was begun */
  at: string;
};
export type NoteChanges = Partial<Pick<Note, "title" | "text" | "shared">>;
/** What someone may read, and who they are here. */
export type NoteList = { notes: Note[]; me: string; role: Role };

type AnyRole = string | null | undefined;
type Owned = Pick<Note, "author" | "shared">;
/** Spectators only read. */
export const canWriteNotes = plays;
export const canReadNote = (key: string, note: Owned) => note.shared || note.author === key;
export const canEditNote = (role: AnyRole, key: string, note: Owned) => plays(role) && note.author === key;
/** The author; a shared one also by who runs the table. */
export const canRemoveNote = (role: AnyRole, key: string, note: Owned) => note.author === key || (note.shared && runsTable(role));
