// Models.tsx — System workshop → Sheets → model sheets: the sheets new characters start from, carried inside the system file (a
// table that loads it keeps them in its master's cloud). Taken from the sample tried above, one of your JSON files, or the sheet
// shelf; emptied first: the maker says which sections keep their entries (emptied) and which are each character's own lists.
import { useState } from "react";
import { TOKEN_KINDS, type SystemModel, type TokenKind } from "@criticaltable/shared";
import { useT } from "../i18n/i18n";
import { useShelf } from "../profileSrc/assets/AssetFilter";
import { libText } from "../shared/libCache";
import { nameOf } from "../shared/library";
import { convertWith } from "../shared/sheet/convert";
import { emptySheet, keptByDefault } from "../shared/sheet/emptySheet";
import type { JsonSheet } from "../shared/sheet/json";
import { ActionButton } from "../ui/ActionButton";
import { FindBox } from "../ui/FindBox";
import { InlineNotice } from "../ui/InlineNotice";
import { LibraryRow } from "../ui/files/LibraryRow";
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
  const [shelf, setShelf] = useState(false);

  /** Its kinds; the others lose them. */
  const setKinds = (at: number, kinds: TokenKind[]) =>
    set(models.map((m, i) => (i === at ? { ...m, for: kinds } : { ...m, for: m.for.filter(k => !kinds.includes(k)) })).filter(m => m.for.length));
  const start = (sheet: JsonSheet) => {
    setNotice(null);
    setShelf(false);
    setDraft({ sheet, keep: keptByDefault(sheet), name: t("sheetModel.defaultName", { system: sheet.system || system.name || "" }).trim() });
  };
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
    <div className="model-sheet">
      <strong>{t("sheetModel.title")}</strong>
      <small className="drawer-hint">{t("systemShop.modelsHint")}</small>
      {models.map((m, i) => (
        <div key={`${m.title}-${i}`} className="td-sheet-file">
          <span className="asset-type">JSON</span><span>{m.title}</span>
          <KindToggles on={m.for} onChange={k => setKinds(i, k)} label={t("sheetModel.kinds")} />
          <button type="button" className="drawer-close" title={t("common.remove")} aria-label={t("sheetModel.remove")} onClick={() => { setNotice(null); setKinds(i, []); }}>×</button>
        </div>
      ))}
      {!draft && (<>
        {sample && <button type="button" className="grey-button" onClick={() => start(sample)}>{t("sheetModel.fromSample", { name: sample.name })}</button>}
        <LibraryRow kinds={["json"]} onPick={read} />
        <button type="button" className="grey-button" aria-expanded={shelf} onClick={() => setShelf(!shelf)}>{t("systemShop.fromShelf")}</button>
        {shelf && <ShelfSheets pick={read} />}
      </>)}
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
    </div>
  );
}

/** The public sheets of the sheet workshop, found by name: one is read in as it is (nothing is cloned). */
function ShelfSheets({ pick }: { pick: (id: number) => Promise<void> }) {
  const t = useT();
  const shelf = useShelf("public", "sheet"), rows = shelf.list.rows ?? [];
  return (
    <div className="shelf-sheets">
      <FindBox value={shelf.name} onChange={shelf.setName} />
      {rows.length ? (
        <ul className="drawer-list">
          {rows.map(a => (
            <li key={a.asset_id} className="drawer-row">
              <span>{nameOf(a).replace(/\.json$/i, "")} · {a.mine ? t("assets.you") : a.display_name}</span>
              <ActionButton className="grey-button btn-compact" act={() => pick(a.asset_id)}>{t("systemShop.use")}</ActionButton>
            </li>
          ))}
        </ul>
      ) : <small className="drawer-hint">{t(shelf.asked ? "assets.noMatch" : "workshop.shelfEmpty")}</small>}
    </div>
  );
}
