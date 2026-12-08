// Members.tsx — who's at the table. The owner and the admins also see who's at the door, and change roles.
import { useState } from "react";
import { grantableRoles, mayChange, type JoinRequest, type Member, type Role } from "@criticaltable/shared";
import { ActionButton } from "../../../ui/ActionButton";
import { ban, decide, setMemberRole } from "../../store/actions";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export function RoleOptions({ roles }: { roles: readonly Role[] }) {
  return roles.map(r => <option key={r} value={r}>{cap(r)}</option>);
}

export function Members() {
  const members = useTable(s => s.members), requests = useTable(s => s.requests), problem = useTable(s => s.membersProblem);
  return (
    <>
      {requests.length > 0 && (
        <div className="drawer-requests">
          <h4>{t("drawer.waitingJoin")}</h4>
          {requests.map(r => <Request key={r.request_id} request={r} />)}
        </div>
      )}
      <ul className="drawer-list">{members.map(m => <MemberRow key={m.k} member={m} />)}</ul>
      {problem && <p className="drawer-msg err" role="alert">{problem}</p>}
    </>
  );
}

function Request({ request: r }: { request: JoinRequest }) {
  const roles = grantableRoles(useTable(s => s.role), r.guest);
  const [role, setRole] = useState<Role>(r.wants ?? "player");
  return (
    <div className="drawer-row request-row">
      <span className="drawer-name">{r.name}{r.guest && " (guest)"}{r.wants && <small> · {t(`requests.wants.${r.wants}`)}</small>}</span>
      <select className="select-dropdown" aria-label={t("drawer.role", { name: r.name })} value={role} onChange={e => setRole(e.target.value as Role)}>
        <RoleOptions roles={roles} />
      </select>
      <button type="button" className="gold-button" onClick={() => decide(r.request_id, role)}>{t("drawer.allow")}</button>
      <button type="button" className="red-button" onClick={() => decide(r.request_id, null)}>{t("requests.deny")}</button>
    </div>
  );
}

function MemberRow({ member: m }: { member: Member }) {
  const myKey = useTable(s => s.myKey), myRole = useTable(s => s.role);
  const me = m.k === myKey, out = m.guest ? t("drawer.kick") : t("drawer.ban");
  return (
    <li className="drawer-row">
      <span className="drawer-name">{m.name}{!!m.guest && " (guest)"}{me && " (you)"}</span>
      {me || !mayChange(myRole, m.role) ? <span className="session-role">{cap(m.role)}</span> : (
        <>
          <select className="select-dropdown" aria-label={t("drawer.role", { name: m.name })} value={m.role} onChange={e => setMemberRole(m.k, e.target.value as Role)}>
            <RoleOptions roles={grantableRoles(myRole, !!m.guest)} />
          </select>
          <ActionButton className="red-button" confirm={{ question: `${out} ${m.name}?`, yes: out }} act={() => ban(m.k)}>{out}</ActionButton>
        </>
      )}
    </li>
  );
}
