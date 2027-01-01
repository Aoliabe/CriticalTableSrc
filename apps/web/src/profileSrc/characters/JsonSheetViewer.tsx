// JsonSheetViewer.tsx — a character's JSON sheet (docs/character-sheet-json.md), opened from the profile: shown as at the tables,
// without rolling or effects. ✎ makes it the same form as at the tables, with the rules of the character's system; changes are the character's (the same values the tables
// see). A Roll20 export (or other JSON) shows as a table's converter last made it a sheet (shadow.ts); never converted, a window
// offers to (ConvertFile). A .txt shows as text (DocWindow).
import { useEffect, useMemo, useRef, useState } from "react";
import type { Character, CharacterFile, SheetValues } from "@criticaltable/shared";
import { useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { libText, ownSheetUrl } from "../../shared/libCache";
import { toast } from "../../shared/notice";
import { SHEET_FORMAT, isOff, liveSheet, parseSheetJson, type JsonSheet } from "../../shared/sheet/json";
import { notesChange, turnChange, withEdits, type EditedEntry, type EditedSheet } from "../../shared/sheet/jsonEdits";
import { sheetWarnings, type SheetWarning } from "../../shared/sheet/warnings";
import { Modal } from "../../ui/Modal";
import { SheetForm, changesNote, partsText, useEntryDrag, wrongText, type Change } from "../../ui/sheets/JsonSheetForm";
import { SheetList, SheetTable, fieldTag, opens, type TableRow } from "../../ui/sheets/SheetTable";
import { Sections, sectionDrawn, sheetDrawn } from "../../ui/sheets/Looked";
import { useSheetTabs, type SheetTabs } from "../../ui/sheets/SheetTabs";
import { useCreation } from "../../ui/sheets/Creation";
import { SheetWarnings } from "../../ui/sheets/SheetWarnings";
import { SheetNotes } from "../../ui/sheets/SheetNotes";
import { keepShadow, shadowOf } from "../../shared/sheet/shadow";
import { DocWindow } from "../assets/DocWindow";
import { useGame } from "./CharacterGame";
import { ConvertFile } from "./ConvertFile";

type Foreign = { text: string; from: "roll20" | "other" };
/** `edit`: opens as the form (a sheet just made). */
type Props = { character: Character; file: CharacterFile; edit?: boolean; onClose: () => void };
/** `from`: the file's own text, when it isn't one of ours. */
type Read = { sheet: JsonSheet; from?: Foreign; warnings?: SheetWarning[] } | { convert: Foreign } | { text: true } | { failed: true };

/** `values` with `change`: null takes a field back to what the file says. */
const over = (values: SheetValues, change: Change) => {
  const out = { ...values };
  for (const [k, v] of Object.entries(change)) { if (v === null) delete out[k]; else out[k] = v; }
  return out;
};

export function JsonSheetViewer({ character: c, file, edit = false, onClose }: Props) {
  const t = useT();
  const title = `${c.name} — ${file.title || t("files.file2", { id: file.id })}`;
  const [read, setRead] = useState<Read | null>(null);
  useEffect(() => {
    let live = true;
    libText(file.id, ownSheetUrl(c.id, file), file.part, file.partId)
      .then(async text => {
        let raw: any = null;
        try { raw = JSON.parse(text.replace(/^﻿/, "")); } catch { /* not JSON: as text */ }
        let now: Read = { text: true };
        if (raw?.format === SHEET_FORMAT) now = { sheet: parseSheetJson(text), warnings: sheetWarnings(text) };
        else if (raw && typeof raw === "object") {
          const from = { text, from: Array.isArray((raw.character ?? raw).attribs) ? "roll20" as const : "other" as const }, made = await shadowOf(c.id, file.id);
          now = made ? { sheet: parseSheetJson(made.sheet), from } : { convert: from };
        }
        if (live) setRead(now);
      })
      .catch(err => { console.warn("The sheet:", err); if (live) setRead({ failed: true }); });
    return () => { live = false; };
  }, [c.id, file.id, file.part]);

  const valuesUrl = `/api/characters/${c.id}/values/${file.id}`;
  const [values, setValues] = useState<SheetValues | null>(null);
  const asked = useRef(0);
  useEffect(() => {
    api.get<{ values: SheetValues }>(valuesUrl).then(r => setValues(r.values), err => { console.warn("The sheet's changes:", err); setValues({}); });
  }, [valuesUrl]);
  const save = async (change: Change) => {
    const at = ++asked.current;
    setValues(v => over(v ?? {}, change));
    try {
      const r = await api.patch<{ values: SheetValues }>(valuesUrl, { values: change });
      if (at === asked.current) setValues(r.values);
    } catch (err) {
      toast((err as Error).message || t("sheets.couldNotSave"), "err");
      api.get<{ values: SheetValues }>(valuesUrl).then(r => setValues(r.values), () => undefined);
    }
  };
  // its game's lists, kinds and saved actions; without them (a table they left, a file that's gone) it's written as plain text
  const { data: game, error } = useGame(c.system), rules = game?.rules;
  useEffect(() => { if (error) console.warn("The sheet's system:", error); }, [error]);
  const base = read && "sheet" in read ? read.sheet : null;
  const sheet = useMemo(() => (base && values ? withEdits(base, values, rules) : null), [base, values, rules]);
  const matching = useMemo(() => (base && values && rules ? { values, tried: (change: Change) => withEdits(base, over(values, change), rules) } : undefined), [base, values, rules]);
  const [writing, setWriting] = useState(edit);
  const creation = useCreation({ sheet, rules, values: values ?? undefined, save, made: !!file.copy || !!sheet?.made });
  const tabs = useSheetTabs(sheet, { id: `${c.id}/${file.id}`, writing: true });

  const [asText, setAsText] = useState(false), from = read && "sheet" in read ? read.from : undefined;

  if (asText || read && "text" in read) return <DocWindow assetId={file.id} title={title} pdf={false} onClose={onClose} />;
  return (
    <Modal label={title} onClose={onClose} className="modal-content sheet-viewer json-sheet-viewer" overlay="sheet-viewer-overlay">
      <div className="sheet-viewer-head">
        <h3 className="modal-title">{title}</h3>
        <div className="sheet-viewer-tools">
          {from && !writing && (
            <button type="button" className="fw-btn" title={t("convert.again")} aria-label={t("convert.again")} onClick={() => setRead({ convert: from })}>↻</button>
          )}
          {sheet && (
            <button type="button" className={writing ? "fw-btn fw-write on" : "fw-btn fw-write"} title={t("sheets.writeSheet")} aria-label={t("sheets.writeSheet")}
                    aria-pressed={writing} onClick={() => setWriting(!writing)}>✎</button>
          )}
          <button type="button" className="fw-btn" title={t("common.close")} aria-label={t("common.close")} onClick={onClose}>×</button>
        </div>
      </div>
      <div className="json-sheet-scroll">
        {read && "sheet" in read && read.warnings && <SheetWarnings of={read.warnings} />}
        {read && "failed" in read ? <p className="drawer-hint">{t("assets.previewFailed")}</p>
          : read && "convert" in read ? (
            <ConvertFile character={c} {...read.convert} seeFile={() => setAsText(true)}
                         converted={made => { void keepShadow(c.id, file.id, made); setRead({ sheet: made.sheet, from: read.convert }); }} />
          )
          : !sheet ? <p className="drawer-hint">{t("sheets.openingSheet")}</p>
          : writing ? <SheetForm sheet={sheet} name={sheet.name} save={save} rules={rules} tabs={tabs} matching={matching} values={values ?? undefined} made={!!file.copy || !!sheet.made} />
          : <>{creation.button()}<SheetView sheet={sheet} save={save} tabs={tabs} />{creation.panel}</>}
      </div>
    </Modal>
  );
}

/** The sheet as the tables show it, without rolls: a description opens under its entry, a box (●/○) turns on and off. */
function SheetView({ sheet: written, save, tabs }: { sheet: EditedSheet; save: (change: Change) => Promise<void>; tabs: SheetTabs }) {
  const sheet = useMemo(() => liveSheet(written, []).sheet, [written]);          // with what its powers give
  const t = useT();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const flip = (k: string) => setOpen(o => { const n = new Set(o); if (!n.delete(k)) n.add(k); return n; });
  const turn = (e: EditedEntry) => void save(turnChange(sheet, e.id, isOff(e)));
  const drag = useEntryDrag(save);
  return (
    <div {...sheetDrawn(sheet)}>
      <h2>{sheet.name}{sheet.system && <small> · {sheet.system}</small>}</h2>
      {tabs.bar}
      <Sections of={sheet}>
      {sheet.sections.map((s, i) => {
        const shownNow = tabs.rows(s);
        if (!shownNow) return null;
        const rows: TableRow[] = shownNow.map(e => {
          const k = e.id, shown = open.has(k), box = e.parts?.find(p => p.check && p.on) ?? e.parts?.find(p => p.check), at = drag.target(i, s.entries.map(x => x.id), k), drop = drag.drop(k);
          return { key: k, e, open: shown,
            headProps: { className: [isOff(e) ? "json-off" : "", drop].filter(Boolean).join(" ") || undefined, ...at },
            head: <>
              {drag.handle(i, k)}
              {e.check && <button type="button" className={e.on ? "json-box json-switch on" : "json-box json-switch"} aria-pressed={!!e.on}
                                  title={t(e.on ? "sheets.turnOff" : "sheets.turnOn")} onClick={() => turn(e)}>{e.on ? "●" : "○"}</button>}
              {box && <span className={box.on ? "json-box on" : "json-box"} title={box.label}>{box.on ? "●" : "○"}</span>}
              {opens(s, e) ? (
                <button type="button" className="json-about-toggle" aria-expanded={shown} title={t(shown ? "sheets.hideText" : "sheets.showText")} onClick={() => flip(k)}>
                  {shown ? "▾" : "▸"} {e.label}
                </button>
              ) : e.label}
            </>,
            bodyProps: { className: [e.wrong ? "json-wrong" : "", isOff(e) ? "json-off" : "", drop].filter(Boolean).join(" ") || undefined, ...at,
              title: [e.parts && partsText(sheet, e.parts), ...Object.values(e.formulas ?? {}), e.offs?.length && t("sheets.offNamed", { names: e.offs.join(", ") }), e.wrong && wrongText(e.wrong), changesNote(e)].filter(Boolean).join("\n") || undefined },
            body: <>
              {!e.parts && (e.value !== undefined || !!e.max) && <span>{fieldTag(s, "value")}{e.value ?? "–"}{e.max !== undefined && ` / ${e.max}`}</span>}
              {e.roll !== undefined && e.roll !== "" && <span className="json-roll">{fieldTag(s, "roll")}{e.roll}</span>}
              {e.kind === "attack" && e.damage && <span className="json-roll">{fieldTag(s, "damage")}⚔ {e.damage}</span>}
            </> };
        });
        return (
          <section key={i} {...sectionDrawn(sheet, s.look)}>
            {s.title && <h3>{s.title}</h3>}
            {s.fields?.length ? <SheetTable section={s} rows={rows} /> : <SheetList section={s} rows={rows} />}
          </section>
        );
      })}
      {tabs.notes && <SheetNotes value={sheet.notes ?? ""} drawn={sectionDrawn(sheet, undefined, true)} put={v => void save(notesChange(v))} />}
      </Sections>
    </div>
  );
}
