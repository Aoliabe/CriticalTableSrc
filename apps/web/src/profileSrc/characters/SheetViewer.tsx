// SheetViewer.tsx — a character's PDF sheet, opened from the profile: the same viewer as at the tables, without rolling. ✎ writes
// in it (the same values the tables see), ⇄ makes a CriticalTable sheet of it with a table's converter, and Save keeps the filled PDF in your cloud: as a new sheet, or over this file.
import { useEffect, useState } from "react";
import type { Character, CharacterFile } from "@criticaltable/shared";
import { useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { overwriteInCloud, saveToCloud, type Provider } from "../../shared/cloudSave";
import { libPreview } from "../../shared/libCache";
import { toast } from "../../shared/notice";
import { addMadeSheet } from "../../shared/sheet/madeSheet";
import { pdfForm } from "../../shared/sheet/pdfForm";
import { useZoom } from "../../ui/files/FilePage";
import { PdfPages, useSheetPdf } from "../../ui/files/PdfPages";
import { Modal } from "../../ui/Modal";
import { ConvertFile } from "./ConvertFile";

type Props = { character: Character; file: CharacterFile; changed: (c: Character) => void; show: (fileId: number) => void; onClose: () => void };
type Answer = { character: Character };

const fileName = (c: Character, f: CharacterFile) => `${c.name} — ${f.title || "sheet"}`.replace(/[\\/:*?"<>|]+/g, " ") + ".pdf";

export function SheetViewer({ character: c, file, changed, show, onClose }: Props) {
  const t = useT();
  // a new number after the file is written over, so the new one is read
  const [version, setVersion] = useState(0);
  const url = `${libPreview(file.id)}?v=${version}`;
  const sheet = useSheetPdf(url, file.id, `/api/characters/${c.id}/values/${file.id}`);
  const { zoom, setZoom, tools: zoomTools } = useZoom();
  const [writing, setWriting] = useState(false), [saving, setSaving] = useState(false), [converting, setConverting] = useState(false);
  const title = `${c.name} — ${file.title}`;

  const filled = async () => new File([(await sheet.save!()) as BlobPart], fileName(c, file), { type: "application/pdf" });
  const download = async () => {
    try {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await filled());
      a.download = fileName(c, file);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch (err) {
      console.warn("The filled PDF:", err);
      toast(t("sheets.couldNotMakePdf"), "err");
    }
  };

  return (
    <Modal label={title} onClose={() => { if (!saving) onClose(); }} className="modal-content sheet-viewer" overlay="sheet-viewer-overlay">
      <div className="sheet-viewer-head">
        <h3 className="modal-title">{title}</h3>
        <div className="sheet-viewer-tools">
          {sheet.data && (
            <button type="button" className={writing ? "fw-btn fw-write on" : "fw-btn fw-write"} title={t("sheets.writeSheet")} aria-label={t("sheets.writeSheet")}
                    aria-pressed={writing} onClick={() => setWriting(!writing)}>✎</button>
          )}
          {zoomTools}
          {sheet.save && <button type="button" className="fw-btn" title={t("sheets.downloadFilledPdf")} aria-label={t("sheets.downloadFilledPdf")} onClick={() => void download()}>⤓</button>}
          {sheet.save && <button type="button" className="fw-btn" title={t("convert.makeSheet")} aria-label={t("convert.makeSheet")} onClick={() => setConverting(true)}>⇄</button>}
          {sheet.save && <button type="button" className="fw-btn sheet-viewer-save" title={t("sheets.saveFilledInCloud")} onClick={() => setSaving(true)}>{t("sheets.save")}</button>}
          <button type="button" className="fw-btn" title={t("common.close")} aria-label={t("common.close")} onClick={onClose}>×</button>
        </div>
      </div>
      <PdfPages sheet={sheet} url={url} title={title} zoom={zoom} setZoom={setZoom} editing={writing} />
      {converting && (
        <Modal label={t("convert.makeSheet")} onClose={() => setConverting(false)} className="modal-content sheet-save-dialog">
          <h3 className="modal-title">{t("convert.makeSheet")}</h3>
          <ConvertFile character={c} from="pdf" text={pdfForm(file.title, sheet.now)}
                       converted={async made => { const { character, id } = await addMadeSheet(c.id, made.sheet.name || c.name, made); changed(character); setConverting(false); show(id); }} />
        </Modal>
      )}
      {saving && (
        <SaveDialog character={c} file={file} filled={filled} onClose={() => setSaving(false)}
                    added={(next, id) => { changed(next); setSaving(false); show(id); }}
                    replaced={() => { setSaving(false); setVersion(v => v + 1); }} />
      )}
    </Modal>
  );
}

type Cloud = { provider: string; link: string; others: number; controlled?: boolean };
type SaveProps = {
  character: Character; file: CharacterFile; filled: () => Promise<File>; onClose: () => void;
  /** the character with the new file, and that file's id */
  added: (c: Character, id: number) => void;
  replaced: () => void;
};

/** New sheet (a new file in your cloud, added to the character) or Replace (written over this file, when it's in your cloud). */
function SaveDialog({ character: c, file, filled, onClose, added, replaced }: SaveProps) {
  const t = useT();
  const [cloud, setCloud] = useState<Cloud | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const base = `/api/characters/${c.id}/files`;
  useEffect(() => {
    api.get<Cloud>(`${base}/${file.id}/cloud`).then(setCloud, () => setCloud({ provider: "", link: "", others: 0 }));
  }, [base, file.id]);
  const canReplace = (cloud?.provider === "google" || cloud?.provider === "onedrive") && !cloud.controlled;

  const run = async (act: () => Promise<void>) => {
    setBusy(true); setProblem("");
    try { await act(); }
    catch (err) { console.warn("Saving the sheet:", err); setProblem((err as Error).message || t("sheets.couldNotMakePdf")); }
    finally { setBusy(false); }
  };
  const asNew = () => run(async () => {
    const id = await saveToCloud(await filled());
    if (id === null) { setProblem(t("sheets.saveNeedsCloud")); return; }
    const { character } = await api.post<Answer>(base, { asset: id });
    toast(t("sheets.savedAsNewSheet"), "ok");
    added(character, id);
  });
  const over = () => run(async () => {
    await overwriteInCloud(cloud!.provider as Provider, cloud!.link, await filled());
    await api.post(`${base}/${file.id}/replaced`);
    toast(t("sheets.sheetReplaced"), "ok");
    replaced();
  });

  return (
    <Modal label={t("sheets.saveSheet")} onClose={() => { if (!busy) onClose(); }} className="modal-content sheet-save-dialog">
      <h3 className="modal-title">{t("sheets.saveSheet")}</h3>
      <p className="drawer-hint">{t("sheets.saveSheetHint")}</p>
      <div className="sheet-save-choice">
        <button type="button" className="grey-button" disabled={busy} onClick={() => void asNew()}>{t("sheets.saveAsNewSheet")}</button>
        <span className="drawer-hint">{t("sheets.saveAsNewSheetHint")}</span>
      </div>
      <div className="sheet-save-choice">
        <button type="button" className="grey-button" disabled={busy || !canReplace} onClick={() => void over()}>{t("sheets.replaceThisFile")}</button>
        <span className="drawer-hint">
          {!cloud ? t("sheets.openingSheet")
            : cloud.controlled ? t("sheets.replaceControlled")
            : !canReplace ? t("sheets.replaceOnlyOwnCloud")
            : cloud.others > 0 ? t("sheets.replaceAlsoOthers", { count: cloud.others })
            : t("sheets.replaceSheetHint")}
        </span>
      </div>
      {busy && <p className="drawer-hint">{t("common.saving")}</p>}
      {problem && <p className="sheet-save-problem" role="alert">{problem}</p>}
      <div className="modal-actions">
        <button type="button" className="grey-button" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
      </div>
    </Modal>
  );
}
