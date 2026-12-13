// SheetStandard.tsx — Game master panel → System → Sheets.
//   - The converter scripts: .js files of the master's that turn character files of other formats (a Roll20 export…) into this
//     table's JSON sheets (docs/sheet-converter-script.md). Several, for a game with several sheet formats: tried in this order,
//     the first that takes a file reads it. Kept in the table's system (and so in its saved system files); run sealed off in each
//     browser that opens such a sheet (shared/sheet/converter.ts). Dropped, or picked from the library, Google Drive, OneDrive or
//     a link; one of the same name as one there replaces it.
//   - A character file dropped here is read and summed up, and tried with the converters when there are some.
//   - The model sheet new characters start from (`model`: a table's ModelSheet.tsx, the workshop's its own): a fillable PDF, a JSON
//     sheet, or the file tried here, emptied.
import { useState, type ReactNode } from "react";
import { docUrl } from "../../../shared/docs";
import { CONVERTER_CHARS, CONVERTERS, TOKEN_KINDS, cleanConverter, cleanConverters, type SheetConverter } from "@criticaltable/shared";
import { KindToggles } from "../tokens/KindToggles";
import { DropZone } from "../../../ui/files/DropZone";
import { InlineNotice } from "../../../ui/InlineNotice";
import { LibraryRow } from "../../../ui/files/LibraryRow";
import type { JsonSheet } from "../../../shared/sheet/json";
import { Section } from "../drawer/Section";
import { convertWith } from "../../../shared/sheet/convert";
import { useSystem } from "./systemSource";
import { readScriptFromLibrary, readSheetDropped, readSheetFromLibrary, type SheetShape } from "./sheetShape";
import { t } from "../../../i18n/i18n";
import type { Notice } from "../../../ui/useAction";

const ACCEPT = "application/json,.json,text/plain,.txt";
const SCRIPT = ".js,.mjs,text/javascript,application/javascript";

export function SheetStandard({ model }: { model: (sample: JsonSheet | null) => ReactNode }) {
  const [shape, setShape] = useState<SheetShape | null>(null);
  const [tried, setTried] = useState<Notice | null>(null);
  const [sample, setSample] = useState<JsonSheet | null>(null);     // what the converters made of it, for a model sheet
  const [notice, setNotice] = useState<Notice | null>(null);
  const source = useSystem(), converters = source.system.converters;

  const tryOn = async (s: SheetShape) => {
    setTried(null);
    setSample(null);
    if (!s.text || !source.get().system.converters.length) return;
    try {
      const { sheet, by } = await convertWith(source.get().system.converters, s.text);
      setSample(sheet);
      const entries = sheet.sections.reduce((n, x) => n + x.entries.length, 0);
      setTried({ kind: "ok", text: t("sheetStd.converted", { name: sheet.name, sections: sheet.sections.length, entries, by: by ?? "" }) });
    } catch (err) { setTried({ kind: "err", text: (err as Error).message }); }
  };
  const got = (s: SheetShape) => { setNotice(null); setShape(s); void tryOn(s); };
  const failed = (err: unknown) => { setShape(null); setTried(null); setSample(null); setNotice({ kind: "err", text: (err as Error).message || t("sheetStd.couldNotRead") }); };

  const setScript = async (file: File) => {
    setNotice(null);
    if (file.size > CONVERTER_CHARS * 4) return setNotice({ kind: "err", text: t("sheetStd.scriptTooBig") });
    takeScript(file.name, await file.text());
  };
  /** The converters as they'll be (the table takes them at once): a file tried here is tried again with them. */
  const keep = (next: SheetConverter[]) => {
    source.setSystem({ ...source.get().system, converters: next });
    if (shape) void tryOn(shape); else { setTried(null); setSample(null); }
  };
  const takeScript = (name: string, code: string) => {
    setNotice(null);
    const got = cleanConverter({ name, code });
    if (!got) return setNotice({ kind: "err", text: t("sheetStd.scriptTooBig") });
    const list = source.get().system.converters, at = list.findIndex(c => c.name.toLowerCase() === got.name.toLowerCase());
    const next = at >= 0 ? list.map((c, i) => (i === at ? { ...got, for: c.for } : c)) : [...list, got];
    if (cleanConverters(next).length < next.length) {
      return setNotice({ kind: "err", text: t("sheetStd.scriptsFull", { n: CONVERTERS.count, chars: CONVERTERS.chars.toLocaleString() }) });
    }
    keep(next);
    setNotice({ kind: "ok", text: t(at >= 0 ? "sheetStd.scriptReplaced" : "sheetStd.scriptSet", { name: got.name }) });
  };
  const moveUp = (i: number) => keep([...converters.slice(0, i - 1), converters[i]!, converters[i - 1]!, ...converters.slice(i + 1)]);
  const removeScript = (i: number) => { setNotice(null); keep(converters.filter((_, j) => j !== i)); };

  return (
    <Section id="system-sheets" title={t("sheetStd.title")}>
      <div className="system-form system-files">
        <p className="drawer-hint"><a href={docUrl("sheet-converter-script.md")} target="_blank" rel="noopener">{t("sheetStd.scriptHint")}</a></p>
        {converters.length > 0 && (
          <ol className="drawer-list converter-list" aria-label={t("sheetStd.scriptList")}>
            {converters.map((c, i) => (
              <li key={c.name} className="drawer-row">
                <span className="converter-name" title={c.name}>{c.name}</span>
                <small>{t("sheetStd.scriptKb", { kb: Math.max(1, Math.round(c.code.length / 1024)) })}</small>
                <KindToggles on={c.for ?? [...TOKEN_KINDS]} keepOne label={t("sheetStd.scriptKinds")}
                             onChange={k => keep(converters.map((x, j) => (j === i ? cleanConverter({ ...x, for: k })! : x)))} />
                {converters.length > 1 && (
                  <button type="button" className="grey-button" title={t("drawer.moveUp")} aria-label={t("sheetStd.scriptUp", { name: c.name })} disabled={i === 0}
                          onClick={() => moveUp(i)}>↑</button>
                )}
                <button type="button" className="red-button" title={t("common.remove")} aria-label={t("drawer.removeNamed", { name: c.name })}
                        onClick={() => removeScript(i)}>×</button>
              </li>
            ))}
          </ol>
        )}
        {converters.length > 1 && <small className="drawer-hint">{t("sheetStd.scriptOrder")}</small>}
        <DropZone className="system-drop" accept={SCRIPT} aria-label={t("sheetStd.scriptDrop")} onFile={f => void setScript(f)}>
          <span>{t(converters.length ? "sheetStd.scriptAdd" : "sheetStd.scriptDrop")}</span>
        </DropZone>
        <LibraryRow kinds={["json"]} scripts onPick={async (id, title) => takeScript(title, await readScriptFromLibrary(id, title))} />
        <InlineNotice notice={notice} />

        <p className="drawer-hint"><a href={docUrl("character-sheet-json.md")} target="_blank" rel="noopener">{t("sheetStd.hint")}</a></p>
        <DropZone className="system-drop" accept={ACCEPT} aria-label={t("sheetStd.drop")}
                  onFile={f => void readSheetDropped(f).then(got, failed)}>
          <span>{t("sheetStd.drop")}</span>
        </DropZone>
        <LibraryRow kinds={["json"]} onPick={async (id, title) => got(await readSheetFromLibrary(id, title))} />
        {shape && (
          <div className="system-files-ask" role="status">
            <p>{t(shape.from === "roll20" ? "sheetStd.readRoll20" : "sheetStd.readPlain", { name: shape.name })}</p>
            <small>{[
              t("sheetStd.fields", { n: shape.fields }),
              shape.withMax.length ? t("sheetStd.withMax", { names: shape.withMax.join(", ") }) : "",
              shape.lists.length ? t("sheetStd.lists", { names: shape.lists.join(", ") }) : "",
              shape.rolls ? t("sheetStd.rolls", { n: shape.rolls }) : "",
            ].filter(Boolean).join(" ")}</small>
            {!converters.length && <small>{t("sheetStd.noScriptYet")}</small>}
          </div>
        )}
        <InlineNotice notice={tried} />

        {model(sample)}
      </div>
    </Section>
  );
}
