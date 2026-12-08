// Door.tsx — for someone who isn't at the table (yet): asking to join, waiting for approval (pushed instantly by the server),
// and invite links.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LIMITS } from "@criticaltable/shared";
import { Refused, Unreachable } from "../../../shared/api";
import { SignInButtons } from "../../../ui/SignInButtons";
import { useAction } from "../../../ui/useAction";
import { socket } from "../../network/sockets";
import { askToJoin, dropInviteToken, inviteToken, joinByLink, leaveToLogIn, backToJoin, standing, type Standing } from "./access";
import { t } from "../../../i18n/i18n";

const ASK_AGAIN_AFTER_MS = 10_000;   // show "Ask again" after this long without an answer
const FALLBACK_POLL_MS = 15_000;     // safety net in case the push is missed

export function ClosedDoor({ title, children }: { title: string; children: ReactNode }) {
  return <Box title={title}>{children}<a href="profile.html">{t("door.backMyProfile")}</a></Box>;
}

function Box({ title, children }: { title: string; children: ReactNode }) {
  return <div className="modal gate-overlay gate-open"><div className="modal-content gate-box"><h2>{title}</h2>{children}</div></div>;
}

export function Door({ sessionId, first }: { sessionId: string; first: Standing }) {
  const [now, setNow] = useState(first);
  const [again, setAgain] = useState(0);              // grows when the managers were reminded
  const invite = inviteToken();
  const title = now.sessionName || t("door.privateSession");

  const show = (s: Standing) => { if (s.status === "member") location.reload(); else setNow(s); };
  const refresh = () => standing(sessionId).then(show, () => { /* keep the current screen */ });

  // instant answer from the server (it pushes to everyone watching this request)
  const watching = useRef<string | undefined>(undefined);
  const watch = (id?: string) => { if (id) { watching.current = id; socket.emit("access:watch", { request_id: id }); } };
  useEffect(() => {
    const reconnected = () => watch(watching.current);
    const decided = ({ approve }: { approve: boolean }) => { if (approve) location.reload(); else void refresh(); };   // cookies/role are ready: start clean
    socket.on("connect", reconnected);
    socket.on("access:decided", decided);
    watch(first.request_id);
    return () => { socket.off("connect", reconnected); socket.off("access:decided", decided); };
  }, []);

  const ask = useAction(async (name?: string) => {
    let id: string | undefined;
    try { id = (await askToJoin(sessionId, name)).request_id; }
    catch (err) {
      if (err instanceof Refused && err.status === 403) return setNow({ ...now, status: "banned" });
      throw err;
    }
    // a guest only got their cookie just now: reconnect so the socket knows who they are
    if (!now.loggedIn) { socket.disconnect(); socket.connect(); }
    watch(id);
    if (now.status === "pending") { setAgain(n => n + 1); return { kind: "info", text: t("door.weRemindedSessionManager") }; }
    await refresh();
  }, explain);
  const join = useAction(async (name?: string) => {
    await joinByLink(sessionId, invite!, name);
    dropInviteToken();
    location.reload();
  }, explain);

  // went to log in with the link: they said yes to it already
  useEffect(() => { if (invite && first.loggedIn && first.status !== "banned" && backToJoin(sessionId)) void join.run(); }, []);

  if (now.status === "banned") return <ClosedDoor title={title}><p>{t("door.youCanTJoin")}</p></ClosedDoor>;

  // ---- invite link: no approval needed
  if (invite) return (
    <Box title={title}>
      <p>{t("door.youVeBeenInvited")}</p>
      {now.loggedIn
        ? <><SignedIn name={now.name} /><button type="button" className="gold-button" disabled={join.busy} onClick={() => void join.run()}>{t("door.joinSession")}</button></>
        : <GuestForm sessionId={sessionId} button={t("door.joinAsGuest")} busy={join.busy} onSubmit={name => void join.run(name)} />}
      <Message notice={join.notice} />
    </Box>
  );

  if (now.status === "pending") return (
    <ClosedDoor title={title}>
      <Waiting key={again} busy={ask.busy} onAskAgain={() => void ask.run(now.loggedIn ? undefined : now.name)} onPoll={refresh} />
      <Message notice={ask.notice} />
    </ClosedDoor>
  );

  if (now.status === "invited") return (
    <Box title={title}>
      <p>{t("door.youHavePendingInvitation")}</p>
      <a href="profile.html#sessions">{t("door.goMyProfile")}</a>
    </Box>
  );

  const denied = now.status === "denied";
  const why = <p>{denied ? t("door.sessionManagerDeclinedRequest") : t("door.sessionPrivateSessionManager")}</p>;
  if (now.loggedIn) return (
    <ClosedDoor title={title}>
      {why}
      <SignedIn name={now.name} />
      <button type="button" className="gold-button" disabled={ask.busy} onClick={() => void ask.run()}>{denied ? t("door.askAgain") : t("door.askJoin")}</button>
      <Message notice={ask.notice} />
    </ClosedDoor>
  );
  return (
    <Box title={title}>
      {why}
      <GuestForm sessionId={sessionId} button={t("door.askJoinAsGuest")} name={now.name} busy={ask.busy} onSubmit={name => void ask.run(name)} />
      <Message notice={ask.notice} />
    </Box>
  );
}

const explain = (err: Error) => err instanceof Unreachable ? t("door.networkErrorTryAgain") : err.message;

function Message({ notice }: { notice: { kind: string; text: string } | null }) {
  return <p className="gate-msg" role="status" data-kind={notice?.kind}>{notice?.text}</p>;
}
const SignedIn = ({ name }: { name?: string }) => <p className="gate-sub">{t("door.signedAs", { name: name ?? "" })}</p>;

type GuestProps = { sessionId: string; button: string; name?: string; busy: boolean; onSubmit: (name: string) => void };

/** Logging in, or coming in with just a name. */
function GuestForm({ sessionId, button, name: first = "", busy, onSubmit }: GuestProps) {
  const [name, setName] = useState(first);
  const here = () => { leaveToLogIn(sessionId); return { next: location.pathname + location.search }; };
  return (
    <>
      <SignInButtons query={here} />
      <button type="button" className="gold-button" onClick={() => { location.href = `login.html?${new URLSearchParams(here())}`; }}>{t("common.logIn")}</button>
      <p className="gate-sub">{t("door.joinAsGuest2")}</p>
      <div className="gate-row">
        <input className="session-input-text" placeholder={t("door.name")} maxLength={LIMITS.guestName} value={name} onChange={e => setName(e.target.value)}
               onKeyDown={e => { if (e.key === "Enter") onSubmit(name); }} />
        <button type="button" className="grey-button" disabled={busy} onClick={() => onSubmit(name)}>{button}</button>
      </div>
    </>
  );
}

type WaitingProps = { busy: boolean; onAskAgain: () => void; onPoll: () => void };

function Waiting({ busy, onAskAgain, onPoll }: WaitingProps) {
  const [late, setLate] = useState(false);
  const poll = useRef(onPoll);
  poll.current = onPoll;
  useEffect(() => {
    const ask = setTimeout(() => setLate(true), ASK_AGAIN_AFTER_MS);
    const timer = setInterval(() => poll.current(), FALLBACK_POLL_MS);
    return () => { clearTimeout(ask); clearInterval(timer); };
  }, []);
  return (
    <>
      <div className="gate-spinner" />
      <p>{t("door.waitingSessionManagerLet")}</p>
      {late && <button type="button" className="grey-button" disabled={busy} onClick={onAskAgain}>{t("door.askAgain")}</button>}
    </>
  );
}
