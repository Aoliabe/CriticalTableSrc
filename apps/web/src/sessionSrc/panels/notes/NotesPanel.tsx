// NotesPanel.tsx — the notes of this session, opened by the notebook below the swords.
import { useEffect, useMemo, useState } from "react";
import { isShown } from "@criticaltable/shared";
import notesIcon from "../../../../assets/notesIcon.png";
import { IconButton } from "../../../ui/IconButton";
import { NotesOf } from "../../../ui/notes/Notes";
import type { LiveNotes } from "../../../ui/notes/useNotes";
import { socket } from "../../network/sockets";
import { openHandout, openSide } from "../../store/tableStore";
import { useLight, useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

const live: LiveNotes = (shown, gone) => {
  socket.on("note:shown", shown);
  socket.on("note:gone", gone);
  return () => { socket.off("note:shown", shown); socket.off("note:gone", gone); };
};

export function NotesPanel() {
  const open = useTable(s => s.side === "notes"), sessionId = useTable(s => s.sessionId), role = useTable(s => s.role);
  const all = useTable(s => s.handouts), handouts = useMemo(() => all.filter(h => !h.to || isShown(h.to)), [all]);
  const [used, setUsed] = useState(false);                   // loaded the first time; then the open note stays open
  useEffect(() => { if (open) setUsed(true); }, [open]);
  const light = useLight();
  if (light && !handouts.length) return null;                // a light table has no notes: only handouts, once there are some
  return (
    <>
      <IconButton className={open ? "notes-open-button active" : "notes-open-button"} icon={notesIcon}
                  title={open ? t("sessions.closeNotes") : t("sessions.notes")} aria-expanded={open} onClick={() => openSide(open ? null : "notes")} />
      <aside className="notes-panel" data-tour="notes" aria-label={t("sessions.notes")} hidden={!open}>
        <div className="drawer-head">
          <h3>{t("sessions.notes")}</h3>
          <button type="button" className="drawer-close" title={t("common.close")} aria-label={t("sessions.closeNotes")} onClick={() => openSide(null)}>×</button>
        </div>
        {used && <NotesOf sessionId={sessionId} live={live} role={role} handouts={handouts} onHandout={h => openHandout(h.id)} handoutsOnly={light} />}
      </aside>
    </>
  );
}
