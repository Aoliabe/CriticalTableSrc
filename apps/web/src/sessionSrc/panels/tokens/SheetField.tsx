// SheetField.tsx — the sheet of a token's character: a PDF (or a JSON sheet, docs/character-sheet-json.md) from this computer, the library, a cloud or a link. One that the character
// already has is only named.
import { useState } from "react";
import type { Character } from "@criticaltable/shared";
import { nameOn } from "../../../shared/sheet/read";
import { FilePicker } from "../../../ui/files/FilePicker";
import { pagesInLibrary } from "../sheets/sheetValues";
import { t } from "../../../i18n/i18n";

export type NewSheet = { id: number; title: string; type?: string };

/** Whose sheet it is, if that can be read on it. */
const nameIn = async (s: NewSheet) => {
  const p = await pagesInLibrary(s.id, s.title, s.type);
  return p.json ? p.json.name : nameOn(p.fields);
};

type Props = {
  sheet: NewSheet | null;
  /** one that was dropped on the table */
  file: File | null;
  character: Character | null;
  onPick: (s: NewSheet | null, name?: string | null) => void;
};

export function SheetField({ sheet, file, character, onPick }: Props) {
  const [more, setMore] = useState(false);
  const pick = async (id: number, title: string, type: string) => {
    const s = { id, title, type };
    setMore(false);
    onPick(s);
    onPick(s, await nameIn(s).catch(() => null));
  };
  const has = character?.files ?? [];
  return (
    <div className="td-sheet">
      <span className="td-label">{t("characters.sheet")}</span>
      {has.map(f => <div key={f.id} className="td-sheet-file"><span className="asset-type">{f.type.toUpperCase()}</span><span>{f.title}</span></div>)}
      {sheet && (
        <div className="td-sheet-file new">
          <span className="asset-type">{(sheet.type ?? "pdf").toUpperCase()}</span><span>{sheet.title}</span>
          <button type="button" className="drawer-close" title={t("token.withoutSheet")} aria-label={t("token.withoutSheet")} onClick={() => onPick(null)}>×</button>
        </div>
      )}
      {!sheet && (!has.length || more || file) && <FilePicker compact kinds={["pdf", "json"]} dropText={t("token.dropPdf")} exclude={has.map(f => f.id)} file={file} onPick={pick} />}
      {!sheet && has.length > 0 && !more && !file && <button type="button" className="link-button" onClick={() => setMore(true)}>{t("token.anotherSheet")}</button>}
    </div>
  );
}
