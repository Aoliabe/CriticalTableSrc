// Bestiaries.tsx — System -> Sheets -> Bestiaries: the files the game's monsters come from. The system names some by link; a table
// adds its own, which loading the system again leaves alone. Finding and placing monsters is the Bestiary tab's.
import { useState } from "react";
import { MAX_BESTIARIES, bestiariesOf, bestiaryKey, cleanFileLink, cleanSystem, type Bestiary, type BestiarySource, type System } from "@criticaltable/shared";
import { api } from "../../../shared/api";
import { linkedBestiary, otherSystem, ownBestiary, whereIs } from "../../../shared/bestiaryFile";
import { saveToCloud } from "../../../shared/cloudSave";
import { docUrl } from "../../../shared/docs";
import { titleOfLink } from "../../../shared/library";
import { ActionButton } from "../../../ui/ActionButton";
import { InlineNotice } from "../../../ui/InlineNotice";
import { LibraryRow } from "../../../ui/files/LibraryRow";
import type { Notice } from "../../../ui/useAction";
import { Section } from "../drawer/Section";
import { useSystem } from "./systemSource";
import { t } from "../../../i18n/i18n";

const fileName = (name: string) => `${name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "bestiary"}.json`;

export function Bestiaries() {
  const { system, get, setSystem, atTable } = useSystem();
  const [notice, setNotice] = useState<Notice | null>(null);
  const links = system.bestiaries ?? [], own = system.ownBestiaries ?? [];
  const change = (f: (s: System) => Partial<System>) => { const now = get().system; return setSystem(cleanSystem({ ...now, ...f(now) })); };

  const add = async (id: number) => {
    setNotice(null);
    const at = await whereIs(id), now = get().system;
    if (!("link" in at) && !atTable) throw new Error(t("bestiaries.onlyLinks"));     // others can't open a file of your cloud
    if (bestiariesOf(now).some(b => bestiaryKey(b) === bestiaryKey(at))) return;
    if ((atTable ? now.ownBestiaries : now.bestiaries ?? [])?.length === MAX_BESTIARIES) throw new Error(t("bestiaries.full", { n: MAX_BESTIARIES }));
    const file = "link" in at ? await linkedBestiary(at.link, true) : await ownBestiary(at.asset, at.title);     // it says so when it isn't one
    await change(s => (atTable ? { ownBestiaries: [...(s.ownBestiaries ?? []), at] } : "link" in at ? { bestiaries: [...(s.bestiaries ?? []), at.link] } : {}));
    said(file, "link" in at ? titleOfLink(at.link) : at.title);
  };
  const said = (file: Bestiary, title: string) => {
    const name = file.name || title;
    setNotice(otherSystem(file, get().system.name) ? { kind: "info", ms: 10000, text: t("bestiary.madeFor", { name, system: file.system }) } : { kind: "ok", text: t("bestiaries.added", { name }) });
  };
  const without = (b: BestiarySource) => change(s => ({
    ownBestiaries: s.ownBestiaries?.filter(x => bestiaryKey(x) !== bestiaryKey(b)),
    ...("link" in b ? { bestiaries: s.bestiaries?.filter(l => l !== b.link) } : {}),
  }));
  /** Whether the system's file names it too, for the next table that loads it. */
  const inFile = (link: string, on: boolean) => {
    const now = get().system, to = on ? now.bestiaries : now.ownBestiaries;
    if ((to?.length ?? 0) >= MAX_BESTIARIES) return setNotice({ kind: "err", text: t("bestiaries.full", { n: MAX_BESTIARIES }) });
    void change(s => {
      const bestiaries = (s.bestiaries ?? []).filter(l => l !== link), ownBestiaries = (s.ownBestiaries ?? []).filter(b => bestiaryKey(b) !== link);
      return on ? { bestiaries: [...bestiaries, link], ownBestiaries } : { bestiaries, ownBestiaries: [...ownBestiaries, { link }] };
    });
  };
  /** A link's file into the master's own cloud, used from there on: it stays if the link goes. */
  const keepCopy = async (link: string): Promise<Notice | void> => {
    const now = get().system, had = now.ownBestiaries ?? [];
    if (had.length >= MAX_BESTIARIES && !had.some(b => bestiaryKey(b) === link)) return { kind: "err", text: t("bestiaries.full", { n: MAX_BESTIARIES }) };
    const file = await linkedBestiary(link, true), title = fileName(file.name || titleOfLink(link).replace(/\.(json|txt)$/i, ""));
    const asset = await saveToCloud(new File([JSON.stringify(file)], title, { type: "application/json" }));
    if (!asset) return { kind: "info", ms: 8000, text: t("bestiaryShop.connectCloud") };
    await api.post("/api/media/json-kind", { asset_id: asset, kind: "bestiary" });
    await change(s => ({ ownBestiaries: [...(s.ownBestiaries ?? []).filter(b => bestiaryKey(b) !== link), { asset, title, of: link }] }));
    return { kind: "ok", text: t("bestiaries.kept", { name: title }) };
  };

  return (
    <Section id="system-bestiaries" title={t("systems.part.bestiaries")}>
      <div className="system-form system-files">
        <p className="drawer-hint"><a href={docUrl("bestiary-file.md")} target="_blank" rel="noopener">{t("bestiaries.hint")}</a></p>
        {bestiariesOf(system).map(b => {
          const title = "link" in b ? titleOfLink(b.link) : b.title;
          return (
            <div key={bestiaryKey(b)} className="td-sheet-file bestiary-source">
              <span className="asset-type">JSON</span><span title={"link" in b ? b.link : b.of ?? b.title}>{title}</span>
              {atTable && "link" in b && (<>
                <label title={t("bestiaries.inFileHint")}><input type="checkbox" checked={links.includes(b.link)} onChange={e => inFile(b.link, e.target.checked)} /> {t("bestiaries.inFile")}</label>
                <ActionButton className="grey-button btn-compact" title={t("bestiaries.keepHint")} act={() => keepCopy(b.link)}>{t("bestiaries.keep")}</ActionButton>
              </>)}
              <button type="button" className="drawer-close" title={t("common.remove")} aria-label={t("drawer.removeNamed", { name: title })}
                      onClick={() => { setNotice(null); void without(b); }}>×</button>
            </div>
          );
        })}
        {(atTable ? own : links).length < MAX_BESTIARIES && (atTable ? <LibraryRow kinds={["json"]} made="bestiary" onPick={add} /> : <LinkOnly add={async link => {
          const file = await linkedBestiary(link, true);
          await change(s => ({ bestiaries: [...(s.bestiaries ?? []), link] }));
          said(file, titleOfLink(link));
        }} />)}
        <InlineNotice notice={notice} />
        <a className="drawer-hint" href="/bestiary-workshop.html" target="_blank" rel="noopener">{t("bestiary.makeOne")}</a>
      </div>
    </Section>
  );
}

/** In a system file only links go: others can't open a file of the maker's cloud. */
function LinkOnly({ add }: { add: (link: string) => Promise<void> }) {
  const [text, setText] = useState(""), link = cleanFileLink(text), bad = !!text.trim() && !link;
  return (<>
    <div className="fp-row">
      <input className="session-input-text" value={text} placeholder="https://" aria-label={t("gm.bestiaryLink")} aria-invalid={bad} onChange={e => setText(e.target.value)} />
      <ActionButton className="grey-button" disabled={!link} act={async () => { await add(link); setText(""); }}>{t("bestiary.addNone")}</ActionButton>
    </div>
    <p className={bad ? "drawer-hint error-msg" : "drawer-hint"}>{t(bad ? "bestiaryShop.notLink" : "gm.bestiaryLink.hint")}</p>
  </>);
}
