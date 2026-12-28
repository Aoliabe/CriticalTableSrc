// ModelSheet.tsx — Game master panel → System → Sheets → Model sheet: the sheet new characters at this table start from ("+ Empty
// sheet" when adding a token; shared/system.ts, SheetModel). A fillable PDF is used as it is: each character writes its own values
// on it. A JSON sheet (or any file the table's converters read, or the sample tried above) is emptied first: the master says which
// sections keep their entries (emptied) and which are the character's own lists, and the empty copy is saved in their cloud.
import { useState } from "react";
import { saveToCloud, saveToCloudOnce } from "../../../shared/cloudSave";
import { emptySheet, keptByDefault } from "../../../shared/sheet/emptySheet";
import type { JsonSheet } from "../../../shared/sheet/json";
import { convertWith } from "../../../shared/sheet/convert";
import { kindList, kindOfFile, nameOf } from "../../../shared/library";
import { FileSource } from "../../../ui/files/FileSource";
import { InlineNotice } from "../../../ui/InlineNotice";
import { ActionButton } from "../../../ui/ActionButton";
import type { Notice } from "../../../ui/useAction";
import { chooseSystem } from "../../store/actions";
import { table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { pagesInLibrary } from "../sheets/sheetValues";
import { KindToggles } from "../tokens/KindToggles";
import { TOKEN_KINDS, type SheetModel, type SheetModels, type TokenKind } from "@criticaltable/shared";
import { t } from "../../../i18n/i18n";

type Draft = { sheet: JsonSheet; keep: Set<number>; name: string };

const fileName = (name: string) => `${name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "model"}.json`;

/** `sample`: a character file just tried with the converters, as they read it. */
export function ModelSheet({ sample }: { sample: JsonSheet | null }) {
  const models = useTable(s => s.system.models), loggedIn = useTable(s => s.loggedIn);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const keep = (next: SheetModels) => chooseSystem({ ...table.getState().system, models: next });
  // each sheet once, with the kinds of token that start from it
  const files = [...new Map(TOKEN_KINDS.flatMap(k => (models[k] ? [[models[k]!.asset, models[k]!] as const] : []))).values()];
  const kindsOf = (asset: number) => TOKEN_KINDS.filter(k => models[k]?.asset === asset);
  const setKinds = (m: SheetModel, kinds: TokenKind[]) => {
    const next: SheetModels = { ...models };
    for (const k of TOKEN_KINDS) if (kinds.includes(k)) next[k] = m; else if (next[k]?.asset === m.asset) delete next[k];
    keep(next);
  };
  /** A new model: for the kinds that have none yet (all of them taken: it takes them all). */
  const setModel = (m: SheetModel) => {
    const free = TOKEN_KINDS.filter(k => !models[k]);
    setKinds(m, free.length ? free : [...TOKEN_KINDS]);
  };

  const start = (sheet: JsonSheet) => {
    setNotice(null);
    setDraft({ sheet, keep: keptByDefault(sheet), name: t("sheetModel.defaultName", { system: sheet.system || table.getState().system.name || "" }).trim() });
  };
  const picked = async (id: number, title: string, type: string) => {
    setNotice(null);
    try {
      const pages = await pagesInLibrary(id, title, type);
      if (type === "json") return start(pages.json!);
      if (!pages.fields.length) return setNotice({ kind: "err", text: t("sheetModel.noFields") });
      setDraft(null);
      setModel({ asset: id, title, type: "pdf" });
      setNotice({ kind: "ok", text: t("sheetModel.set", { name: title }) });
    } catch (err) { setNotice({ kind: "err", text: (err as Error).message || t("sheetStd.couldNotRead") }); }
  };
  /** A dropped JSON is only read (its emptied copy is what's saved); a PDF is the model itself, so it's saved first. */
  const dropped = async (f: File): Promise<Notice | void> => {
    setNotice(null);
    const kind = kindOfFile(f);
    if (kind === "json") return start((await convertWith(table.getState().system.converters, await f.text())).sheet);
    if (kind !== "pdf") throw new Error(t("files.fileDoesnTFitUse", { kinds: kindList(["pdf", "json"]) }));
    const id = await saveToCloudOnce(f);
    if (!id) return { kind: "info", ms: 8000, text: t("files.connectGoogleDriveOnedrive") };
    await picked(id, f.name, kind);
  };
  const save = async (): Promise<Notice | void> => {
    if (!draft) return;
    const file = new File([JSON.stringify(emptySheet(draft.sheet, draft.name, draft.keep), null, 2)], fileName(draft.name), { type: "application/json" });
    const id = await saveToCloud(file);
    if (!id) return { kind: "info", ms: 8000, text: t("files.connectGoogleDriveOnedrive") };
    setModel({ asset: id, title: file.name, type: "json" });
    setDraft(null);
    setNotice({ kind: "ok", text: t("sheetModel.set", { name: file.name }) });
  };
  const flip = (i: number) => setDraft(d => {
    if (!d) return d;
    const keep = new Set(d.keep);
    if (!keep.delete(i)) keep.add(i);
    return { ...d, keep };
  });

  return (
    <FileSource title={t("sheetModel.title")} hint={t("sheetModel.hint")} closed={!!draft || !loggedIn}
                accept="application/pdf,application/json,.json,text/plain,.txt" dropText={t("sheetModel.drop")} onFile={dropped}
                library={{ kinds: ["pdf", "json"], exclude: files.map(m => m.asset), onPick: picked,
                           shelf: { kind: "sheet", label: t("systemShop.fromShelf"), empty: t("workshop.shelfEmpty"), pick: a => picked(a.asset_id, nameOf(a), "json") } }}
                list={<>
      {files.map(m => (
        <div key={m.asset} className="td-sheet-file">
          <span className="asset-type">{m.type.toUpperCase()}</span><span>{m.title}</span>
          <KindToggles on={kindsOf(m.asset)} onChange={k => setKinds(m, k)} label={t("sheetModel.kinds")} />
          <button type="button" className="drawer-close" title={t("common.remove")} aria-label={t("sheetModel.remove")} onClick={() => { setNotice(null); setKinds(m, []); }}>×</button>
        </div>
      ))}
      {sample && !draft && (
        <button type="button" className="grey-button" onClick={() => start(sample)}>{t("sheetModel.fromSample", { name: sample.name })}</button>
      )}
    </>}>
      {draft && (
        <div className="system-files-ask" role="group" aria-label={t("sheetModel.title")}>
          <label>{t("sheetModel.name")} <input className="session-input-text" maxLength={80} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
          <small>{t("sheetModel.sectionsHint")}</small>
          <ul className="model-sections">
            {draft.sheet.sections.map((s, i) => (
              <li key={i}><label>
                <input type="checkbox" checked={draft.keep.has(i)} onChange={() => flip(i)} />
                {s.title || t("sheetModel.untitled")} <small>{t(draft.keep.has(i) ? "sheetModel.kept" : "sheetModel.emptied", { n: s.entries.length })}</small>
              </label></li>
            ))}
          </ul>
          <div className="modal-actions">
            <button type="button" className="grey-button" onClick={() => setDraft(null)}>{t("common.cancel")}</button>
            <ActionButton className="gold-button" act={save}>{t("sheetModel.save")}</ActionButton>
          </div>
        </div>
      )}
      <InlineNotice notice={notice} />
    </FileSource>
  );
}
