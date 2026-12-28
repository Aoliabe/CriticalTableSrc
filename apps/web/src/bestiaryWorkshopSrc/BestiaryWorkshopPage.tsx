// BestiaryWorkshopPage.tsx — the bestiary workshop (bestiary-workshop.html): a game's monsters made into one file (shared
// bestiary.ts), each with its sheet filled in from the system's model, and the shelf of bestiaries others made public. What's
// being made is kept in this browser until it's saved (in its database: a whole game's monsters are too big for localStorage).
import { useCallback, useEffect, useRef, useState } from "react";
import { LIMITS, type Monster } from "@criticaltable/shared";
import { useT } from "../i18n/i18n";
import { ProfilePicture } from "../profileSrc/ProfilePicture";
import type { Me } from "../profileSrc/account/AccountPanel";
import { Refused, api } from "../shared/api";
import { getAsset, putAsset } from "../shared/assetStore";
import { docUrl } from "../shared/docs";
import { rememberUser } from "../shared/auth";
import { nameOf, type LibItem } from "../shared/library";
import { myJsonFiles } from "../systemWorkshopSrc/files";
import { ActionButton, Confirm } from "../ui/ActionButton";
import { InlineNotice } from "../ui/InlineNotice";
import { Modal } from "../ui/Modal";
import { useAction } from "../ui/useAction";
import { useHash } from "../ui/useHash";
import { useLoad } from "../ui/useLoad";
import { readGame, type Game } from "../shared/game";
import { NO_ORIGIN, downloadBestiary, emptyDraft, fromBestiary, keptDraft, readBestiaryFile, readLibraryBestiary, saveBestiary, withMore, type Draft, type Origin } from "./files";
import { MonsterEditor } from "./MonsterEditor";
import { Monsters } from "./Monsters";
import { Shelf } from "./Shelf";

export function BestiaryWorkshopPage() {
  const t = useT();
  const { data: me, error } = useLoad(async () => {
    const who = await api.get<Me>("/api/me");
    rememberUser(who.id);
    return { who, left: await kept() };
  }, []);
  const stranger = error instanceof Refused && error.status === 401;
  useEffect(() => {
    if (!stranger) return;
    localStorage.removeItem("ownerId");
    location.replace("login.html");
  }, [stranger]);

  if (me) return <Workshop me={me.who} left={me.left} />;
  if (stranger || !error) return null;
  return <p className="page-container" role="alert">{t("profile.loadFailed", { error: error.message })} <a href="bestiary-workshop.html">{t("common.tryAgain")}</a></p>;
}

type Kept = { draft: Draft; origin: Origin; dirty: boolean };
const KEPT = "bestiaryWorkshop";
async function kept(): Promise<Kept> {
  try {
    const k = JSON.parse(await (await getAsset(KEPT))?.text() ?? "") as Kept, draft = keptDraft(k?.draft);
    if (draft && k.origin) return { ...k, draft };
  } catch { /* a new one, then */ }
  return { draft: emptyDraft(), origin: NO_ORIGIN, dirty: false };
}

/** What's in the editor: a monster, or a new one (null). `n`: another opening, another form. */
type Editing = { monster: Monster | null; n: number };

function Workshop({ me, left }: { me: Me; left: Kept }) {
  const t = useT();
  useEffect(() => { document.title = t("bestiaryShop.title"); });
  const shelf = useHash() === "shelf";
  const [state, setState] = useState<Kept>(left);
  const [asking, setAsking] = useState<Omit<Kept, "dirty"> | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null), [next, setNext] = useState<Editing | null>(null);
  const [typing, setTyping] = useState(false);
  const [stays, setStays] = useState(true);                       // false: this browser can't keep it
  const [kept, setKept] = useState(state);                       // what the browser has by now
  useEffect(() => {
    if (state === kept) return;
    const wait = setTimeout(() => {
      putAsset(KEPT, new Blob([JSON.stringify(state)])).then(() => { setKept(state); setStays(true); }, () => setStays(false));
    }, 400);
    return () => clearTimeout(wait);
  }, [state, kept]);
  const loses = typing || (state !== kept && state.dirty);
  useEffect(() => {
    if (!loses) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, [loses]);

  const { draft, origin, dirty } = state;
  const change = useCallback((f: (d: Draft) => Draft) => setState(s => ({ ...s, draft: f(s.draft), dirty: true })), []);
  const game = useLoad(async () => (draft.rules ? monstersFirst(await readGame(draft.rules.assetId, draft.rules.title)) : null), [draft.rules?.assetId]);
  const close = () => { setEditing(null); setNext(null); setTyping(false); };
  // the system it was being made with stays, when it's for the same one
  const put = (d: Draft, o: Origin) => {
    setState(s => ({ draft: { ...d, ...(!d.rules && s.draft.rules && s.draft.system === d.system ? { rules: s.draft.rules } : {}) }, origin: o, dirty: false }));
    close();
    location.hash = "monsters";
  };
  const load = (d: Draft, o: Origin, ask = true) => (ask && (dirty || typing) ? setAsking({ draft: d, origin: o }) : put(d, o));
  const open = (monster: Monster | null) => {
    const to = { monster, n: Date.now() };
    if (typing) setNext(to); else { setEditing(to); setNext(null); }
  };
  const done = (made: unknown) => {
    const was = editing?.monster ?? null;
    change(d => {
      const i = was ? d.monsters.indexOf(was) : -1, others = d.monsters.filter(m => m !== was), [m] = withMore(others, [{ ...(made as object), id: was?.id }]);         // a new name, the same monster
      if (!m) return d;
      return { ...d, monsters: i < 0 ? [...others, m] : [...others.slice(0, i), m, ...others.slice(i)] };
    });
    close();
  };
  const set = (f: (all: Monster[]) => Monster[]) => {
    change(d => ({ ...d, monsters: f(d.monsters) }));
    if (editing?.monster && !f(draft.monsters).includes(editing.monster)) close();
  };

  return (
    <div className="page-container workshop-page bestiary-workshop">
      <header className="profile-header">
        <ProfilePicture userId={me.id} />
        <div className="profile-user">{me.displayName || t("profile.noName")}</div>
        <div className="profile-header-actions">
          <a className="grey-button workshop-back" href="profile.html#create">← {t("workshop.back")}</a>
          <a className="grey-button workshop-back" href={docUrl("bestiary-file.md")} target="_blank" rel="noopener">{t("workshop.guide")}</a>
        </div>
      </header>
      <h1 className="workshop-title">{t("bestiaryShop.title")}</h1>

      <nav className="profile-tabs" role="tablist">
        <a href="#monsters" className={shelf ? "profile-tab" : "profile-tab active"} role="tab" aria-selected={!shelf}>{t("bestiaryShop.tab.monsters")}</a>
        <a href="#shelf" className={shelf ? "profile-tab active" : "profile-tab"} role="tab" aria-selected={shelf}>{t("workshop.tab.shelf")}</a>
      </nav>

      {asking && (
        <p className="workshop-asking">
          <Confirm question={t("workshop.replaceAsk")} yes={t("workshop.replace")}
                   onYes={() => { put(asking.draft, asking.origin); setAsking(null); }} onNo={() => setAsking(null)} />
        </p>
      )}
      <section className="profile-panel" role="tabpanel" hidden={shelf}>
        <Toolbar draft={draft} origin={origin} dirty={dirty || typing} typing={typing} load={load} saved={id => setState(s => ({ ...s, origin: { ...s.origin, assetId: id }, dirty: false }))}
                 setOrigin={o => setState(s => ({ ...s, origin: o, dirty: true }))} />
        <div className="workshop-sheet-fields bestiary-about">
          <label>{t("bestiaryShop.name")}
            <input className="session-input-text" maxLength={LIMITS.systemName} value={draft.name} onChange={e => { const name = e.target.value; change(d => ({ ...d, name })); }} />
          </label>
          <SystemPick draft={draft} pick={async rules => {
            const name = rules ? (await readGame(rules.assetId, rules.title)).name : undefined;
            change(d => ({ ...d, rules, ...(name ? { system: name } : {}) }));
          }} />
          {game.error && <span className="error-msg" role="alert">{game.error.message}</span>}
        </div>
        {!stays && <p className="error-msg" role="alert">{t("bestiaryShop.notKept")}</p>}
        <div className="bestiary-shop">
          <Monsters monsters={draft.monsters} at={editing?.monster ?? null} open={open} set={set} />
          <div className="bestiary-shop-editor">
            {next && (
              <p className="workshop-asking">
                <Confirm question={t("bestiaryShop.dropAsk")} yes={t("bestiaryShop.drop")} onYes={() => { setTyping(false); setEditing(next); setNext(null); }} onNo={() => setNext(null)} />
              </p>
            )}
            {editing ? <MonsterEditor key={editing.n} monster={editing.monster} game={game.data ?? null} done={done} cancel={close} dirty={setTyping} />
              : <p className="empty-msg">{t(draft.rules ? "bestiaryShop.pickOne" : "bestiaryShop.pickSystem")}</p>}
          </div>
        </div>
      </section>
      <section className="profile-panel" role="tabpanel" hidden={!shelf}>
        <Shelf edit={(d, o) => load(d, o)} />
      </section>
    </div>
  );
}

/** The monsters' model sheet before the others. */
const monstersFirst = (g: Game): Game => ({ ...g, models: [...g.models].sort((a, b) => Number(b.for.includes("monster")) - Number(a.for.includes("monster"))) });

/** The system file of your library whose model sheets, lists and saved actions the monsters are made with. */
function SystemPick({ draft, pick }: { draft: Draft; pick: (r: Draft["rules"]) => Promise<void> }) {
  const t = useT();
  const { data: files } = useLoad(myJsonFiles, []);
  const list = (files ?? []).filter(a => a.json_kind === "system" || !a.json_kind).sort((a, b) => Number(!a.json_kind) - Number(!b.json_kind)), now = draft.rules;
  const work = useAction(async (r: Draft["rules"]) => { await pick(r); }, e => e.message);
  return (
    <label title={t("bestiaryShop.systemHint")}>{t("bestiaryShop.system")}
      <select className="select-dropdown" value={now?.assetId ?? ""} disabled={work.busy}
              onChange={e => { const a = list.find(x => x.asset_id === Number(e.target.value)); void work.run(a ? { assetId: a.asset_id, title: nameOf(a) } : undefined); }}>
        <option value="">—</option>
        {now && !list.some(a => a.asset_id === now.assetId) && <option value={now.assetId}>{now.title}</option>}
        {list.map(a => <option key={a.asset_id} value={a.asset_id}>{nameOf(a)}</option>)}
      </select>
      {draft.system && <small>{t("bestiaryShop.madeFor", { system: draft.system })}</small>}
      <InlineNotice notice={work.notice} />
    </label>
  );
}

function Toolbar({ draft, origin, dirty, typing, load, saved, setOrigin }: {
  draft: Draft; origin: Origin; dirty: boolean; typing: boolean; load: (d: Draft, o: Origin, ask?: boolean) => void; saved: (id: number) => void; setOrigin: (o: Origin) => void;
}) {
  const t = useT();
  const picker = useRef<HTMLInputElement>(null);
  const [opening, setOpening] = useState(false);
  const fromComputer = useAction(async (file: File) => { load(fromBestiary(await readBestiaryFile(file)), NO_ORIGIN); }, e => e.message);
  const replace = dirty ? { question: t("workshop.replaceAsk"), yes: t("workshop.replace") } : undefined;
  return (
    <div className="workshop-toolbar">
      <ActionButton className="grey-button" confirm={replace} act={() => load({ ...emptyDraft(), system: draft.system, rules: draft.rules }, NO_ORIGIN, false)}>{t("workshop.new")}</ActionButton>
      <button type="button" className="grey-button" onClick={() => setOpening(true)}>{t("workshop.open")}</button>
      <button type="button" className="grey-button" onClick={() => picker.current?.click()}>{t("workshop.openFile")}</button>
      <input ref={picker} type="file" accept="application/json,.json,.txt" hidden
             onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void fromComputer.run(f); }} />
      <InlineNotice notice={fromComputer.notice} />
      <span className="workshop-toolbar-gap" />
      <label className="workshop-share" title={t("systemShop.shareHint")}>
        <input type="checkbox" checked={origin.shared} onChange={e => setOrigin({ ...origin, shared: e.target.checked })} /> {t("workshop.share")}
      </label>
      <ActionButton className="gold-button" act={async () => {
        saved(await saveBestiary(draft, origin));
        return { kind: "ok", text: t(typing ? "bestiaryShop.savedBut" : "workshop.saved") };
      }}>{t("workshop.save")}</ActionButton>
      <ActionButton className="grey-button" act={() => downloadBestiary(draft)}>{t("workshop.download")}</ActionButton>
      {opening && <OpenDialog onClose={() => setOpening(false)} onOpen={(d, o) => { load(d, o); setOpening(false); }} />}
    </div>
  );
}

function OpenDialog({ onClose, onOpen }: { onClose: () => void; onOpen: (d: Draft, o: Origin) => void }) {
  const t = useT();
  const { data, error } = useLoad(myJsonFiles, []);
  const files = data?.filter(a => a.json_kind === "bestiary" || !a.json_kind);
  const open = useAction(async (a: LibItem) => onOpen(fromBestiary(await readLibraryBestiary(a)), { assetId: a.asset_id, shared: a.share_rule === "all" }), e => e.message);
  return (
    <Modal label={t("bestiaryShop.openTitle")} onClose={onClose}>
      <h2>{t("bestiaryShop.openTitle")}</h2>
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
