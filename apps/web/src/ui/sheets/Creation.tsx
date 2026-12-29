// Creation.tsx — "Create character": the system's steps (ActionRules.creation) over a sheet made here, one at a time: a race, the
// attributes, a class… A guide, not a gate: any step may be skipped or come back to, and the sheet is written on as always.
import { useMemo, useState } from "react";
import type { CreationStep, LibraryAction, SheetValues } from "@criticaltable/shared";
import { nameKey } from "../../shared/sheet/formula";
import { begun, ofSort, takeBack } from "../../shared/sheet/grants";
import { liveSheet, type JsonEntry } from "../../shared/sheet/json";
import { libraryOfKind, type EditedEntry, type EditedSheet } from "../../shared/sheet/jsonEdits";
import { Modal } from "../Modal";
import { useGrants } from "./Grants";
import { Field, PartsForm, RemoveEntry, type Save } from "./JsonSheetForm";
import type { ModRules } from "./Mods";
import { t as tr } from "../../i18n/i18n";

type Guided = { sheet: EditedSheet | null; rules?: ModRules; values?: SheetValues; save: Save; made?: boolean };
/** The button that opens it (`always`: also once it has begun) and the guide itself; neither where the system has no steps. */
export function useCreation({ sheet, rules, values, save, made }: Guided) {
  const [open, setOpen] = useState(false);
  const steps = rules?.creation, library = rules?.library;
  if (!made || !sheet || !values || !steps?.length || !library) return { button: () => null, panel: null };
  return {
    button: (always?: boolean) => (always || !begun(sheet, library, steps)
      ? <p className="je-match-bar"><button type="button" className="gold-button btn-compact" onClick={() => setOpen(true)}>{tr("sheets.create")}</button></p> : null),
    panel: open ? <CreationGuide sheet={sheet} steps={steps} library={library} values={values} save={save} close={() => setOpen(false)} /> : null,
  };
}

function CreationGuide({ sheet, steps, library, values, save, close }: { sheet: EditedSheet; steps: CreationStep[]; library: LibraryAction[]; values: SheetValues; save: Save; close: () => void }) {
  // it opens where it was left: at the first pick still to make
  const [at, setAt] = useState(() => Math.max(0, begun(sheet, library, steps) ? steps.findIndex(s => s.sort && !ofSort(sheet, library, s.sort).length) : 0));
  const grants = useGrants({ sheet, library, values, save, made: true }), step = steps[at]!;
  const live = useMemo(() => liveSheet(sheet, []).sheet, [sheet]);
  const sectionOf = (title?: string) => sheet.sections.find(s => nameKey(s.title) === nameKey(title ?? ""));
  const picked = step.sort ? ofSort(sheet, library, step.sort) : [];
  const ofThis = library.filter(x => step.sort && nameKey(x.sort ?? "") === nameKey(step.sort)), kind = ofThis[0]?.action.kind;
  const home = sectionOf(step.to?.[0]) ?? sheet.sections.find(s => s.kind && nameKey(s.kind) === nameKey(String(kind ?? "")));
  // what it comes to with everything added; a maximum alone counts too (nothing written as current yet)
  const text = (e: JsonEntry) => (e.max ? `${e.value ?? "–"} / ${e.max}` : String(e.value ?? ""));
  const nowOf = (e: EditedEntry) => { const x = live.sections.flatMap(s => s.entries).find(l => (l as EditedEntry).id === e.id), now = x && text(x); return now && now !== text(e) ? now : null; };
  const row = (e: EditedEntry, of?: string, whole?: boolean) => (
    <li key={e.id}><span>{e.label}{whole && !!e.value && <small> {String(e.value)}</small>}</span>
      <span className="je-tools">
        {grants.opens(e, of) && <button type="button" className="je-tool on" title={tr("sheets.grants")} onClick={grants.opens(e, of)}>★</button>}
        {whole ? <button type="button" className="je-tool je-gone" title={tr("sheets.create.takeBack")} aria-label={tr("sheets.create.takeBack")} onClick={() => void save(takeBack(sheet, library, e.id))}>×</button>
          : <RemoveEntry id={e.id} save={save} />}
      </span></li>
  );
  const fills = (step.fill ?? []).flatMap(name => sectionOf(name)?.entries ?? sheet.sections.flatMap(s => s.entries).filter(e => nameKey(e.label) === nameKey(name)));
  return (
    <Modal label={tr("sheets.create")} onClose={close} className="modal-content je-grants je-create">
      <h3 className="modal-title">{tr("sheets.create")}</h3>
      <nav className="je-create-steps">{steps.map((s, i) => (
        <button key={i} type="button" className={i === at ? "grey-button btn-compact on" : "grey-button btn-compact"} aria-current={i === at ? "step" : undefined} onClick={() => setAt(i)}>
          {i + 1}. {s.title}{s.sort && ofSort(sheet, library, s.sort).length ? " ✓" : ""}</button>
      ))}</nav>
      <div className="json-form je-create-body" key={at}>
        {step.text && <p className="je-pick-about">{step.text}</p>}
        {step.sort && <>
          {picked.length > 0 && <ul className="je-create-has">{picked.map(({ e, kind: k }) => row(e, k, true))}</ul>}
          {home && <Shelf options={ofThis} add={l => grants.add(home.title, l, home.kind)} />}
        </>}
        {!step.sort && step.to?.map(title => {
          const s = sectionOf(title), options = libraryOfKind(library, s?.kind);
          return s && <details key={title} open={step.to!.length < 4 || s.entries.length > 0}><summary>{s.title}</summary>
            {s.entries.length > 0 && <ul className="je-create-has">{s.entries.map(e => row(e, s.kind))}</ul>}
            {options.length > 0 && <Shelf options={options} add={l => grants.add(s.title, l, s.kind)} />}</details>;
        })}
        {fills.length > 0 && <ul className="je-create-fill">{fills.map(e => (
          <li key={e.id}><span>{e.label}</span>
            {e.parts ? <PartsForm sheet={sheet} entry={e} save={save} /> : <span>
              {e.formulas?.value ? <b>{String(e.value ?? "")}</b> : <Field className="je-value" value={String(e.value ?? "")} title={e.label} commit={v => void save({ [`${e.id}|value`]: v })} />}
              {(e.max !== undefined || e.formulas?.max) && <>/<Field className="je-num" value={String(e.formulas?.max ?? e.max ?? "")} title={tr("sheets.fieldMax")} commit={v => void save({ [`${e.id}|max`]: v })} /></>}
              {nowOf(e) && <strong className="json-now"> → {nowOf(e)}</strong>}
            </span>}</li>
        ))}</ul>}
      </div>
      <p className="je-match-bar">
        <button type="button" className="grey-button btn-compact" disabled={!at} onClick={() => setAt(at - 1)}>{tr("sheets.create.back")}</button>
        {at < steps.length - 1 && <button type="button" className="gold-button btn-compact" onClick={() => setAt(at + 1)}>{tr("sheets.create.next")}</button>}
        <button type="button" className={at < steps.length - 1 ? "grey-button btn-compact" : "gold-button btn-compact"} onClick={close}>{tr("common.close")}</button>
      </p>
      {grants.panel}
    </Modal>
  );
}

/** The system's, by name: one opened shows its text and is added from there. */
function Shelf({ options, add }: { options: LibraryAction[]; add: (label: string) => void }) {
  const [find, setFind] = useState(""), [open, setOpen] = useState("");
  const key = nameKey(find), shown = options.filter(o => !key || nameKey(o.label).includes(key)).sort((a, b) => a.label.localeCompare(b.label));
  return <>
    {options.length > 12 && <input className="session-input-text" type="search" placeholder={tr("sheets.grants.search")} aria-label={tr("sheets.grants.search")} value={find} onChange={ev => setFind(ev.target.value)} />}
    <ul className="je-shelf">{shown.slice(0, 200).map(o => (
      <li key={o.label}>
        <button type="button" className="json-about-toggle" aria-expanded={open === o.label} onClick={() => setOpen(open === o.label ? "" : o.label)}>{open === o.label ? "▾" : "▸"} {o.label}</button>
        <button type="button" className="grey-button btn-compact" onClick={() => add(o.label)}>{tr("sheets.create.add")}</button>
        {open === o.label && o.text && <p className="je-pick-about">{o.text}</p>}
      </li>
    ))}</ul>
  </>;
}
