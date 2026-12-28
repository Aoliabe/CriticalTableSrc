// Models.tsx — System workshop → Sheets → model sheets: the sheets new characters start from, carried inside the system file (a
// table that loads it keeps them in its master's cloud). Taken from the sample tried above, a JSON file dropped or of yours, or the
// sheet shelf; emptied first: the maker says which sections keep their entries (emptied) and which are each character's own lists.
import { useState } from "react";
import { TOKEN_KINDS, type SystemModel, type TokenKind } from "@criticaltable/shared";
import { useT } from "../i18n/i18n";
import { libText } from "../shared/libCache";
import { convertWith } from "../shared/sheet/convert";
import { emptySheet, keptByDefault } from "../shared/sheet/emptySheet";
import type { JsonSheet } from "../shared/sheet/json";
import { InlineNotice } from "../ui/InlineNotice";
import { FileSource } from "../ui/files/FileSource";
import type { Notice } from "../ui/useAction";
import { KindToggles } from "../sessionSrc/panels/tokens/KindToggles";
import { useSystem } from "../sessionSrc/panels/master/systemSource";

type Emptying = { sheet: JsonSheet; keep: Set<number>; name: string };

/** `sample`: a character file just tried with the converters, as they read it. */
export function Models({ sample, models, set }: { sample: JsonSheet | null; models: SystemModel[]; set: (m: SystemModel[]) => void }) {
  const t = useT();
  const { system } = useSystem();
  const [draft, setDraft] = useState<Emptying | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  /** Its kinds; the others lose them. */
  const setKinds = (at: number, kinds: TokenKind[]) =>
    set(models.map((m, i) => (i === at ? { ...m, for: kinds } : { ...m, for: m.for.filter(k => !kinds.includes(k)) })).filter(m => m.for.length));
  const start = (sheet: JsonSheet) => {
    setNotice(null);
    setDraft({ sheet, keep: keptByDefault(sheet), name: t("sheetModel.defaultName", { system: sheet.system || system.name || "" }).trim() });
  };
  const dropped = async (f: File) => start((await convertWith(system.converters, await f.text())).sheet);
  /** The file `title` (from the library: named in what went wrong, for files with near names) as the model to start from. */
  const read = async (id: number, title?: string) => {
    try { start((await convertWith(system.converters, await libText(id))).sheet); }
    catch (err) { throw new Error(title ? `${title}: ${(err as Error).message}` : (err as Error).message); }
  };
  const add = () => {
    if (!draft) return;
    // for the kinds that have none yet (all taken: it takes them all)
    const free = TOKEN_KINDS.filter(k => !models.some(m => m.for.includes(k))), kinds = free.length ? free : [...TOKEN_KINDS];
    const sheet = emptySheet(draft.sheet, draft.name, draft.keep);
    set([...models.map(m => ({ ...m, for: m.for.filter(k => !kinds.includes(k)) })).filter(m => m.for.length), { title: sheet.name, for: kinds, sheet }]);
    setNotice({ kind: "ok", text: t("systemShop.modelAdded", { name: sheet.name }) });
    setDraft(null);
  };
  const flip = (i: number) => setDraft(d => {
    if (!d) return d;
    const keep = new Set(d.keep);
    if (!keep.delete(i)) keep.add(i);
    return { ...d, keep };
  });

  return (
    <FileSource title={t("sheetModel.title")} hint={t("systemShop.modelsHint")} closed={!!draft}
                accept="application/json,.json,text/plain,.txt" dropText={t("sheetStd.drop")} onFile={dropped}
                library={{ kinds: ["json"], onPick: read, shelf: { kind: "sheet", label: t("systemShop.fromShelf"), empty: t("workshop.shelfEmpty"), pick: a => read(a.asset_id) } }}
                list={<>
      {models.map((m, i) => (
        <div key={`${m.title}-${i}`} className="td-sheet-file">
          <span className="asset-type">JSON</span><span>{m.title}</span>
          <KindToggles on={m.for} onChange={k => setKinds(i, k)} label={t("sheetModel.kinds")} />
          <button type="button" className="drawer-close" title={t("common.remove")} aria-label={t("sheetModel.remove")} onClick={() => { setNotice(null); setKinds(i, []); }}>×</button>
        </div>
      ))}
      {sample && !draft && <button type="button" className="grey-button" onClick={() => start(sample)}>{t("sheetModel.fromSample", { name: sample.name })}</button>}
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
            <button type="button" className="gold-button" onClick={add}>{t("systemShop.addModel")}</button>
          </div>
        </div>
      )}
      <InlineNotice notice={notice} />
    </FileSource>
  );
}
