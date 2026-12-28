// Bestiaries.tsx — System -> Sheets -> Bestiaries: the files the game's monsters come from, never kept on our server. The system
// names some that anyone can open (a link, or one on the bestiary shelf); a table adds its own, which loading the system again
// leaves alone. Finding and placing monsters is the Bestiary tab's.
import { useState } from "react";
import { MAX_BESTIARIES, bestiariesOf, bestiaryKey, cleanSystem, sharedOf, sourceOf, type BestiarySource, type System } from "@criticaltable/shared";
import { api } from "../../../shared/api";
import { bestiaryStates, linkedBestiary, otherSystem, ownBestiary, sourceOfItem, whereIs } from "../../../shared/bestiaryFile";
import { saveToCloud } from "../../../shared/cloudSave";
import { docUrl } from "../../../shared/docs";
import { titleOfLink } from "../../../shared/library";
import { ActionButton } from "../../../ui/ActionButton";
import { InlineNotice } from "../../../ui/InlineNotice";
import { LibraryRow } from "../../../ui/files/LibraryRow";
import { ShelfPick } from "../../../ui/files/ShelfPick";
import type { Notice } from "../../../ui/useAction";
import { useLoad } from "../../../ui/useLoad";
import { Section } from "../drawer/Section";
import { useSystem } from "./systemSource";
import { t } from "../../../i18n/i18n";

const fileName = (name: string) => `${name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "bestiary"}.json`;
const nameIn = (b: BestiarySource) => ("link" in b ? titleOfLink(b.link) : b.title);
const butOwn = (s: System, key: string) => (s.ownBestiaries ?? []).filter(b => bestiaryKey(b) !== key);
const butShared = (s: System, key: string) => (s.bestiaries ?? []).filter(b => bestiaryKey(sourceOf(b)) !== key);

export function Bestiaries() {
  const { system, get, setSystem, atTable, session } = useSystem();
  const [notice, setNotice] = useState<Notice | null>(null);
  const shared = system.bestiaries ?? [], own = system.ownBestiaries ?? [], all = bestiariesOf(system);
  const change = (f: (s: System) => Partial<System>) => { const now = get().system; return setSystem(cleanSystem({ ...now, ...f(now) })); };
  const has = (list: BestiarySource[] | undefined, key: string) => !!list?.some(b => bestiaryKey(b) === key);

  // the library files among them: whether they can still be opened
  const assets = all.flatMap(b => ("asset" in b ? [b.asset] : []));
  const { data: states } = useLoad(() => (assets.length ? bestiaryStates(assets, session) : Promise.resolve([])), [assets.join(","), session]);

  const add = async (at: BestiarySource) => {
    setNotice(null);
    const now = get().system, key = bestiaryKey(at);
    if (has(bestiariesOf(now), key)) return;
    if (((atTable ? now.ownBestiaries : now.bestiaries)?.length ?? 0) >= MAX_BESTIARIES) throw new Error(t("bestiaries.full", { n: MAX_BESTIARIES }));
    if (!atTable && "asset" in at && !(await bestiaryStates([at.asset]))[0]?.shelf) throw new Error(t("bestiaries.onlyOpen"));     // others can't open it
    const file = "link" in at ? await linkedBestiary(at.link, true) : await ownBestiary(at.asset, at.title);     // it says so when it isn't one
    await change(s => (atTable ? { ownBestiaries: [...(s.ownBestiaries ?? []), at] } : { bestiaries: [...(s.bestiaries ?? []), sharedOf(at)] }));
    const name = file.name || nameIn(at);
    setNotice(otherSystem(file, get().system.name) ? { kind: "info", ms: 10000, text: t("bestiary.madeFor", { name, system: file.system }) } : { kind: "ok", text: t("bestiaries.added", { name }) });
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
        <p className="drawer-hint"><a href={docUrl("bestiary-file.md")} target="_blank" rel="noopener">{t("bestiaries.hint")}</a></p>
        {all.map(b => {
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
        })}
        {(atTable ? own : shared).length < MAX_BESTIARIES && (<>
          <LibraryRow kinds={["json"]} made="bestiary" open={!atTable} onPick={async id => add(await whereIs(id))} />
          {!atTable && <small className="drawer-hint">{t("bestiaries.openHint")}</small>}
          <ShelfPick kind="bestiary" label={t("bestiaries.fromShelf")} empty={t("bestiaryShop.shelfEmpty")} pick={a => add(sourceOfItem(a))} />
        </>)}
        <InlineNotice notice={notice} />
        <a className="drawer-hint" href="/bestiary-workshop.html" target="_blank" rel="noopener">{t("bestiary.makeOne")}</a>
      </div>
    </Section>
  );
}
