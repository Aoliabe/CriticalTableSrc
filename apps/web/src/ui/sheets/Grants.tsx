// Grants.tsx — "What it gives": a class or a race picked from the system lists what it brings (shared/sheet/grants.ts); what's ticked
// is added on Confirm, and can be undone. Opened by picking one, and by ★ on its entry in the form (a new level).
import { useMemo, useState } from "react";
import type { Grants, LibraryAction, SheetValues } from "@criticaltable/shared";
import { fromLibraryChange, libraryNamed, type EditedEntry, type EditedSheet } from "../../shared/sheet/jsonEdits";
import { grantsChange, grantsOf, leveled, levelOf, type GrantRow } from "../../shared/sheet/grants";
import { undoOf } from "../../shared/sheet/matching";
import { Modal } from "../Modal";
import type { Change, Save } from "./JsonSheetForm";
import { t as tr } from "../../i18n/i18n";

/** `values`: the sheet's changes as they're kept; without them nothing is offered. `made`: a sheet made here (its numbers too). */
export function useGrants({ sheet, library, values, save, made }: { sheet: EditedSheet | null; library?: LibraryAction[]; values?: SheetValues; save: Save; made?: boolean }) {
  const [id, setId] = useState<string | null>(null);
  const at = id && sheet ? sheet.sections.flatMap(s => s.entries.map(e => ({ e, s }))).find(x => x.e.id === id) : undefined;
  const grants = at?.e.from ? libraryNamed(library, at.e.from, at.s.kind)?.grants : undefined;
  return {
    /** The system's saved action put in that section; one that gives something says what. */
    add: (section: string, label: string, kind?: string) => {
      const change = fromLibraryChange(section, label);
      void save(change);
      if (values && libraryNamed(library, label, kind)?.grants) setId(Object.keys(change)[0]!.slice(0, -"|new".length));
    },
    opens: (e: EditedEntry, kind?: string) => (values && e.from && libraryNamed(library, e.from, kind)?.grants ? () => setId(e.id) : undefined),
    panel: at && grants && sheet && library && values
      ? <GrantsPanel key={at.e.id} sheet={sheet} library={library} grants={grants} entry={at.e} values={values} made={!!made} save={save} close={() => setId(null)} /> : null,
  };
}

function GrantsPanel({ sheet, library, grants, entry, values, made, save, close }: {
  sheet: EditedSheet; library: LibraryAction[]; grants: Grants; entry: EditedEntry; values: SheetValues; made: boolean; save: Save; close: () => void;
}) {
  const [level, setLevel] = useState(() => levelOf(sheet, library, grants, entry));
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  /** once added: what undoes it, and what was left to choose */
  const [done, setDone] = useState<{ back: Change; choose: { text: string; level: number }[] } | null>(null);
  const { rows, choose } = useMemo(() => grantsOf(sheet, library, grants, entry, level, made), [sheet, library, grants, entry, level, made]);
  const on = (r: GrantRow) => ticks[r.key] ?? r.fresh, picked = rows.filter(on), byLevel = leveled(grants);
  const confirm = () => {
    const change = grantsChange(grants, entry, picked, level);
    setDone({ back: undoOf(values, change), choose });
    void save(change);
  };
  const levelNote = (n: number) => byLevel && n > 1 && <small> · {tr("sheets.grants.at", { n })}</small>;
  const list = (of: GrantRow[]) => (
    <ul>{of.map(r => <li key={r.key}><label><input type="checkbox" checked={on(r)} onChange={ev => setTicks(t => ({ ...t, [r.key]: ev.target.checked }))} /> {r.text}{levelNote(r.level)}</label></li>)}</ul>
  );
  const entries = rows.filter(r => r.what === "entry"), numbers = rows.filter(r => r.what === "number"), left = done?.choose ?? choose;
  return (
    <Modal label={tr("sheets.grants")} onClose={close} className="modal-content je-grants">
      <h3 className="modal-title">{entry.label}</h3>
      {done ? <p>{tr("sheets.grants.done")}</p> : <>
        {!made && <p className="json-form-hint">{tr("sheets.grants.finished")}</p>}
        {byLevel && <label className="je-grants-level">{tr("sheets.grants.level")} <input className="session-input-text" type="number" min={1} max={100} value={level}
                                 onChange={ev => setLevel(Math.min(100, Math.max(1, Math.floor(Number(ev.target.value)) || 1)))} /></label>}
        {numbers.length > 0 && <><h4>{tr("sheets.grants.numbers")}</h4>{list(numbers)}</>}
        {entries.length > 0 && <><h4>{tr("sheets.grants")}</h4>{list(entries)}</>}
        {!rows.length && <p className="json-form-hint">{tr("sheets.grants.none")}</p>}
      </>}
      {left.length > 0 && <><h4>{tr("sheets.grants.choose")}</h4><ul className="je-grants-choose">{left.map((c, i) => <li key={i}>{c.text}{levelNote(c.level)}</li>)}</ul></>}
      <p className="je-match-bar">
        {done
          ? <button type="button" className="grey-button btn-compact" onClick={() => { void save(done.back); setDone(null); }}>{tr("sheets.grants.undo")}</button>
          : <button type="button" className="gold-button btn-compact" disabled={!Object.keys(grantsChange(grants, entry, picked, level)).length} onClick={confirm}>{tr("sheets.grants.confirm", { n: picked.length })}</button>}
        <button type="button" className="grey-button btn-compact" onClick={close}>{tr(done ? "common.close" : "common.cancel")}</button>
      </p>
    </Modal>
  );
}
