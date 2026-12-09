// Notes.tsx — the notes of a session: the list, and the one that's open. The same at the table and in the profile.
import { useState } from "react";
import handoutIcon from "../../../assets/handoutIcon.png";
import { canEditNote, canWriteNotes, type Handout, type Note } from "@criticaltable/shared";
import { ActionButton } from "../ActionButton";
import { NoteEditor, NoteView } from "./Note";
import { useNotes, type LiveNotes } from "./useNotes";
import { t } from "../../i18n/i18n";

const SHOWS = ["All", "Mine", "Shared", "Handouts"] as const;
type Show = (typeof SHOWS)[number];

export const dayOf = (iso: string) => new Date(iso).toLocaleDateString([], { dateStyle: "medium" });
const firstLine = (n: Note) => n.title || n.text.trim().split("\n")[0]!.slice(0, 80) || t("common.untitled");

/** handoutsOnly: a light table, which has no notes */
type Props = { sessionId: string; live?: LiveNotes; role?: string; handouts: Handout[]; onHandout: (h: Handout) => void; handoutsOnly?: boolean };

export function NotesOf({ sessionId, live, role, handouts, onHandout, handoutsOnly }: Props) {
  const notes = useNotes(sessionId, live, role);
  const [open, setOpen] = useState<number | null>(null);
  const [show, setShow] = useState<Show>("All");
  const [search, setSearch] = useState("");
  const { list, error } = notes;
  if (!list) return error ? <p role="alert">{error.message}</p> : null;

  const note = list.notes.find(n => n.id === open);
  const back = () => setOpen(null);
  if (note) return canEditNote(list.role, list.me, note)
    ? <NoteEditor key={note.id} note={note} notes={notes} onBack={back} />
    : <NoteView note={note} notes={notes} role={list.role} me={list.me} onBack={back} />;

  const q = search.trim().toLowerCase();
  const writes = canWriteNotes(list.role) && !handoutsOnly;
  const shows = handoutsOnly ? [] : SHOWS.filter(s => (s === "Handouts" ? handouts.length > 0 : writes || (s === "All" && handouts.length > 0)));
  const given = show === "All" || show === "Handouts" ? handouts.filter(h => !q || `${h.title}\n${h.text}`.toLowerCase().includes(q)) : [];
  const found = show === "Handouts" || handoutsOnly ? [] : list.notes.filter(n => (show === "All" || (show === "Mine" ? n.author === list.me : n.shared))
    && (!q || `${n.title}\n${n.text}\n${n.name}`.toLowerCase().includes(q)));
  return (
    <div className="notes">
      <div className="notes-bar">
        <input type="search" className="session-input-text" placeholder={t("notes.search")} aria-label={t("notes.searchNotes")} value={search} onChange={e => setSearch(e.target.value)} />
        {writes && <ActionButton className="gold-button btn-compact" act={async () => setOpen((await notes.add()).id)}>{t("notes.newNote")}</ActionButton>}
      </div>
      {shows.length > 1 && (
        <div className="notes-shows" role="group" aria-label={t("notes.whichNotes")}>
          {shows.map(s => <button key={s} type="button" aria-pressed={s === show} className={s === show ? "active" : ""} onClick={() => setShow(s)}>{t(`notes.show.${s}`)}</button>)}
        </div>
      )}
      <ul className="notes-list">
        {given.map(h => (
          <li key={`h${h.id}`}>
            <button type="button" className="note-row" onClick={() => onHandout(h)}>
              <strong>{h.title || t("notes.handout")}</strong><img className="note-icon" src={handoutIcon} alt="" />
              {h.text.trim() && <span className="note-peek">{h.text.trim().slice(0, 160)}</span>}
            </button>
          </li>
        ))}
        {found.map(n => (
          <li key={n.id}>
            <button type="button" className="note-row" onClick={() => setOpen(n.id)}>
              <strong>{firstLine(n)}</strong>
              {n.author === list.me && <i className={n.shared ? "eye" : "eye shut"} title={n.shared ? t("notes.sharedWithTable") : t("notes.onlyYouSee")} />}
              <small>{[n.author !== list.me && n.name, dayOf(n.at)].filter(Boolean).join(" · ")}</small>
              {n.title && n.text.trim() && <span className="note-peek">{n.text.trim().slice(0, 160)}</span>}
            </button>
          </li>
        ))}
      </ul>
      {!found.length && !given.length && <p className="notes-empty">{list.notes.length || handouts.length ? t("common.nothingMatches") : t("notes.noNotesYet")}</p>}
    </div>
  );
}
