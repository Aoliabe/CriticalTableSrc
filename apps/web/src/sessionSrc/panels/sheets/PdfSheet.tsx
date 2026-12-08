// PdfSheet.tsx — a PDF sheet at a table: the viewer (ui/files/PdfPages.tsx) with golden frames on what can be rolled. Whoever may
// roll on it may also write in its fields and correct what the rules found; corrections are kept for all sheets of the same model.
import { useEffect, useMemo, useRef, useState } from "react";
import { MARKS, MARK_KINDS, type Luck, type Mark, type MarkKind, type Marks, type SheetCharacter, type SheetValue } from "@criticaltable/shared";
import { api } from "../../../shared/api";
import { socket } from "../../network/sockets";
import type { PDFPageProxy } from "../../../shared/pdf";
import { detect } from "../../../shared/sheet/detect";
import { TORMENTA20 } from "../../../shared/sheet/tormenta20";
import type { Rollable, SheetField } from "../../../shared/sheet/types";
import { PdfPages, placed, useSheetPdf } from "../../../ui/files/PdfPages";
import { InlineNotice } from "../../../ui/InlineNotice";
import { useAction } from "../../../ui/useAction";
import { diceOnSheet, rollFromSheet, withEffects } from "../../store/actions";
import { bonusText } from "../../../shared/effectMods";
import { aim, noteSheetInit, openChat } from "../../store/tableStore";
import diceIcon from "../../../../assets/diceIcon.png";
import { useTable } from "../../store/useTable";
import { fillFrom } from "./sheetValues";
import { noteRollables } from "../master/effectsFile";
import { rollableNames } from "../../../shared/effectsBook";
import { t as tr } from "../../../i18n/i18n";

const KINDS: Record<MarkKind, string> = {
  none: tr("sheets.notRolling"), d20: tr("sheets.checkWithNumber"), dice: tr("sheets.dice"), initiative: tr("sheets.initiative"),
  hit: tr("sheets.attackHit"), damage: tr("sheets.attackDamage"), critical: tr("sheets.attackCritical"),
};

type Props = {
  /** of this character at this table */
  base: string;
  url: string;
  /** the file, in the character's sheet */
  asset: number;
  character: SheetCharacter;
  token: string;
  title: string;
  /** for the next check */
  luck: Luck;
  rolled: () => void;
  zoom: number;
  setZoom: (z: number) => void;
  correcting: boolean;
  writing: boolean;
  /** how to get the PDF with what's written in it, once it's open */
  saver?: (save: (() => Promise<Uint8Array>) | null) => void;
};

export function PdfSheet({ base, url, asset, character: c, token, title, luck, rolled, zoom, setZoom, correcting, writing, saver }: Props) {
  const sheet = useSheetPdf(url, `${base}/values/${asset}`, reload => {
    const changed = (d: { character: number; asset: number }) => { if (d.character === c.id && d.asset === asset) reload(); };
    socket.on("sheet:values", changed);
    return () => { socket.off("sheet:values", changed); };
  });
  const { data, typed, fields, save } = sheet;
  const typedHere = useRef(false);                                        // the next change shown is one made here
  const here = { ...sheet, write: (name: string, value: SheetValue) => { typedHere.current = true; sheet.write(name, value); } };
  useEffect(() => {
    saver?.(save);
    return () => saver?.(null);
  }, [save, saver]);

  const loaded = !!data && !!typed;
  useEffect(() => {                                                       // the token's resources, as the sheet has them
    if (!data || !loaded) return;
    const mine = typedHere.current;
    typedHere.current = false;
    fillFrom(token, { fields, words: data.words }, asset, mine).catch(err => console.warn("The sheet's values:", err));
  }, [data, loaded, token, fields, asset]);
  const marksUrl = data?.model ? `${base}/marks/${data.model}` : null;
  const [marks, setMarks] = useState<Marks>({});
  useEffect(() => {
    if (marksUrl) api.get<{ marks: Marks }>(marksUrl).then(r => setMarks(r.marks), err => console.warn("The corrections:", err));
  }, [marksUrl]);
  const rollables = useMemo(() => (data ? detect(fields, data.words, TORMENTA20, marks, data.printed) : []), [data, fields, marks]);
  useEffect(() => { if (rollables.length) noteRollables(rollableNames(rollables, name => tr("effects.damageOf", { name }))); }, [rollables]);
  const system = useTable(s => s.system);
  const effects = useTable(s => s.tokens[token]?.effects);                     // the effects on it change its rolls
  useEffect(() => {                                                            // the turn order offers the sheet's initiative
    const init = rollables.find(r => r.kind === "initiative" && r.roll);
    if (init) noteSheetInit(token, diceOnSheet(withEffects(init, token).rollable, system));
  }, [rollables, system, effects, token]);
  const [picked, setPicked] = useState<SheetField | null>(null);
  useEffect(() => { if (!correcting) setPicked(null); }, [correcting]);

  if (!data || !typed) return <PdfPages sheet={here} url={url} title={title} zoom={zoom} setZoom={setZoom} editing={false} />;
  const told = (sheet: Rollable) => {
    const { rollable: r, bonus } = withEffects(sheet, token);
    return `${r.label}: ${[diceOnSheet(r, system, luck), r.kind === "attack" && (r.threat !== 20 || r.times !== 2) && `${r.threat}/×${r.times}`, bonus.from.length && bonusText(bonus)].filter(Boolean).join(", ")}`;
  };
  const may = c.controlled ? c.manager : c.mine || c.manager || c.controls, editing = writing && may && !correcting;
  /** An attack into the chat's roll pop-up: this token rolls it, its roll to hit, critical and damage filled in. */
  const attackWith = (hit: Rollable) => {
    const hurt = rollables.find(r => r.kind === "damage" && r.of === hit.label);
    aim({ way: "hurt", dice: hurt ? withEffects(hurt, token).rollable.roll : hit.damage ?? "", label: `${c.name}: ${hit.label}`.slice(0, 90), secret: false, roller: token,
      ...(hit.roll ? { hit: diceOnSheet(withEffects(hit, token).rollable, system), threat: hit.threat, times: hit.times } : {}) });
    openChat(true);
  };
  // one icon an attack, on the leftmost of its fields (its name, more often than its bonus)
  const attacks = new Map<string, Rollable>();
  for (const r of rollables)
    if (r.kind === "attack") { const was = attacks.get(r.label); if (!was || (r.field.page === was.field.page && r.field.rect[0] < was.field.rect[0])) attacks.set(r.label, r); }
  const layer = (i: number, page: PDFPageProxy) => (
    <>
      {may && !correcting && !editing && rollables.filter(r => r.field.page === i).map(r => <Spot key={key(r.field)} page={page} field={r.field} look="roll" title={told(r)} onClick={() => { rollFromSheet(c.name, r, token, luck); if (r.kind !== "damage") rolled(); }} />)}
      {may && !correcting && !editing && [...attacks.values()].filter(r => r.field.page === i).map(r => {
        const { style } = placed(page, r.field.rect);
        return <button key={`aim${key(r.field)}`} type="button" className="pdf-aim" title={tr("sheets.attackWithIt")} aria-label={`${tr("sheets.attackWithIt")}: ${r.label}`}
                       style={{ left: style.left, top: style.top, height: style.height }} onClick={() => attackWith(r)}><img src={diceIcon} alt="" /></button>;
      })}
      {correcting && data.spots.filter(f => f.page === i).map(f => {
        const r = rollables.find(x => x.field === f);
        return <Spot key={key(f)} page={page} field={f} look={[r ? "roll" : "other", marks[f.name] && "marked", picked === f && "picked"].filter(Boolean).join(" ")} title={r ? told(r) : f.printed ? f.text : f.name} onClick={() => setPicked(f)} />;
      })}
    </>
  );
  return (
    <>
      <PdfPages sheet={here} url={url} title={title} zoom={zoom} setZoom={setZoom} editing={editing} className={correcting ? "correcting" : undefined} layer={layer} />
      {correcting && picked && marksUrl && (
        <Correct key={key(picked)} field={picked} mark={marks[picked.name]} found={rollables.find(r => r.field === picked)}
                 save={async mark => setMarks((await api.patch<{ marks: Marks }>(marksUrl, { field: picked.name, mark })).marks)} />
      )}
    </>
  );
}

const key = (f: SheetField) => `${f.page}:${f.name}:${f.rect[0]}:${f.rect[1]}`;

function Spot({ page, field, look, title, onClick }: { page: PDFPageProxy; field: SheetField; look: string; title: string; onClick: () => void }) {
  return <button type="button" className={`pdf-spot ${look}`} title={title} aria-label={title} onClick={onClick} style={placed(page, field.rect).style} />;
}

// ------------------------------------------------------------------ what a field is
type CorrectProps = { field: SheetField; mark?: Mark; found?: Rollable; save: (mark: Mark | null) => Promise<void> };

function Correct({ field, mark, found, save }: CorrectProps) {
  const [kind, setKind] = useState<MarkKind | "">(mark?.kind ?? "");
  const [label, setLabel] = useState(mark?.label ?? "");
  const { run, busy, notice } = useAction((m: Mark | null) => save(m), err => err.message);
  const set = (k: MarkKind | "", l: string) => void run(k ? { kind: k, ...(l.trim() ? { label: l.trim() } : {}) } : null);
  return (
    <div className="pdf-correct">
      <strong title={field.name}>{found?.label ?? (field.printed ? field.text : field.name)}</strong>
      <select className="select-dropdown" aria-label={tr("sheets.whatField")} value={kind} disabled={busy} onChange={e => { const k = e.target.value as MarkKind | ""; setKind(k); set(k, label); }}>
        <option value="">{tr("sheets.asFound")}{found ? "" : tr("sheets.asFoundNothing")}</option>
        {MARK_KINDS.map(k => <option key={k} value={k}>{KINDS[k]}</option>)}
      </select>
      {kind && kind !== "none" && kind !== "critical" && (
        <input className="session-input-text" aria-label={tr("sheets.name")} placeholder={tr("common.name")} maxLength={MARKS.label} value={label}
               onChange={e => setLabel(e.target.value)} onBlur={() => { if (label !== (mark?.label ?? "")) set(kind, label); }}
               onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} />
      )}
      <InlineNotice notice={notice} />
    </div>
  );
}
