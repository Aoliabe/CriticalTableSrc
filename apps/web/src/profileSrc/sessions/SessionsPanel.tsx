// SessionsPanel.tsx — your sessions and the ones you were invited to.
import { useRef, useState } from "react";
import { runsTable, type SessionSummary, type TableMode } from "@criticaltable/shared";
import { locale, t, useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { ActionButton } from "../../ui/ActionButton";
import { ItemList } from "../../ui/ItemList";
import { Modal } from "../../ui/Modal";
import { SessionNotes } from "./SessionNotes";
import type { List } from "../../ui/useLoad";
import { SessionManager } from "./SessionManager";
import { answerInvite, createSession } from "./sessionApi";

const when = (v: string | null) =>
  v ? new Date(v).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" }) : t("sessions.noSchedule");

export function SessionsPanel({ sessions }: { sessions: List<SessionSummary> }) {
  const t = useT();
  const [managing, setManaging] = useState<string | null>(null);
  const managed = sessions.rows?.find(s => s.session_id === managing && s.is_member && runsTable(s.role));

  return (
    <div className="profile-wrapper">
      <ItemList id="sessions" title={t("sessions.mine")} list={sessions} pagerId="sessionsPagination" empty={t("sessions.none")}
                keyOf={s => s.session_id}>
        {s => <SessionRow session={s} changed={sessions.reload} onManage={() => setManaging(s.session_id)} />}
      </ItemList>
      <NewSession created={sessions.reload} />
      <div className="profile-sessions tutorial-start">
        <span>{t("sessions.tutorialHint")}</span>
        <ActionButton className="gold-button" act={playTutorial}>{t("sessions.tutorial")}</ActionButton>
      </div>
      {managed && <SessionManager key={managed.session_id} session={managed} changed={sessions.reload} onClose={() => setManaging(null)} />}
    </div>
  );
}

/** Your own copy of the tutorial table (tutorial.service.ts), made the first time. */
export async function playTutorial() {
  const r = await api.post<{ session_id: string }>("/api/tutorial/start", {});
  location.href = `/session.html?id=${encodeURIComponent(r.session_id)}`;
}

type RowProps = { session: SessionSummary; changed: () => Promise<void>; onManage: () => void };

function SessionRow({ session: s, changed, onManage }: RowProps) {
  const t = useT();
  const [notes, setNotes] = useState(false);
  const reply = (r: "accept" | "refuse") => async () => { await answerInvite(s.session_id, r); await changed(); };
  return (
    <>
      <span className="session-name">{s.name}{!!s.is_new && <> <span className="new-tag">{t("sessions.new")}</span></>}</span>
      <span className="session-schedule">{when(s.scheduled_at)}</span>
      <span className="session-role">{t(`role.${s.role ?? "spectator"}`)}</span>
      {!s.is_member ? (
        <>
          <ActionButton className="gold-button" act={reply("accept")}>{t("common.accept")}</ActionButton>
          <ActionButton className="red-button" act={reply("refuse")}>{t("sessions.reject")}</ActionButton>
        </>
      ) : (
        <>
          {runsTable(s.role) && <button type="button" className="grey-button" onClick={onManage}>{t("sessions.manage")}</button>}
          <button type="button" className="grey-button" onClick={() => setNotes(true)}>{t("sessions.notes")}</button>
          {s.role !== "owner" && <ActionButton className="grey-button" confirm={{ question: t("sessions.leaveAsk"), yes: t("sessions.leave") }} act={reply("refuse")}>{t("sessions.leave")}</ActionButton>}
          <button type="button" className="gold-button session-enter"
                  onClick={() => { location.href = `/session.html?id=${s.session_id}`; }}>{t("sessions.enter")}</button>
          {notes && (
            <Modal label={t("sessions.notesOf", { name: s.name })} overlay="notes-modal" onClose={() => setNotes(false)}>
              <div className="drawer-head"><h3>{s.name}</h3><button type="button" className="drawer-close" title={t("common.close")} aria-label={t("sessions.closeNotes")} onClick={() => setNotes(false)}>×</button></div>
              <SessionNotes sessionId={s.session_id} />
            </Modal>
          )}
        </>
      )}
    </>
  );
}

function NewSession({ created }: { created: () => Promise<void> }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<TableMode>("full");
  return (
    <div id="sessionControls" className="profile-sessions">
      <input ref={input} type="text" id="sessionName" className="session-input" placeholder={t("sessions.newName")} maxLength={255} />
      <select id="sessionMode" className="session-mode" value={mode} title={t(`sessions.${mode}Hint`)}
              onChange={e => setMode(e.target.value as TableMode)}>
        <option value="full">{t("sessions.full")}</option>
        <option value="light">{t("sessions.light")}</option>
      </select>
      <ActionButton id="createSessionBtn" className="gold-button" act={async () => {
        const name = input.current!.value.trim();
        if (!name) return { kind: "info", text: t("sessions.giveName") };
        const made = await createSession(name, mode);
        input.current!.value = "";
        await created();
        return { kind: "ok", text: t("sessions.created", { name: made.name }) };
      }}>{t("sessions.create")}</ActionButton>
    </div>
  );
}
