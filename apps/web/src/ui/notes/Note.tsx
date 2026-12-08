// Note.tsx — one note: its author writes (it saves itself), the others read.
import { useEffect, useRef, useState } from "react";
import { LIMITS, canRemoveNote, type Note, type NoteChanges } from "@criticaltable/shared";
import { ActionButton } from "../ActionButton";
import { useSaving } from "../useSaving";
import { dayOf } from "./Notes";
import type { Notes } from "./useNotes";
import { t } from "../../i18n/i18n";

type Props = { note: Note; notes: Notes; onBack: () => void };

export function NoteEditor({ note, notes, onBack }: Props) {
  const [title, setTitle] = useState(note.title), [text, setText] = useState(note.text);
  const saving = useSaving<NoteChanges>((c, leaving) => notes.change(note.id, c, leaving));
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!note.title && !note.text) first.current!.focus(); }, []);
  const back = () => {
    if (title.trim() || text.trim()) void saving.now();
    else { saving.forget(); void notes.remove(note.id).catch(() => { /* it stays, empty */ }); }
    onBack();
  };
  const share = note.shared ? t("notes.stopSharingOnlyYou") : t("notes.shareWithTable");

  return (
    <article className="note">
      <div className="notes-bar">
        <button type="button" className="drawer-back" aria-label={t("notes.back")} onClick={back}>‹</button>
        <span className="note-said" role="status">{saving.said}</span>
        <ActionButton className="note-eye" title={share} aria-label={share} aria-pressed={note.shared}
                      act={async () => { await saving.now(); await notes.change(note.id, { shared: !note.shared }); }}><i className={note.shared ? "eye" : "eye shut"} /></ActionButton>
        <ActionButton className="red-button btn-compact" confirm={{ question: t("notes.deleteNote"), yes: t("common.delete") }}
                      act={async () => { saving.forget(); await notes.remove(note.id); onBack(); }}>{t("common.delete")}</ActionButton>
      </div>
      <input ref={first} className="session-input-text note-title" maxLength={LIMITS.noteTitle} placeholder={t("common.title")} aria-label={t("common.title")} value={title}
             onChange={e => { setTitle(e.target.value); saving.later({ title: e.target.value }); }} onBlur={() => void saving.now()} />
      <textarea className="session-input-text note-text" maxLength={LIMITS.noteText} aria-label={t("notes.note")} value={text}
                onChange={e => { setText(e.target.value); saving.later({ text: e.target.value }); }} onBlur={() => void saving.now()} />
      <small>{dayOf(note.at)}</small>
    </article>
  );
}

export function NoteView({ note, notes, role, me, onBack }: Props & { role: string; me: string }) {
  return (
    <article className="note">
      <div className="notes-bar">
        <button type="button" className="drawer-back" aria-label={t("notes.back")} onClick={onBack}>‹</button>
        <span className="note-said">{note.name} · {dayOf(note.at)}</span>
        {canRemoveNote(role, me, note) && (
          <ActionButton className="red-button btn-compact" confirm={{ question: t("notes.deleteNote"), yes: t("common.delete") }}
                        act={async () => { await notes.remove(note.id); onBack(); }}>{t("common.delete")}</ActionButton>
        )}
      </div>
      <h4 className="note-title">{note.title || t("common.untitled")}</h4>
      <p className="note-read">{note.text}</p>
    </article>
  );
}
