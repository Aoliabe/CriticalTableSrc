// SheetFiles.tsx — a character's sheet: one line per file (open · Replace · Remove). With no file yet, the full picker shows
// right there; once there is one, only the lines (plus a small "Add another file").
import { useState } from "react";
import type { Character, CharacterFile } from "@criticaltable/shared";
import { api } from "../../shared/api";
import type { Kind } from "../../shared/library";
import { ActionButton } from "../ActionButton";
import { FilePicker } from "./FilePicker";
import { PickModal } from "./PickModal";
import { t } from "../../i18n/i18n";

const KINDS: Kind[] = ["pdf", "json", "image"];
type Answer = { character: Character };

type Props = {
  characterId: number;
  files: CharacterFile[];
  openUrl: (f: CharacterFile) => string;
  /** opens a PDF here, instead of in a new tab */
  view?: (f: CharacterFile) => void;
  /** the character as it is now */
  changed: (c: Character) => void;
};

export function SheetFiles({ characterId, files, openUrl, view, changed }: Props) {
  const [dialog, setDialog] = useState<"add" | CharacterFile | null>(null);
  const url = `/api/characters/${characterId}/files`;
  const add = async (asset: number) => (await api.post<Answer>(url, { asset })).character;
  const remove = async (f: CharacterFile) => (await api.delete<Answer>(`${url}/${f.id}`)).character;
  const used = files.map(f => f.id);

  if (!files.length) return (
    <>
      <p className="drawer-hint">{t("common.noSheetYet")}</p>
      <FilePicker kinds={KINDS} dropText={t("files.dropSheetPdfImage")} exclude={used} onPick={async id => changed(await add(id))} />
    </>
  );
  return (
    <>
      <ul className="char-files">
        {files.map(f => (
          <li key={f.id}>
            <span className="asset-type">{f.type.toUpperCase()}</span>
            {view && (f.type === "pdf" || f.type === "json")
              ? <button type="button" className="link-button char-file-open" title={t("sheets.openSheet")} onClick={() => view(f)}>{f.title || t("files.file2", { id: f.id })}</button>
              : <a href={openUrl(f)} target="_blank" rel="noopener" title={t("common.openNewTab")}>{f.title || t("files.file2", { id: f.id })}</a>}
            <button type="button" className="grey-button btn-compact" title={t("files.putAnotherFileNewer")}
                    onClick={() => setDialog(f)}>{t("files.replace")}</button>
            <ActionButton className="red-button btn-compact" confirm={{ question: t("files.removeFromSheetStays"), yes: t("common.remove") }}
                          act={async () => changed(await remove(f))}>{t("common.remove")}</ActionButton>
          </li>
        ))}
      </ul>
      <button type="button" className="link-button" title={t("files.eGSecondPage")} onClick={() => setDialog("add")}>{t("files.addAnotherFile")}</button>
      {dialog === "add" && (
        <PickModal title={t("files.addSheetFile")} kinds={KINDS} exclude={used} onClose={() => setDialog(null)}
                   onSave={async ({ assetId }) => { if (typeof assetId === "number") changed(await add(assetId)); }} />
      )}
      {dialog && dialog !== "add" && (
        <PickModal title={t("files.replaceSheetFile")} kinds={KINDS} exclude={used} onClose={() => setDialog(null)}
                   current={{ type: dialog.type, title: dialog.title, url: dialog.type === "pdf" ? undefined : openUrl(dialog) }}
                   onSave={async ({ assetId }) => {
                     if (typeof assetId !== "number") return;
                     const added = await add(assetId);
                     // shown when both are done; if the old one couldn't go, at least the new one is there
                     changed(await remove(dialog).catch(() => added));
                   }} />
      )}
    </>
  );
}
