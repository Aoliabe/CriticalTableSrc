// SystemWorkshopPage.tsx — the system workshop (system-workshop.html): a page of its own to make a game's rules without a table:
// the System tab's parts as tabs (the same sections a table shows, on a draft), and the shelf of systems others made public.
// What's being made is kept in this browser until it's saved as a system file (with its converters and model sheets inside).
import { useCallback, useEffect, useRef, useState } from "react";
import type { SystemMacro, SystemModel } from "@criticaltable/shared";
import { useT } from "../i18n/i18n";
import { ProfilePicture } from "../profileSrc/ProfilePicture";
import type { Me } from "../profileSrc/account/AccountPanel";
import { Refused, api } from "../shared/api";
import { docUrl } from "../shared/docs";
import { rememberUser } from "../shared/auth";
import { nameOf, type LibItem } from "../shared/library";
import { ActionButton, Confirm } from "../ui/ActionButton";
import { InlineNotice } from "../ui/InlineNotice";
import { Modal } from "../ui/Modal";
import { useAction } from "../ui/useAction";
import { useHash } from "../ui/useHash";
import { useLoad } from "../ui/useLoad";
import { ResourceEditor } from "../sessionSrc/panels/drawer/ResourceEditor";
import { Section } from "../sessionSrc/panels/drawer/Section";
import { ActionsSection, KindsSection, ListsSection } from "../sessionSrc/panels/master/ActionsSection";
import { CreationSection } from "../sessionSrc/panels/master/GrantsEditor";
import { TurnsSection } from "../sessionSrc/panels/master/TurnsSection";
import { TokensSection } from "../sessionSrc/panels/master/TokensSection";
import { EffectsSection } from "../sessionSrc/panels/master/EffectsSection";
import { Bestiaries } from "../sessionSrc/panels/master/Bestiaries";
import { SheetStandard } from "../sessionSrc/panels/master/SheetStandard";
import { DamagePart, HealthPart, MeasuresSection, RollsPart } from "../sessionSrc/panels/master/systemParts";
import { readDropped } from "../sessionSrc/panels/master/systemRead";
import { SystemProvider } from "../sessionSrc/panels/master/systemSource";
import { LIMITS, otherName } from "@criticaltable/shared";
import { NO_ORIGIN, emptyDraft, fromFile, keptDraft, type Draft, type Origin } from "./draft";
import { useDraftSystem } from "./draftSystem";
import { downloadSystem, myJsonFiles, readLibrarySystem, saveSystemFile } from "./files";
import { Macros } from "./Macros";
import { Models } from "./Models";
import { Shelf } from "./Shelf";

export function SystemWorkshopPage() {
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
  return <p className="page-container" role="alert">{t("profile.loadFailed", { error: error.message })} <a href="system-workshop.html">{t("common.tryAgain")}</a></p>;
}

const TABS = ["basics", "sheets", "rolls", "damage", "health", "effects", "lists", "kinds", "actions", "resources", "tokens", "macros", "shelf"] as const;
type Tab = (typeof TABS)[number];
const TAB_NAMES: Record<Tab, string> = {
  basics: "gm.sysBasics", sheets: "systemShop.tab.sheets", rolls: "common.rolls", damage: "gm.damageSection", health: "gm.sysHealth",
  effects: "gm.effects", lists: "gm.actions.lists", kinds: "gm.actions.kinds", actions: "gm.actions", resources: "common.resources", tokens: "gm.tokens", macros: "macros.macros", shelf: "workshop.tab.shelf",
};

/** `from`: the name of the file it was opened from, to say so when the system inside has another. */
type Kept = { draft: Draft; origin: Origin; dirty: boolean; from?: string };
const KEPT = "systemWorkshop";
function kept(): Kept {
  try {
    const k = JSON.parse(localStorage.getItem(KEPT) ?? "") as Kept, draft = keptDraft(k?.draft);
    if (draft && k.origin) return { ...k, draft };
  } catch { /* a new one, then */ }
  return { draft: emptyDraft(), origin: NO_ORIGIN, dirty: false };
}

function Workshop({ me }: { me: Me }) {
  const t = useT();
  useEffect(() => { document.title = t("systemShop.title"); });
  const hash = useHash();
  const tab: Tab = TABS.find(x => x === hash) ?? "basics";
  const [state, setState] = useState<Kept>(kept);
  const [asking, setAsking] = useState<Omit<Kept, "dirty"> | null>(null);
  useEffect(() => {
    try { localStorage.setItem(KEPT, JSON.stringify(state)); } catch { /* too big for this browser: it stays until the page closes */ }
  }, [state]);

  const change = useCallback((f: (d: Draft) => Draft) => setState(s => ({ ...s, draft: f(s.draft), dirty: true })), []);
  const source = useDraftSystem(state.draft, change);
  const put = (draft: Draft, origin: Origin, from?: string) => { setState({ draft, origin, dirty: false, from }); location.hash = "basics"; };
  const load = (draft: Draft, origin: Origin, ask = true, from?: string) => (ask && state.dirty ? setAsking({ draft, origin, from }) : put(draft, origin, from));
  const pane = (id: Tab) => ({ className: id === "shelf" ? "profile-panel" : "profile-panel system", role: "tabpanel", hidden: tab !== id });

  return (
    <div className="page-container workshop-page system-workshop">
      <header className="profile-header">
        <ProfilePicture userId={me.id} />
        <div className="profile-user">{me.displayName || t("profile.noName")}</div>
        <div className="profile-header-actions">
          <a className="grey-button workshop-back" href="profile.html#create">← {t("workshop.back")}</a>
          <a className="grey-button workshop-back" href={docUrl("guide-building-a-game.md")} target="_blank" rel="noopener">{t("workshop.guide")}</a>
        </div>
      </header>
      <h1 className="workshop-title">{t("systemShop.title")}</h1>

      <nav className="profile-tabs system-shop-tabs" role="tablist">
        {TABS.map(x => (
          <a key={x} href={`#${x}`} className={x === tab ? "profile-tab active" : "profile-tab"} role="tab" aria-selected={x === tab}>{t(TAB_NAMES[x])}</a>
        ))}
      </nav>

      {asking && (
        <p className="workshop-asking">
          <Confirm question={t("workshop.replaceAsk")} yes={t("workshop.replace")}
                   onYes={() => { put(asking.draft, asking.origin, asking.from); setAsking(null); }} onNo={() => setAsking(null)} />
        </p>
      )}
      {tab !== "shelf" && (
        <Toolbar draft={state.draft} from={state.from} origin={state.origin} dirty={state.dirty} load={load}
                 setOrigin={origin => setState(s => ({ ...s, origin, dirty: true }))} />
      )}
      <SystemProvider value={source}>
        <section {...pane("basics")}>
          <Section id="shop-name" title={t("systemShop.about")}>
            <div className="system-form">
              <label className="system-row">{t("systemShop.name")}
                <input className="session-input-text shop-name" maxLength={LIMITS.systemName} value={state.draft.system.name}
                       onChange={e => { const name = e.target.value; change(d => ({ ...d, system: { ...d.system, name } })); }} />
              </label>
            </div>
          </Section>
          <MeasuresSection />
          <TurnsSection />
        </section>
        <section {...pane("sheets")}>
          <SheetStandard model={sample => (
            <Models sample={sample} models={state.draft.models} set={(models: SystemModel[]) => change(d => ({ ...d, models }))} />
          )} />
          <Bestiaries />
        </section>
        <section {...pane("rolls")}><RollsPart /></section>
        <section {...pane("damage")}><DamagePart /></section>
        <section {...pane("health")}><HealthPart /></section>
        <section {...pane("effects")}><EffectsSection /></section>
        <section {...pane("lists")}><ListsSection /></section>
        <section {...pane("kinds")}><KindsSection /></section>
        <section {...pane("actions")}><ActionsSection /><CreationSection /></section>
        <section {...pane("resources")}><ResourceEditor /></section>
        <section {...pane("tokens")}><TokensSection /></section>
        <section {...pane("macros")}><Macros macros={state.draft.macros} set={(macros: SystemMacro[]) => change(d => ({ ...d, macros }))} /></section>
      </SystemProvider>
      <section {...pane("shelf")}>
        <Shelf edit={(d, o) => load(d, o)} />
      </section>
    </div>
  );
}

function Toolbar({ draft, from = "", origin, dirty, load, setOrigin }: {
  draft: Draft; from?: string; origin: Origin; dirty: boolean; load: (d: Draft, o: Origin, ask?: boolean, from?: string) => void; setOrigin: (o: Origin) => void;
}) {
  const t = useT();
  const picker = useRef<HTMLInputElement>(null);
  const [opening, setOpening] = useState(false);
  const fromComputer = useAction(async (file: File) => { load(fromFile(await readDropped(file)), NO_ORIGIN, true, file.name); }, e => e.message);
  const other = otherName(from, draft.system);
  const replace = dirty ? { question: t("workshop.replaceAsk"), yes: t("workshop.replace") } : undefined;
  return (
    <div className="workshop-toolbar">
      <ActionButton className="grey-button" confirm={replace} act={() => load(emptyDraft(), NO_ORIGIN, false)}>{t("workshop.new")}</ActionButton>
      <button type="button" className="grey-button" onClick={() => setOpening(true)}>{t("workshop.open")}</button>
      <button type="button" className="grey-button" onClick={() => picker.current?.click()}>{t("workshop.openFile")}</button>
      <input ref={picker} type="file" accept="application/json,.json,.txt" hidden
             onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void fromComputer.run(f); }} />
      <InlineNotice notice={fromComputer.notice} />
      {other && <small className="system-load-other" role="note">{t("systems.otherName", { file: other, name: draft.system.name })}</small>}
      <span className="workshop-toolbar-gap" />
      <label className="workshop-share" title={t("systemShop.shareHint")}>
        <input type="checkbox" checked={origin.shared} onChange={e => setOrigin({ ...origin, shared: e.target.checked })} /> {t("workshop.share")}
      </label>
      <ActionButton className="gold-button" act={async () => {
        const id = await saveSystemFile(draft, origin);
        load(draft, { ...origin, assetId: id }, false);
        return { kind: "ok", text: t("workshop.saved") };
      }}>{t("workshop.save")}</ActionButton>
      <ActionButton className="grey-button" act={() => downloadSystem(draft)}>{t("workshop.download")}</ActionButton>
      {opening && <OpenDialog onClose={() => setOpening(false)} onOpen={(d, o, name) => { load(d, o, true, name); setOpening(false); }} />}
    </div>
  );
}

function OpenDialog({ onClose, onOpen }: { onClose: () => void; onOpen: (d: Draft, o: Origin, name: string) => void }) {
  const t = useT();
  const { data: files, error } = useLoad(myJsonFiles, []);
  const open = useAction(async (a: LibItem) => {
    const { file } = await readLibrarySystem(a);
    onOpen(fromFile(file), { assetId: a.asset_id, shared: a.share_rule === "all" }, nameOf(a));
  }, e => e.message);
  return (
    <Modal label={t("systemShop.openTitle")} onClose={onClose}>
      <h2>{t("systemShop.openTitle")}</h2>
      {error && <p className="empty-msg">{t("list.failed", { error: error.message })}</p>}
      <InlineNotice notice={open.notice} />
      {files && !files.length && <p className="empty-msg">{t("workshop.noJson")}</p>}
      <ul className="profile-list workshop-open-list">
        {files?.map(a => (
          <li key={a.asset_id}>
            <button type="button" className="grey-button" disabled={open.busy} onClick={() => void open.run(a)}>{nameOf(a)}</button>
          </li>
        ))}
      </ul>
      <button type="button" className="grey-button" onClick={onClose}>{t("common.close")}</button>
    </Modal>
  );
}
