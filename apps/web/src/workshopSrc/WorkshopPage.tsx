// WorkshopPage.tsx — the sheet workshop (sheet-workshop.html): a page of its own to make character sheets without code, and the
// shelf of sheets others made public. Your picture and name on top, with the way back to the profile. What's being made is kept
// in this browser until it's saved, so a reload or a visit to the profile loses nothing.
import { useEffect, useState } from "react";
import { useT } from "../i18n/i18n";
import { ProfilePicture } from "../profileSrc/ProfilePicture";
import type { Me } from "../profileSrc/account/AccountPanel";
import { Refused, api } from "../shared/api";
import { docUrl } from "../shared/docs";
import { rememberUser } from "../shared/auth";
import { Confirm } from "../ui/ActionButton";
import { useHash } from "../ui/useHash";
import { useLoad } from "../ui/useLoad";
import { Builder } from "./Builder";
import { CreationTab } from "./CreationTab";
import { emptyDraft, filled, type Draft } from "./draft";
import type { Origin } from "./files";
import { LayoutTab } from "./LayoutTab";
import { Shelf } from "./Shelf";

export function WorkshopPage() {
  const t = useT();
  const { data: me, error } = useLoad(async () => {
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

  if (me) return <Workshop me={me} />;
  if (stranger || !error) return null;
  return <p className="page-container" role="alert">{t("profile.loadFailed", { error: error.message })} <a href="sheet-workshop.html">{t("common.tryAgain")}</a></p>;
}

const TABS = ["builder", "layout", "creation", "shelf"] as const;
type Tab = (typeof TABS)[number];

type Kept = { draft: Draft; origin: Origin; dirty: boolean };
const KEPT = "sheetWorkshop";
function kept(): Kept {
  try {
    const k = JSON.parse(localStorage.getItem(KEPT) ?? "") as Kept;
    if (k?.draft?.sections && k.origin) return { ...k, draft: filled(k.draft) };
  } catch { /* a new one, then */ }
  return { draft: emptyDraft(), origin: { assetId: null, shared: false }, dirty: false };
}

function Workshop({ me }: { me: Me }) {
  const t = useT();
  useEffect(() => { document.title = t("workshop.title"); });
  const hash = useHash();
  const tab: Tab = TABS.find(x => x === hash) ?? "builder";
  const [state, setState] = useState<Kept>(kept);
  const [asking, setAsking] = useState<{ draft: Draft; origin: Origin } | null>(null);
  useEffect(() => { localStorage.setItem(KEPT, JSON.stringify(state)); }, [state]);

  const put = (draft: Draft, origin: Origin) => { setState({ draft, origin, dirty: false }); if (tab === "shelf") location.hash = "builder"; };
  const load = (draft: Draft, origin: Origin, ask = true) => (ask && state.dirty ? setAsking({ draft, origin }) : put(draft, origin));

  const making = {
    ...state, load,
    change: (f: (d: Draft) => Draft) => setState(s => ({ ...s, draft: f(s.draft), dirty: true })),
    setOrigin: (origin: Origin) => setState(s => ({ ...s, origin, dirty: true })),
    // what was changed while it was being saved is still to be saved
    saved: (draft: Draft, origin: Origin) => setState(s => ({ ...s, origin, dirty: s.draft !== draft })),
  };
  return (
    <div className="page-container workshop-page">
      <header className="profile-header">
        <ProfilePicture userId={me.id} />
        <div className="profile-user">{me.displayName || t("profile.noName")}</div>
        <div className="profile-header-actions">
          <a className="grey-button workshop-back" href="profile.html#create">← {t("workshop.back")}</a>
          <a className="grey-button workshop-back" href={docUrl("guide-building-a-game.md")} target="_blank" rel="noopener">{t("workshop.guide")}</a>
        </div>
      </header>
      <h1 className="workshop-title">{t("workshop.title")}</h1>

      <nav className="profile-tabs" role="tablist">
        {TABS.map(x => (
          <a key={x} href={`#${x}`} className={x === tab ? "profile-tab active" : "profile-tab"} role="tab" aria-selected={x === tab}>{t(`workshop.tab.${x}`)}</a>
        ))}
      </nav>

      {asking && (
        <p className="workshop-asking">
          <Confirm question={t("workshop.replaceAsk")} yes={t("workshop.replace")}
                   onYes={() => { put(asking.draft, asking.origin); setAsking(null); }} onNo={() => setAsking(null)} />
        </p>
      )}
      <section className="profile-panel" role="tabpanel" hidden={tab !== "builder"}>
        <Builder {...making} />
      </section>
      {tab === "layout" && <section className="profile-panel" role="tabpanel"><LayoutTab {...making} /></section>}
      {tab === "creation" && <section className="profile-panel" role="tabpanel"><CreationTab {...making} /></section>}
      <section className="profile-panel" role="tabpanel" hidden={tab !== "shelf"}>
        <Shelf edit={load} />
      </section>
    </div>
  );
}
