// FilePicker.tsx — one way to choose a file, right on the page:
//   1. drop a file / click to choose  → saved to your Google Drive or OneDrive, added to your library
//   2. choose from your library        → anything you imported before
//   3. Google Drive / OneDrive / link  → the usual import pickers; the picked file is used right away
import { useEffect, useState } from "react";
import { cloudProvider, saveToCloudOnce } from "../../shared/cloudSave";
import { ACCEPT, isScript, kindList, kindName, kindOfFile, myLibrary, nameOf, type Kind } from "../../shared/library";
import { ActionButton } from "../ActionButton";
import { InlineNotice } from "../InlineNotice";
import { useAction } from "../useAction";
import { useLoad } from "../useLoad";
import { DropZone } from "./DropZone";
import { ImportButtons } from "./ImportButtons";
import { LibraryRow } from "./LibraryRow";
import { t } from "../../i18n/i18n";

type Props = {
  /** which files fit here */
  kinds: Kind[];
  dropText: string;
  /** library items already used (left out of the list) */
  exclude: number[];
  /** Throws what to tell people when it didn't work. */
  onPick: (assetId: number, title: string, type: Kind) => Promise<void>;
  /** smaller: a choice from the library is used at once */
  compact?: boolean;
  /** a file that was dropped somewhere else */
  file?: File | null;
};

export function FilePicker({ kinds, dropText, exclude, onPick, compact, file }: Props) {
  const { data: library, reload } = useLoad(myLibrary, []);
  const { data: cloud } = useLoad(async () => ({ name: await cloudProvider() }), []);
  const [picked, setPicked] = useState("");
  useEffect(() => {
    const added = () => void reload();
    window.addEventListener("media:added", added);
    return () => window.removeEventListener("media:added", added);
  }, [reload]);
  const items = (library ?? []).filter(a => kinds.includes(a.file_type as Kind) && !exclude.includes(a.asset_id)
    && !(a.file_type === "json" && isScript(nameOf(a))));    // a sheet converter is no sheet

  const upload = useAction(async (f: File) => {
    const kind = kindOfFile(f);
    if (!kind || !kinds.includes(kind)) throw new Error(t("files.fileDoesnTFitUse", { kinds: kindList(kinds) }));
    const id = await saveToCloudOnce(f);                    // not uploaded again if it was saved before
    if (!id) return { kind: "info", ms: 8000, text: t("files.connectGoogleDriveOnedrive") };
    await onPick(id, f.name, kind);
  }, err => err.message || t("files.couldnTSaveFile"));
  useEffect(() => { if (file) void upload.run(file); }, [file]);
  const imported = useAction(async (id: number, type: string, title: string) => {
    if (!kinds.includes(type as Kind))
      return { kind: "info", ms: 8000, text: t("files.fileWasAddedLibrary", { type: kindName(type) }) };
    await onPick(id, title, type as Kind);
  }, err => err.message);
  const choose = async (id: number) => { const a = items.find(x => x.asset_id === id); if (a) await onPick(id, nameOf(a), a.file_type as Kind); };

  const imports = <ImportButtons verb="Pick" kinds={kinds} onImported={(id, f) => void imported.run(id, f.file_type, f.title)} />;
  const where = !cloud ? t("files.clickChooseFile")
    : cloud.name ? t("files.clickChooseSavedYour", { cloud: cloud.name === "google" ? "Google Drive" : "OneDrive" })
    : t("files.keptInBrowser");

  return (
    <div className={compact ? "file-picker compact" : "file-picker"}>
      <DropZone className={`fp-drop${upload.busy ? " fp-busy" : ""}`} disabled={upload.busy}
                accept={kinds.map(k => ACCEPT[k]).join(",")} onFile={f => void upload.run(f)}>
        <strong>{upload.busy ? t("files.savingCloud") : dropText}</strong><span>{where}</span>
      </DropZone>
      <InlineNotice notice={upload.notice} />
      {compact ? <LibraryRow kinds={kinds} exclude={exclude} onPick={onPick} /> : (
        <div className="fp-row">
          <select className="select-dropdown" aria-label={t("files.chooseFromLibrary")} disabled={!items.length} value={picked} onChange={e => setPicked(e.target.value)}>
            <option value="">{items.length ? t("files.chooseFromLibrary2") : t("files.nothingSuitableLibraryYet")}</option>
            {items.map(a => <option key={a.asset_id} value={a.asset_id}>{nameOf(a)}</option>)}
          </select>
          <ActionButton className="grey-button btn-compact" disabled={!items.length} act={async () => {
            if (!picked) return { kind: "info", text: t("files.pickFileFirst") };
            await choose(Number(picked));
            setPicked("");
          }}>{t("files.use")}</ActionButton>
        </div>
      )}
      {!compact && <div className="fp-row fp-import"><span className="drawer-hint">{t("files.pickFrom")}</span>{imports}</div>}
      <InlineNotice notice={imported.notice} />
    </div>
  );
}
