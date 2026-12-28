// Bestiaries.tsx — System -> Sheets -> Bestiaries: the files the game's monsters come from, never kept on our server. The system
// names some that anyone can open (a link, or one on the bestiary shelf: a private file of yours goes there if you say so); a table
// adds its own, which loading the system again leaves alone. A dropped file is kept in your cloud. Finding and placing monsters is
// the Bestiary tab's.
import { useState } from "react";
import { BESTIARY, MAX_BESTIARIES, bestiariesOf, bestiaryKey, cleanSystem, readBestiary, sharedOf, sourceOf, type BestiarySource, type System } from "@criticaltable/shared";
import { api } from "../../../shared/api";
import { bestiaryStates, linkedBestiary, otherSystem, ownBestiary, sourceOfItem, whereIs } from "../../../shared/bestiaryFile";
import { saveToCloud, saveToCloudOnce } from "../../../shared/cloudSave";
import { docUrl } from "../../../shared/docs";
import { myLibrary, titleOfLink } from "../../../shared/library";
import { ActionButton } from "../../../ui/ActionButton";
import { InlineNotice } from "../../../ui/InlineNotice";
import { FileSource } from "../../../ui/files/FileSource";
import type { Notice } from "../../../ui/useAction";
import { useLoad } from "../../../ui/useLoad";
import { Section } from "../drawer/Section";
import { useSystem } from "./systemSource";
import { t } from "../../../i18n/i18n";

const fileName = (name: string) => `${name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "bestiary"}.json`;
const nameIn = (b: BestiarySource) => ("link" in b ? titleOfLink(b.link) : b.title);
const butOwn = (s: System, key: string) => (s.ownBestiaries ?? []).filter(b => bestiaryKey(b) !== key);
const butShared = (s: System, key: string) => (s.bestiaries ?? []).filter(b => bestiaryKey(sourceOf(b)) !== key);

type Own = Extract<BestiarySource, { asset: number }>;

export function Bestiaries() {
  const { system, get, setSystem, atTable, session } = useSystem();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [ask, setAsk] = useState<Own | null>(null);            // a private file of yours, to share or leave out
  const shared = system.bestiaries ?? [], own = system.ownBestiaries ?? [], all = bestiariesOf(system);
  const change = (f: (s: System) => Partial<System>) => { const now = get().system; return setSystem(cleanSystem({ ...now, ...f(now) })); };
  const has = (list: BestiarySource[] | undefined, key: string) => !!list?.some(b => bestiaryKey(b) === key);

  // the library files among them: whether they can still be opened
  const assets = all.flatMap(b => ("asset" in b ? [b.asset] : []));
  const { data: states } = useLoad(() => (assets.length ? bestiaryStates(assets, session) : Promise.resolve([])), [assets.join(","), session]);

  const room = () => {
    const now = get().system;
    if (((atTable ? now.ownBestiaries : now.bestiaries)?.length ?? 0) >= MAX_BESTIARIES) throw new Error(t("bestiaries.full", { n: MAX_BESTIARIES }));
  };
  const add = async (at: BestiarySource) => {
    setNotice(null);
    if (has(bestiariesOf(get().system), bestiaryKey(at))) return setAsk(null);
    room();
    if (!atTable && "asset" in at) {                           // everyone who loads the system has to be able to open it
      const state = (await bestiaryStates([at.asset]))[0];
      if (!state?.shelf) {
        if (!state?.mine) throw new Error(t("bestiaries.gone"));
        await ownBestiary(at.asset, at.title);                 // it says so when it isn't one
        return setAsk(at);
      }
    }
    const file = "link" in at ? await linkedBestiary(at.link, true) : await ownBestiary(at.asset, at.title);     // it says so when it isn't one
    await change(s => (atTable ? { ownBestiaries: [...(s.ownBestiaries ?? []), at] } : { bestiaries: [...(s.bestiaries ?? []), sharedOf(at)] }));
    setAsk(null);
    const name = file.name || nameIn(at);
    setNotice(otherSystem(file, get().system.name) ? { kind: "info", ms: 10000, text: t("bestiary.madeFor", { name, system: file.system }) } : { kind: "ok", text: t("bestiaries.added", { name }) });
  };
  /** One of your library: the server reads it, so one kept only in this browser can't be used. */
  const pick = async (id: number) => {
    if ((await myLibrary()).find(a => a.asset_id === id)?.provider === "browser") throw new Error(t("bestiaries.needsCloud"));
    await add(await whereIs(id));
  };
  const dropped = async (f: File): Promise<Notice | void> => {
    setNotice(null);
    room();
    if (f.size > BESTIARY.bytes * 4 || !readBestiary(await f.text(), f.name)) throw new Error(t("bestiary.notOne"));
    const asset = await saveToCloudOnce(f, true);
    if (!asset) return { kind: "info", ms: 8000, text: t("bestiaries.needsCloud") };
    await api.post("/api/media/json-kind", { asset_id: asset, kind: "bestiary" });
    await add({ asset, title: f.name });
  };
  const share = async (at: Own) => {
    await api.post("/api/media/json-kind", { asset_id: at.asset, kind: "bestiary" });
    await api.post("/api/media/updateShareRule", { asset_id: at.asset, share_rule: "all" });
    await add(at);
  };
  const without = (b: BestiarySource) => { const key = bestiaryKey(b); return change(s => ({ ownBestiaries: butOwn(s, key), bestiaries: butShared(s, key) })); };
  /** Whether the system's file names it too, for the next table that loads it. */
  const inFile = (b: BestiarySource, on: boolean) => {
    const now = get().system, to = on ? now.bestiaries : now.ownBestiaries, key = bestiaryKey(b);
    if ((to?.length ?? 0) >= MAX_BESTIARIES) return setNotice({ kind: "err", text: t("bestiaries.full", { n: MAX_BESTIARIES }) });
    void change(s => (on ? { bestiaries: [...butShared(s, key), sharedOf(b)], ownBestiaries: butOwn(s, key) } : { bestiaries: butShared(s, key), ownBestiaries: [...butOwn(s, key), b] }));
  };
  /** Someone else's file into the master's own cloud, used from there on: it stays if theirs goes. */
  const keepCopy = async (b: BestiarySource): Promise<Notice | void> => {
    const had = get().system.ownBestiaries ?? [], key = bestiaryKey(b);
    if (had.length >= MAX_BESTIARIES && !has(had, key)) return { kind: "err", text: t("bestiaries.full", { n: MAX_BESTIARIES }) };
    const file = "link" in b ? await linkedBestiary(b.link, true) : await ownBestiary(b.asset, b.title), title = fileName(file.name || nameIn(b).replace(/\.(json|txt)$/i, ""));
    const asset = await saveToCloud(new File([JSON.stringify(file)], title, { type: "application/json" }));
    if (!asset) return { kind: "info", ms: 8000, text: t("bestiaryShop.connectCloud") };
    await api.post("/api/media/json-kind", { asset_id: asset, kind: "bestiary" });
    await change(s => ({ ownBestiaries: [...butOwn(s, key), { asset, title, of: key }] }));
    return { kind: "ok", text: t("bestiaries.kept", { name: title }) };
  };

  return (
    <Section id="system-bestiaries" title={t("systems.part.bestiaries")}>
      <div className="system-form system-files">
        <FileSource help={{ href: docUrl("bestiary-file.md"), text: t("bestiaries.hint") }}
                    closed={!!ask || (atTable ? own : shared).length >= MAX_BESTIARIES}
                    accept="application/json,.json,text/plain,.txt" dropText={t("sheetStd.drop")} onFile={dropped}
                    library={{ kinds: ["json"], made: "bestiary", onPick: pick,
                               shelf: { kind: "bestiary", label: t("bestiaries.fromShelf"), empty: t("bestiaryShop.shelfEmpty"), pick: a => add(sourceOfItem(a)) } }}
                    list={all.map(b => {
          const key = bestiaryKey(b), title = nameIn(b), state = "asset" in b ? states?.find(x => x.asset === b.asset) : undefined;
          const named = shared.some(x => bestiaryKey(sourceOf(x)) === key), gone = state?.open === false;
          return (
            <div key={key} className="td-sheet-file bestiary-source">
              <span className="asset-type">JSON</span><span title={"link" in b ? b.link : title}>{title}</span>
              {gone && <small className="error-msg">{t("bestiaries.gone")}</small>}
              {atTable && ("link" in b || named || state?.shelf) &&
                <label title={t("bestiaries.inFileHint")}><input type="checkbox" checked={named} onChange={e => inFile(b, e.target.checked)} /> {t("bestiaries.inFile")}</label>}
              {atTable && ("link" in b || (state?.shelf && !state.mine)) &&
                <ActionButton className="grey-button btn-compact" title={t("bestiaries.keepHint")} act={() => keepCopy(b)}>{t("bestiaries.keep")}</ActionButton>}
              <button type="button" className="drawer-close" title={t("common.remove")} aria-label={t("drawer.removeNamed", { name: title })}
                      onClick={() => { setNotice(null); void without(b); }}>×</button>
            </div>
          );
        })}>
          {ask && (
            <div className="system-files-ask" role="group" aria-label={ask.title}>
              <p>{t("bestiaries.shareAsk", { name: ask.title })}</p>
              <small>{t("bestiaries.shareHint")}</small>
              <div className="modal-actions">
                <button type="button" className="grey-button" onClick={() => setAsk(null)}>{t("common.no")}</button>
                <ActionButton className="gold-button" act={() => share(ask)}>{t("bestiaries.share")}</ActionButton>
              </div>
            </div>
          )}
          <InlineNotice notice={notice} />
        </FileSource>
        <a className="drawer-hint" href="/bestiary-workshop.html" target="_blank" rel="noopener">{t("bestiary.makeOne")}</a>
      </div>
    </Section>
  );
}
