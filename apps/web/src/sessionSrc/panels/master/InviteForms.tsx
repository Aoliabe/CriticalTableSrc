// InviteForms.tsx — inviting a friend by name, and shareable links.
import { useEffect, useRef, useState } from "react";
import { INVITE_ROLES, type InviteLink, type Role } from "@criticaltable/shared";
import { api } from "../../../shared/api";
import { ActionButton } from "../../../ui/ActionButton";
import type { Notice } from "../../../ui/useAction";
import { createLink, emailLink, inviteFriend, revokeLink } from "../../store/actions";
import { useTable } from "../../store/useTable";
import { RoleOptions } from "../drawer/Members";
import { pretty } from "../drawer/SessionDrawer";
import { t as tr } from "../../../i18n/i18n";

export function InviteForms() {
  return (
    <>
      <h4 className="drawer-sub">{tr("gm.friend")}</h4>
      <FriendForm />
      <h4 className="drawer-sub">{tr("gm.link")}</h4>
      <LinkForm />
      <Links />
    </>
  );
}

// ------------------------------------------------------------------ a friend
/** Names of friends who start like this and aren't at the table yet. */
function useSuggestions(name: string) {
  const sessionId = useTable(s => s.sessionId);
  const [found, setFound] = useState<string[]>([]);
  useEffect(() => {
    let old = false;
    const timer = setTimeout(async () => {
      const me = localStorage.getItem("ownerId");
      if (!me) return;
      const d = await api.get<{ friends: { display_name: string }[] }>(
        `/api/friends/search/${me}?q=${encodeURIComponent(name.trim())}&session_id=${encodeURIComponent(sessionId)}`).catch(() => null);
      if (d && !old) setFound(d.friends.map(f => f.display_name));
    }, 200);
    return () => { old = true; clearTimeout(timer); };
  }, [name, sessionId]);
  return found;
}

function FriendForm() {
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("player");
  const suggestions = useSuggestions(name);
  const row = useRef<HTMLDivElement>(null);
  return (
    <>
      <div className="drawer-form">
        <input className="session-input-text" placeholder={tr("gm.friendSName")} aria-label={tr("gm.friendSDisplayName")} autoComplete="off"
               list="drawerFriendSuggestions" value={name} onChange={e => setName(e.target.value)}
               onKeyDown={e => { if (e.key === "Enter") row.current!.querySelector("button")!.click(); }} />
        <datalist id="drawerFriendSuggestions">{suggestions.map(n => <option key={n} value={n} />)}</datalist>
        <select className="select-dropdown" aria-label={tr("gm.roleInvitedFriend")} value={role} onChange={e => setRole(e.target.value as Role)}>
          <RoleOptions roles={INVITE_ROLES} />
        </select>
      </div>
      <div className="drawer-actions" ref={row}>
        <ActionButton className="gold-button" act={async () => {
          const who = name.trim();
          if (!who) return { kind: "info", text: tr("gm.typeFriendSName") };
          await inviteFriend(who, role);
          setName("");
          return { kind: "ok", text: tr("gm.inviteSent", { who }) };
        }}>{tr("manage.inviteButton")}</ActionButton>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ links
const DAYS = [["1", tr("gm.1Day")], ["7", tr("gm.7Days")], ["30", tr("gm.30Days")], ["0", tr("gm.untilTurnedOff")]] as const;

const urlOf = (sessionId: string, token: string) =>
  `${location.origin}/session.html?id=${encodeURIComponent(sessionId)}&invite=${encodeURIComponent(token)}`;

async function copy(text: string): Promise<Notice> {
  try { await navigator.clipboard.writeText(text); return { kind: "ok", text: tr("gm.copied"), ms: 2500 }; }
  catch { return { kind: "info", text: tr("gm.couldnTCopySelect") }; }
}

function LinkForm() {
  const sessionId = useTable(s => s.sessionId);
  const [role, setRole] = useState<Role>("player");
  const [days, setDays] = useState("7"), [to, setTo] = useState("");
  return (
    <>
      <div className="drawer-form drawer-form-split">
        <label className="drawer-field">
          <span className="drawer-caption">{tr("gm.joinsAs")}</span>
          <select className="select-dropdown" value={role} onChange={e => setRole(e.target.value as Role)}><RoleOptions roles={INVITE_ROLES} /></select>
        </label>
        <label className="drawer-field">
          <span className="drawer-caption">{tr("gm.works")}</span>
          <select className="select-dropdown" value={days} onChange={e => setDays(e.target.value)}>
            {DAYS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </label>
      </div>
      <div className="drawer-actions">
        <ActionButton className="gold-button" title={tr("gm.anyoneWithJoinsWithout")} act={async () => copy(urlOf(sessionId, (await createLink(role, Number(days))).token))}>{tr("gm.createLink")}</ActionButton>
      </div>
      <div className="drawer-form">
        <input className="session-input-text" type="email" autoComplete="off" maxLength={254} placeholder={tr("gm.emailTo")} aria-label={tr("gm.emailTo")}
               value={to} onChange={e => setTo(e.target.value)} />
        <ActionButton className="grey-button" act={async () => {
          const who = to.trim();
          if (!who) return { kind: "info", text: tr("gm.emailTo") };
          await emailLink(role, Number(days), who);
          setTo("");
          return { kind: "ok", text: tr("gm.emailSent", { who }) };
        }}>{tr("gm.emailLink")}</ActionButton>
      </div>
    </>
  );
}

function Links() {
  const links = useTable(s => s.links);
  return (
    <ul className="drawer-list">
      {!links.length && <li className="drawer-hint">{tr("gm.noActiveLinks")}</li>}
      {links.map(l => <LinkRow key={l.token} link={l} />)}
    </ul>
  );
}

function LinkRow({ link: l }: { link: InviteLink }) {
  const sessionId = useTable(s => s.sessionId), url = urlOf(sessionId, l.token);
  const channel = useTable(s => !!s.discord?.available && !!s.discord.channel) && l.role !== "master";
  return (
    <li className="drawer-row link-row">
      <div className="link-info">
        <input className="session-input-text link-url" readOnly value={url} aria-label={tr("gm.inviteLink")} onFocus={e => e.target.select()} />
        <span className="drawer-hint">
          {tr(`role.${l.role}.title`)} · {l.expires_at ? tr("gm.until", { when: pretty(l.expires_at) }) : tr("gm.noExpiry")} {tr("gm.linkUsed")} {l.uses}×
        </span>
      </div>
      <ActionButton className="grey-button" act={() => copy(url)}>{tr("gm.copy")}</ActionButton>
      {channel && (
        <ActionButton className="grey-button" act={async () => {
          await api.post(`/api/discord-channel/${sessionId}/link`, { token: l.token });
          return { kind: "ok", text: tr("gm.posted"), ms: 3000 };
        }}>{tr("gm.postDiscord")}</ActionButton>
      )}
      <ActionButton className="red-button" confirm={{ question: tr("gm.turnLinkOff"), yes: tr("gm.turnOff") }}
                    act={() => { revokeLink(l.token); }}>{tr("gm.turnOff")}</ActionButton>
    </li>
  );
}
