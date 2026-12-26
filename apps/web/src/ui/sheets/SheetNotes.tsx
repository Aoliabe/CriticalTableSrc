// SheetNotes.tsx — a character sheet's notes: as long a text as one wants about the character (where what's on the sheet came from,
// where it's heading), written where it's read. The same at the tables, in the profile and in the workshop. Not a player's own
// notes at a table: those stay with the player when the character goes.
import { useEffect, useRef, useState, type HTMLAttributes } from "react";
import { SHEET_NOTES } from "../../shared/sheet/json";
import { t as tr } from "../../i18n/i18n";

/** What's typed is kept after this pause (ms), and on leaving the text. */
const PAUSE = 1500;

/** `put`: keeps what's typed; without it the notes are only read. */
export function SheetNotes({ value, drawn, put }: { value: string; drawn?: HTMLAttributes<HTMLElement>; put?: (v: string) => void }) {
  const [text, setText] = useState(value);
  const typing = useRef(false), last = useRef({ text, value, put });
  last.current = { text, value, put };
  useEffect(() => { if (!typing.current) setText(value); }, [value]);      // not over what's being typed
  const keep = () => { const l = last.current; if (l.text.trim() !== l.value.trim()) l.put?.(l.text.trim()); };
  useEffect(() => { if (!typing.current) return; const wait = setTimeout(keep, PAUSE); return () => clearTimeout(wait); }, [text]);
  useEffect(() => () => { if (typing.current) keep(); }, []);               // closed while writing
  return (
    <section {...(drawn ?? { className: "json-section" })}>
      <h3>{tr("sheets.notes")}</h3>
      {put
        ? <textarea className="json-in-place json-notes-edit" aria-label={tr("sheets.notes")} placeholder={tr("sheets.notesHint")} value={text} maxLength={SHEET_NOTES}
                    onFocus={() => { typing.current = true; }} onChange={e => setText(e.target.value)} onBlur={() => { typing.current = false; keep(); }} />
        : <p className="json-notes">{value}</p>}
    </section>
  );
}
