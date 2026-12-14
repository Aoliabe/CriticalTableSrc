// SessionManager.tsx — a session's date and members, for its owner and admins; and its characters, for them and its master.
import { useEffect, useRef, useState } from "react";
import {
  INVITE_ROLES, grantableRoles, isManager, mayChange, mayRemove, runsTable, type AuditedCharacter, type Role, type SessionMember, type SessionSummary,
} from "@criticaltable/shared";
import { t, useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { ActionButton, Confirm } from "../../ui/ActionButton";
import { InlineNotice } from "../../ui/InlineNotice";
import { Modal } from "../../ui/Modal";
import { Pagination } from "../../ui/Pagination";
import { useAction } from "../../ui/useAction";
import { useLoad } from "../../ui/useLoad";
import { ControlSheets, MemberCharacters, tableCharacters } from "./TableSheets";
import { PublicTable } from "../finder/TableCardEditor";
import { JoinRequests, TableSlots } from "./JoinRequests";
import { TableSystem } from "./TableSystem";
import { MEMBERS_PAGE, changeRole, deleteSession, inviteMember, makeFull, removeMember, scheduleSession, sessionDetails } from "./sessionApi";

const label = (role: Role) => t(`role.${role}.title`);

/** "Full mode": checked and locked on full tables; a light table's owner checks it once, after a warning, and there's no way back. */
function FullMode({ session, changed }: { session: SessionSummary; changed: () => Promise<void> }) {
  const t = useT();
  const [full, setFull] = useState(session.mode !== "light");
  const [asking, setAsking] = useState(false);
  const { run, busy, notice } = useAction(async () => { await makeFull(session.session_id); setFull(true); await changed(); }, err => err.message);
  return (
    <div className="full-mode">
      <label className="control-sheets" title={t(full ? "manage.fullHint" : "manage.lightHint")}>
        <input type="checkbox" checked={full} disabled={full || busy || asking || session.role !== "owner"} onChange={() => setAsking(true)} />
        {t("manage.fullMode")}
      </label>
      {asking && <Confirm question={t("manage.fullAsk")} yes={t("manage.fullYes")} compact
                          onNo={() => setAsking(false)} onYes={() => { setAsking(false); void run(); }} />}
      <InlineNotice notice={notice} />
    </div>
  );
}

type Props = { session: SessionSummary; changed: () => Promise<void>; onClose: () => void };

export function SessionManager({ session, changed, onClose }: Props) {
  const t = useT();
  const id = session.session_id;
  const [page, setPage] = useState(1);
  const { data, error, reload } = useLoad(() => sessionDetails(id, page), [id, page]);
  const totalPages = Math.ceil((data?.membersCount ?? 0) / MEMBERS_PAGE);
  useEffect(() => { if (data && page > 1 && page > totalPages) setPage(Math.max(1, totalPages)); }, [data, page, totalPages]);
  const refresh = async () => { await Promise.all([reload(), changed()]); };
  // the characters on the table, for whoever runs it
  const sheets = useLoad(() => (runsTable(session.role) ? tableCharacters(id) : Promise.resolve(null)), [id]);
  const charactersOf = (user: number) => sheets.data?.characters.filter(c => c.owner === user) ?? [];

  return (
    <Modal id="manageSessionModal" label={t("manage.title")} onClose={onClose}>
      <header><h2>{session.name}</h2></header>
      {isManager(session.role) && <div className="manage-align">
        <section className="config-section">
          <h3>{t("manage.schedule")}</h3>
          <Schedule session={session} saved={changed} />
        </section>
        <section className="member-section">
          <h3>{t("manage.invite")}</h3>
          <Invite sessionId={id} invited={reload} />
        </section>
      </div>}
      {isManager(session.role) && <FullMode session={session} changed={changed} />}
      {sheets.data && <ControlSheets sessionId={id} on={sheets.data.control} manages={sheets.data.manages} changed={sheets.reload} />}
      {isManager(session.role) && <PublicTable sessionId={id} />}
      {isManager(session.role) && <TableSlots sessionId={id} />}
      {isManager(session.role) && <JoinRequests sessionId={id} changed={refresh} />}
      {runsTable(session.role) && session.mode !== "light" && <TableSystem sessionId={id} />}
      <h3>{t("manage.members")}</h3>
      {error && <p role="alert">{error.message}</p>}
      <ul id="memberList" className="profile-list">
        {data?.members.map(m => <li key={m.user_id}><Member sessionId={id} my={session.role} member={m} changed={refresh} characters={charactersOf(m.user_id)} /></li>)}
      </ul>
      <div className="manage-align">
        <Pagination id="memberListPagination" page={page} totalPages={totalPages} onPage={setPage} />
        <footer className="modal-footer">
          {session.role === "owner" && (
            <ActionButton className="red-button" confirm={{ question: t("manage.deleteAsk"), yes: t("common.delete") }}
                          act={async () => { await deleteSession(id); onClose(); await changed(); }}>{t("manage.delete")}</ActionButton>
          )}
          <button type="button" className="grey-button" onClick={onClose}>{t("common.close")}</button>
        </footer>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ the date
const pad = (n: number) => String(n).padStart(2, "0");
function inputDate(v: string | null) {
  if (!v) return "";
  const d = new Date(v);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Saved a moment after the last change; also when the dialog closes before that. */
function Schedule({ session, saved }: { session: SessionSummary; saved: () => Promise<void> }) {
  const t = useT();
  const [value, setValue] = useState(() => inputDate(session.scheduled_at));
  const { run, notice } = useAction(async (v: string) => {
    await scheduleSession(session.session_id, v);
    await saved();
    return { kind: "ok", text: v ? t("common.saved") : t("manage.unscheduled"), ms: 2000 };
  }, err => err.message);

  const waiting = useRef<{ timer: number; value: string } | null>(null);
  const save = useRef(run);
  save.current = run;
  const flush = () => {
    const w = waiting.current;
    if (!w) return;
    clearTimeout(w.timer);
    waiting.current = null;
    void save.current(w.value);
  };
  useEffect(() => flush, []);

  return (
    <div className="date-settings">
      <input type="datetime-local" id="editSessionDate" className="grey-date-time" aria-label={t("manage.next")} value={value}
             onChange={e => {
               setValue(e.target.value);
               clearTimeout(waiting.current?.timer);
               waiting.current = { value: e.target.value, timer: window.setTimeout(flush, 400) };
             }} />
      <InlineNotice notice={notice} />
    </div>
  );
}

// ------------------------------------------------------------------ inviting
function Invite({ sessionId, invited }: { sessionId: string; invited: () => Promise<void> }) {
  const t = useT();
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("player");
  const [friends, setFriends] = useState<string[]>([]);
  const turn = useRef(0);

  async function suggest(q: string) {
    const mine = ++turn.current;
    const me = localStorage.getItem("ownerId");
    const found = await api.get<{ friends: { display_name: string }[] }>(
      `/api/friends/search/${me}?q=${encodeURIComponent(q.trim())}&session_id=${encodeURIComponent(sessionId)}`).catch(() => null);
    if (found && mine === turn.current) setFriends(found.friends.map(f => f.display_name));
  }
  useEffect(() => {
    const t = setTimeout(() => void suggest(name), 200);
    return () => { clearTimeout(t); turn.current++; };
  }, [name]);

  return (
    <div className="add-member-row">
      <input type="text" id="newMemberName" className="session-input-text" placeholder={t("manage.userName")} list="friendSuggestions"
             autoComplete="off" value={name} onChange={e => setName(e.target.value)} />
      <datalist id="friendSuggestions">{friends.map(f => <option key={f} value={f} />)}</datalist>
      <select id="invitePlayerRole" className="select-dropdown" aria-label={t("manage.role")} value={role} onChange={e => setRole(e.target.value as Role)}>
        {INVITE_ROLES.map(r => <option key={r} value={r}>{label(r)}</option>)}
      </select>
      <ActionButton id="addMemberBtn" className="gold-button" act={async () => {
        const who = name.trim();
        if (!who) return { kind: "info", text: t("manage.typeName") };
        await inviteMember(sessionId, who, role);
        setName("");
        await invited();
        return { kind: "ok", text: t("manage.invited", { name: who }) };
      }}>{t("manage.inviteButton")}</ActionButton>
    </div>
  );
}

// ------------------------------------------------------------------ one member
type MemberProps = { sessionId: string; my: Role | null; member: SessionMember; changed: () => Promise<void>; characters: AuditedCharacter[] };

function Member({ sessionId, my, member: m, changed, characters }: MemberProps) {
  const t = useT();
  const [seeing, setSeeing] = useState(false);
  const isIn = m.status === "accepted";
  const roles: Role[] = my === "owner" ? [...grantableRoles(my), "owner"] : grantableRoles(my);
  const [picked, setPicked] = useState<Role | null>(null);       // while it's being saved, or asked about
  const { run, busy, notice } = useAction(async (role: Role) => {
    setPicked(role);
    try {
      await changeRole(sessionId, m.user_id, role);
      await changed();
    } finally { setPicked(null); }
  }, err => err.message);
  const asking = picked === "owner" && !busy;

  return (
    <>
      <span className="asset-name">{m.display_name}</span>
      <div className="member-controls">
        <span className="session-role">{m.status === "pending" ? t("manage.pending", { role: t(`role.${m.role}`) }) : t(isIn ? `role.${m.role}` : `manage.status.${m.status}`)}</span>
        {isIn && mayChange(my, m.role) && (
          <select className="select-dropdown" aria-label={t("manage.roleOf", { name: m.display_name })} value={picked ?? m.role} disabled={busy}
                  onChange={e => { const r = e.target.value as Role; if (r === "owner") setPicked(r); else void run(r); }}>
            {roles.map(r => <option key={r} value={r}>{label(r)}</option>)}
          </select>
        )}
        {asking
          ? <Confirm question={t("manage.ownerAsk", { name: m.display_name })} yes={t("manage.handOver")}
                     onYes={() => void run("owner")} onNo={() => setPicked(null)} />
          : mayRemove(my, isIn || m.status === "owner" ? m.role : null) &&
            <ActionButton className="red-button" act={async () => { await removeMember(sessionId, m.user_id); await changed(); }}>{t("common.remove")}</ActionButton>}
        {characters.length > 0 && <button type="button" className="grey-button" onClick={() => setSeeing(true)}>{t("sheets.characters")}</button>}
        <InlineNotice notice={notice} />
      </div>
      {seeing && <MemberCharacters sessionId={sessionId} name={m.display_name} characters={characters} onClose={() => setSeeing(false)} />}
    </>
  );
}
