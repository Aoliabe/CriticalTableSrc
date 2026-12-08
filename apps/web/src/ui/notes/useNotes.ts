// useNotes.ts — the notes of a session someone may read: loaded once, then kept up to date.
import { useEffect } from "react";
import type { Note, NoteChanges, NoteList } from "@criticaltable/shared";
import { api } from "../../shared/api";
import { useLoad } from "../useLoad";

/** Tells what others share, and what's gone; returns how to stop. For pages that hear from the table. */
export type LiveNotes = (shown: (n: Note) => void, gone: (d: { id: number; author?: string }) => void) => () => void;

const url = (sessionId: string, id?: number) => `/api/session-notes/${sessionId}${id === undefined ? "" : `/${id}`}`;

/** `role`: loaded again when it changes. */
export function useNotes(sessionId: string, live?: LiveNotes, role?: string) {
  const { data, setData, error } = useLoad(() => api.get<NoteList>(url(sessionId)), [sessionId, role]);
  const edit = (change: (notes: Note[]) => Note[]) => setData(d => d && { ...d, notes: change(d.notes) });
  const put = (n: Note) => edit(notes => (notes.some(x => x.id === n.id) ? notes.map(x => (x.id === n.id ? n : x))
    : [n, ...notes].sort((a, b) => b.id - a.id)));
  const drop = (id: number) => edit(notes => notes.filter(n => n.id !== id));
  useEffect(() => live?.(put, ({ id, author }) => setData(d => (d && author !== d.me ? { ...d, notes: d.notes.filter(n => n.id !== id) } : d))),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- put only uses setData
    [live]);

  return {
    /** null until the first answer */
    list: data, error,
    async add() {
      const { note } = await api.post<{ note: Note }>(url(sessionId));
      put(note);
      return note;
    },
    /** `leaving`: the page is closing, but it must still get there. */
    async change(id: number, changes: NoteChanges, leaving = false) {
      put((await api.patch<{ note: Note }>(url(sessionId, id), changes, leaving)).note);
    },
    async remove(id: number) {
      await api.delete(url(sessionId, id));
      drop(id);
    },
  };
}
export type Notes = ReturnType<typeof useNotes>;
