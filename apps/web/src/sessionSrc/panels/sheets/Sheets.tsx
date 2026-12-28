// Sheets.tsx — the sheets of characters linked to tokens, in windows floating over the table. A sheet's settings (picture,
// files, who can see it) are at the bottom, folded away.
import { useCallback, useEffect, useRef, useState } from "react";
import editIcon from "../../../../assets/editIcon.png";
import type { CharacterFile, Luck, SheetCharacter, SheetValue } from "@criticaltable/shared";
import { api } from "../../../shared/api";
import { toast } from "../../../shared/notice";
import { addMadeSheet } from "../../../shared/sheet/madeSheet";
import { pdfForm } from "../../../shared/sheet/pdfForm";
import { FilePage, useZoom } from "../../../ui/files/FilePage";
import { useLoad } from "../../../ui/useLoad";
import { closeSheet, raiseSheet, table, type OpenSheet } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { myCharacters } from "../tokens/myCharacters";
import { FloatWindow } from "./FloatWindow";
import { currentSheet, showSheet } from "./currentSheet";
import { JsonSheet } from "./JsonSheet";
import { PdfSheet } from "./PdfSheet";
import { convertJsonSheet } from "./sheetValues";
import { SheetSettings } from "./SheetSettings";
import { t } from "../../../i18n/i18n";

const BASE_Z = 153;
const LUCK = [["dis", "▼", t("sheets.disadvantage")], ["adv", "▲", t("sheets.advantage")]] as const;

export function Sheets() {
  const sheets = useTable(s => s.sheets);
  return sheets.map(s => <Sheet key={s.character} sheet={s} zIndex={BASE_Z + sheets.filter(x => x.front < s.front).length} />);
}

function Sheet({ sheet, zIndex }: { sheet: OpenSheet; zIndex: number }) {
  const { character: id, token, opened, file: askedFile } = sheet;
  const base = `/api/session-character/${encodeURIComponent(useTable(s => s.sessionId))}/${id}`;
  const { data, setData, error, reload } = useLoad(async () => (await api.get<{ character: SheetCharacter }>(base)).character, [base, opened]);
  const c = error ? null : data;
  const tokenName = useTable(s => s.tokens[token]?.name);
  const fileUrl = (f: CharacterFile) => `${base}/file/${f.id}`;

  const [shown, setShown] = useState<number | null>(askedFile ?? null);
  useEffect(() => { if (askedFile !== undefined) { setShown(askedFile); showSheet(id, askedFile); } }, [askedFile, opened, id]);   // a file asked for from outside
  const file = c && (c.files.find(f => f.id === shown) ?? currentSheet(id, c.files));
  const { zoom, setZoom, tools: zoomTools } = useZoom();
  const advantage = useTable(s => s.system.rolls.advantage), [asked, setLuck] = useState<Luck>(null), luck = advantage ? asked : null;
  const [correcting, setCorrecting] = useState(false), [writing, setWriting] = useState(false);
  const [save, setSave] = useState<(() => Promise<Uint8Array>) | null>(null);
  const saver = useCallback((f: (() => Promise<Uint8Array>) | null) => setSave(() => f), []);
  const download = async () => {
    if (!save || !c || !file) return;
    try {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([(await save()) as BlobPart], { type: "application/pdf" }));
      a.download = `${c.name} — ${file.title || "sheet"}.pdf`.replace(/[\\/:*?"<>|]+/g, " ");
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch (err) {
      console.warn("The filled PDF:", err);
      toast(t("sheets.couldNotMakePdf"), "err");
    }
  };

  // a PDF's fields, through the table's converters, as a JSON sheet beside it
  const hasConverters = useTable(s => s.system.converters.length > 0);
  const form = useRef<Record<string, SheetValue>>({}), [converting, setConverting] = useState(false);
  const makeSheet = async () => {
    if (!c || !file) return;
    setConverting(true);
    try {
      const made = await convertJsonSheet(pdfForm(file.title, form.current), table.getState().tokens[token]?.kind ?? "pc");
      const { id: added } = await addMadeSheet(id, made.sheet.name || c.name, made);
      await reload();
      void myCharacters(true);
      setShown(added);
      showSheet(id, added);
    } catch (err) { toast((err as Error).message, "err"); }
    finally { setConverting(false); }
  };

  const tools = c && file && (
    <>
      {(file.type === "pdf" || file.type === "json") && advantage && (c.mine || c.manager || c.controls) && LUCK.map(([l, sign, name]) => (
        <button key={l} type="button" className={`fw-btn fw-luck ${l}${luck === l ? " on" : ""}`} title={name} aria-label={name} aria-pressed={luck === l} onClick={() => setLuck(luck === l ? null : l)}>{sign}</button>
      ))}
      {(file.type === "pdf" || file.type === "json") && (c.controlled ? c.manager : c.mine || c.manager || c.controls) && (
        <button type="button" className={writing ? "fw-btn fw-write on" : "fw-btn fw-write"} title={t("sheets.writeSheet")} aria-label={t("sheets.writeSheet")} aria-pressed={writing}
                onClick={() => { setWriting(!writing); setCorrecting(false); }}>✎</button>
      )}
      {file.type === "pdf" && (c.mine || c.manager) && (
        <button type="button" className={correcting ? "fw-btn fw-edit on" : "fw-btn fw-edit"} title={t("sheets.correctWhatCanBe")} aria-label={t("sheets.correctWhatCanBe")} aria-pressed={correcting}
                onClick={() => { setCorrecting(!correcting); setWriting(false); }}><img src={editIcon} alt="" /></button>
      )}
      {file.type === "pdf" && save && c.mine && hasConverters && (
        <button type="button" className="fw-btn" title={t("convert.makeSheet")} aria-label={t("convert.makeSheet")} disabled={converting} onClick={() => void makeSheet()}>⇄</button>
      )}
      {zoomTools}
      {file.type === "pdf" && save && <button type="button" className="fw-btn" title={t("sheets.downloadFilledPdf")} aria-label={t("sheets.downloadFilledPdf")} onClick={() => void download()}>⤓</button>}
      <a className="fw-btn" href={fileUrl(file)} target="_blank" rel="noopener" title={t("common.openNewTab")}>↗</a>
    </>
  );

  return (
    <FloatWindow storageKey={`sheet:${id}`} title={c?.name || tokenName || t("characters.sheet")} tools={tools} zIndex={zIndex} opened={opened}
                 onFront={() => raiseSheet(id)} onClose={() => closeSheet(id)}>
      {error ? <p className="sheet-locked">{error.message}</p> : !c ? <p className="sw-empty">{t("sheets.openingSheet")}</p> : (
        <>
          {c.files.length > 1 && (
            <div className="sw-files">
              {c.files.map(f => (
                <button key={f.id} type="button" className={f === file ? "grey-button btn-compact active" : "grey-button btn-compact"}
                        onClick={() => { setShown(f.id); showSheet(id, f.id); }}>{f.title || t("sheets.file", { id: f.id })}</button>
              ))}
            </div>
          )}
          {file?.type === "pdf"
            ? <PdfSheet key={file.id} base={base} url={fileUrl(file)} asset={file.id} character={c} token={token} title={`${c.name} — ${file.title}`} zoom={zoom} setZoom={setZoom} correcting={correcting} writing={writing} saver={saver} form={form} luck={luck} rolled={() => setLuck(null)} />
            : file?.type === "json"
            ? <JsonSheet key={file.id} base={base} url={fileUrl(file)} asset={file.id} part={file.part} partId={file.partId} writing={writing} character={c} token={token} luck={luck} rolled={() => setLuck(null)} />
            : file ? <FilePage key={file.id} url={fileUrl(file)} type={file.type} title={`${c.name} — ${file.title}`} zoom={zoom} setZoom={setZoom} />
            : <p className="sw-empty">{t("common.noSheetYet")}</p>}
          {(c.mine || c.manager) && (
            <SheetSettings character={c} token={token} fileUrl={fileUrl}
                           changed={patch => { setData(old => old && { ...old, ...patch }); void myCharacters(true); }}
                           reload={async () => { await reload(); void myCharacters(true); }} />
          )}
        </>
      )}
    </FloatWindow>
  );
}
