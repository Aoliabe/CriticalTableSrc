// ProfilePage.tsx — your picture and name, and the tabs. The address says which tab: profile.html#social.
import { useEffect, useState, type ReactNode } from "react";
import logoff from "../../assets/logoff.png";
import { chosenHere, getLang, isLang, setLang, useT } from "../i18n/i18n";
import { Refused, api } from "../shared/api";
import { rememberUser } from "../shared/auth";
import { IconButton } from "../ui/IconButton";
import { useHash } from "../ui/useHash";
import { useList, useLoad } from "../ui/useLoad";
import { AccountPanel, type Me } from "./account/AccountPanel";
import { AssetsPanel } from "./assets/AssetsPanel";
import { CharactersPanel } from "./characters/CharactersPanel";
import { InvolvedPanel } from "./involved/InvolvedPanel";
import { CreatePanel } from "./create/CreatePanel";
import { SocialPanel } from "./friends/SocialPanel";
import { useFriends } from "./friends/useFriends";
import { NewsPanel } from "./news/NewsPanel";
import { TermsDialog } from "./news/TermsDialog";
import { ProfilePicture } from "./ProfilePicture";
import { SessionsPanel } from "./sessions/SessionsPanel";
import { WelcomeTutorial } from "./sessions/WelcomeTutorial";
import { listSessions } from "./sessions/sessionApi";
import { socket } from "./socket";

export function ProfilePage() {
  const t = useT();
  const { data: me, error, reload } = useLoad(async () => {
    const who = await api.get<Me>("/api/me");
    rememberUser(who.id);
    return who;
  }, []);

  const stranger = error instanceof Refused && error.status === 401;
  useEffect(() => {
    if (!stranger) return;
    localStorage.removeItem("ownerId");
    location.replace("login.html");
  }, [stranger]);

  if (me) return <Profile me={me} changed={reload} />;
  if (stranger || !error) return null;
  return <p className="page-container" role="alert">{t("profile.loadFailed", { error: error.message })} <a href="profile.html">{t("common.tryAgain")}</a></p>;
}

const TABS = ["sessions", "social", "assets", "characters", "account", "create", "get_involved"] as const;
type Tab = (typeof TABS)[number];
/** "#characters/12" (a character's own page) belongs to the Characters tab; the old #friends and #requests are Social now. */
const OLD: Record<string, Tab> = { friends: "social", requests: "social" };
const tabOf = (hash: string): Tab => { const h = hash.split("/")[0]; return OLD[h] ?? TABS.find(t => t === h) ?? "sessions"; };

function Profile({ me, changed }: { me: Me; changed: () => Promise<void> }) {
  const t = useT();
  useEffect(() => { document.title = t("profile.title"); });
  const tab = tabOf(useHash());
  const sessions = useList(listSessions);
  const friends = useFriends(me.id);
  // the terms: shown by themselves until they're agreed to; the news item of new terms shows them too
  const [terms, setTerms] = useState(false);
  const mustAgree = !me.termsAccepted;

  // a browser that was never told a language takes the account's (chosen on another device); else the account keeps this one's
  // (its emails go in it)
  useEffect(() => {
    if (!chosenHere() && isLang(me.language) && me.language !== getLang()) return setLang(me.language);
    if (me.language !== getLang()) api.post("/api/language", { lang: getLang() }).catch(() => { /* next visit, then */ });
  }, [me.language]);

  // their password was changed, here or elsewhere
  useEffect(() => {
    const out = () => { localStorage.removeItem("ownerId"); location.replace("login.html?password=changed"); };
    socket.on("login:ended", out);
    return () => { socket.off("login:ended", out); };
  }, []);

  // a friend asked, answered, or ended it (here or on another device): the Social lists and their badge, without a reload
  useEffect(() => {
    const changed = () => void friends.reload();
    socket.on("friends:changed", changed);
    return () => { socket.off("friends:changed", changed); };
  });

  // a change told while the page slept, or on a connection that dropped unnoticed: the Social tab asks again when it opens,
  // and when the page comes back into view
  useEffect(() => { if (tab === "social") void friends.reload(); }, [tab]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const back = () => { if (document.visibilityState === "visible") void friends.reload(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  });

  // after the connection was lost, the lists may be old
  useEffect(() => {
    const again = () => { void sessions.reload(); void friends.reload(); };
    socket.io.on("reconnect", again);
    return () => { socket.io.off("reconnect", again); };
  });

  // "#assets" and "#sessions" are also list ids, so the browser would jump down to them; keep the page at the top.
  // (the page scrolls inside <body>, because base.css gives body a fixed height with overflow:auto)
  useEffect(() => {
    const frame = requestAnimationFrame(() => { document.body.scrollTop = 0; document.documentElement.scrollTop = 0; });
    return () => cancelAnimationFrame(frame);
  }, [tab]);

  const logOff = async () => {
    await api.post("/api/logout").catch(() => {});
    localStorage.clear();
    location.href = "index.html";
  };

  const badges: Partial<Record<Tab, number>> = {
    sessions: sessions.rows?.filter(s => !s.is_member).length,
    social: friends.incoming.total,
  };
  const panels: Record<Tab, ReactNode> = {
    sessions: <SessionsPanel sessions={sessions} />,
    social: <SocialPanel friends={friends} />,
    assets: <AssetsPanel />,
    characters: <CharactersPanel />,
    account: <AccountPanel me={me} changed={changed} />,
    create: <CreatePanel />,
    get_involved: <InvolvedPanel shown={tab === "get_involved"} />,
  };

  return (
    <>
    <NewsPanel open={{ terms: () => setTerms(true) }} />
    {(terms || mustAgree) && (
      <TermsDialog required={mustAgree} onClose={() => setTerms(false)} logOff={() => void logOff()}
                   onAccepted={() => { setTerms(false); void changed(); }} />
    )}
    <div className="page-container">
      <header className="profile-header">
        <ProfilePicture userId={me.id} />
        <div id="user" className="profile-user">{me.displayName || t("profile.noName")}</div>
        <div className="cog-wrapper profile-header-actions">
          <IconButton icon={logoff} title={t("profile.logOff")} onClick={() => void logOff()} />
        </div>
      </header>

      {!mustAgree && <WelcomeTutorial />}

      <nav className="profile-tabs" role="tablist">
        {TABS.map(x => (
          <a key={x} href={`#${x}`} className={x === tab ? "profile-tab active" : "profile-tab"} role="tab" data-tab={x} aria-selected={x === tab}>
            {t(`profile.tab.${x}`)}
            {!!badges[x] && <> <span className="tab-badge" id={`${x}Badge`}>{badges[x]}</span></>}
          </a>
        ))}
      </nav>

      {TABS.map(x => <section key={x} className="profile-panel" data-panel={x} role="tabpanel" hidden={x !== tab}>{panels[x]}</section>)}
    </div>
    </>
  );
}
