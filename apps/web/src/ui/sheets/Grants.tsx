// Grants.tsx — "What it gives": a class or a race picked from the system lists what it brings and what it lets the player choose
// (shared/sheet/grants.ts); what's ticked is added on Confirm, and can be undone. Opened by picking one, and by ★ on its entry in the
// form (a new level, another choice). Confirmed, it goes on to what it brought that gives something too (a subclass).
import { useMemo, useState, type ReactNode } from "react";
import type { Grants, LibraryAction, SheetValues } from "@criticaltable/shared";
import { fromLibraryChange, libraryNamed, type EditedEntry, type EditedSheet, type Picked } from "../../shared/sheet/jsonEdits";
import { grantsChange, grantsOf, leveled, levelOf, nextOf, type GrantRow, type PickRow } from "../../shared/sheet/grants";
import { nameKey } from "../../shared/sheet/formula";
import { undoOf } from "../../shared/sheet/matching";
import { Modal } from "../Modal";
import type { Change, Save } from "./JsonSheetForm";
import { t as tr } from "../../i18n/i18n";

/** A sheet that came finished has the numbers already: there only what brings entries is worth opening. */
const bringsEntries = (g: Grants) => g.steps.some(s => s.entries || s.pick?.some(p => (p.does ?? "entry") === "entry"));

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
    opens: (e: EditedEntry, kind?: string) => {
      const gives = values && e.from ? libraryNamed(library, e.from, kind)?.grants : undefined;
      return gives && (made || bringsEntries(gives)) ? () => setId(e.id) : undefined;
    },
    panel: at && grants && sheet && library && values
      ? <GrantsPanel key={at.e.id} sheet={sheet} library={library} grants={grants} entry={at.e} values={values} made={!!made} save={save} go={setId} close={() => setId(null)} /> : null,
  };
}

function GrantsPanel({ sheet, library, grants, entry, values, made, save, go, close }: {
  sheet: EditedSheet; library: LibraryAction[]; grants: Grants; entry: EditedEntry; values: SheetValues; made: boolean; save: Save; go: (id: string) => void; close: () => void;
}) {
  const [level, setLevel] = useState(() => levelOf(sheet, library, grants, entry));
  const [ticks, setTicks] = useState<Record<string, boolean>>({}), [chosen, setChosen] = useState<Picked>({});
  /** once added: what undoes it, what was left to choose, and the entries it added */
  const [done, setDone] = useState<{ back: Change; choose: { text: string; level: number }[]; added: string[] } | null>(null);
  const { rows, picks, choose } = useMemo(() => grantsOf(sheet, library, grants, entry, level, made), [sheet, library, grants, entry, level, made]);
  const on = (r: GrantRow) => ticks[r.key] ?? r.fresh, ticked = rows.filter(on), byLevel = leveled(grants);
  const change = done ? {} : grantsChange(sheet, library, grants, entry, { rows: ticked, picks }, level, chosen);
  const confirm = () => {
    setDone({ back: undoOf(values, change), choose, added: Object.keys(change).filter(k => k.endsWith("|new")).map(k => k.slice(0, -"|new".length)) });
    void save(change);
  };
  const levelNote = (n: number) => byLevel && n > 1 && <small> · {tr("sheets.grants.at", { n })}</small>;
  const list = (of: GrantRow[]) => (
    <ul>{of.map(r => <li key={r.key}><label><input type="checkbox" checked={on(r)} onChange={ev => setTicks(t => ({ ...t, [r.key]: ev.target.checked }))} /> {r.text}{levelNote(r.level)}</label></li>)}</ul>
  );
  /** What another choice of the same sort has taken: a skill isn't picked twice. */
  const elsewhere = (p: PickRow) => new Set(p.pick.does === "number" ? [] : picks.filter(o => o.key !== p.key && o.pick.does === p.pick.does && o.pick.to === p.pick.to)
    .flatMap(o => chosen[o.key] ?? o.had).map(x => nameKey(x)));
  const entries = rows.filter(r => r.what === "entry"), numbers = rows.filter(r => r.what === "number"), left = done?.choose ?? choose;
  const next = done ? nextOf(sheet, library, entry.id, done.added) : [];
  const count = ticked.length + picks.reduce((n, p) => n + (chosen[p.key] ?? []).filter(Boolean).length, 0);
  return (
    <Modal label={tr("sheets.grants")} onClose={close} className="modal-content je-grants">
      <h3 className="modal-title">{entry.label}</h3>
      {done ? <p>{tr("sheets.grants.done")}</p> : <>
        {!made && <p className="json-form-hint">{tr("sheets.grants.finished")}</p>}
        {byLevel && <label className="je-grants-level">{tr("sheets.grants.level")} <input className="session-input-text" type="number" min={1} max={100} value={level}
                                 onChange={ev => setLevel(Math.min(100, Math.max(1, Math.floor(Number(ev.target.value)) || 1)))} /></label>}
        {numbers.length > 0 && <><h4>{tr("sheets.grants.numbers")}</h4>{list(numbers)}</>}
        {entries.length > 0 && <><h4>{tr("sheets.grants")}</h4>{list(entries)}</>}
        {picks.map(p => <PickField key={p.key} row={p} note={levelNote(p.level)} taken={elsewhere(p)} value={chosen[p.key] ?? p.had} put={v => setChosen(c => ({ ...c, [p.key]: v }))} />)}
        {!rows.length && !picks.length && <p className="json-form-hint">{tr("sheets.grants.none")}</p>}
      </>}
      {left.length > 0 && <><h4>{tr("sheets.grants.choose")}</h4><ul className="je-grants-choose">{left.map((c, i) => <li key={i}>{c.text}{levelNote(c.level)}</li>)}</ul></>}
      <p className="je-match-bar">
        {next.map(e => <button key={e.id} type="button" className="gold-button btn-compact" onClick={() => go(e.id)}>{tr("sheets.grants.next", { name: e.label })}</button>)}
        {done
          ? <button type="button" className="grey-button btn-compact" onClick={() => { void save(done.back); setDone(null); setChosen({}); }}>{tr("sheets.grants.undo")}</button>
          : <button type="button" className="gold-button btn-compact" disabled={!Object.keys(change).length} onClick={confirm}>{count ? tr("sheets.grants.confirm", { n: count }) : tr("common.save")}</button>}
        <button type="button" className="grey-button btn-compact" onClick={close}>{tr(done ? "common.close" : "common.cancel")}</button>
      </p>
    </Modal>
  );
}

/** A choice: one from a list, some of them ticked, the same more than once (a list each), or typed when the system lists none. */
function PickField({ row: { pick: p, n, options, had }, note, taken, value, put }: { row: PickRow; note: ReactNode; taken: Set<string>; value: string[]; put: (v: string[]) => void }) {
  const [find, setFind] = useState("");
  const has = (x: string) => value.some(v => nameKey(v) === nameKey(x)), count = value.filter(Boolean).length;
  const free = options.filter(o => has(o.name) || !taken.has(nameKey(o.name)));
  const title = <h4>{p.title} <small>({count}/{n})</small>{note}</h4>;
  const slot = (i: number, v: string) => put(Array.from({ length: Math.max(n, value.length) }, (_, j) => (j === i ? v : value[j] ?? "")).filter(Boolean));
  if (p.does === "word" && !p.from) return <>{title}{Array.from({ length: n }, (_, i) => <Typed key={i} label={p.title} value={value[i] ?? ""} put={v => slot(i, v)} />)}</>;
  if (!options.length && !had.length) return <>{title}<p className="json-form-hint">{tr("sheets.grants.none")}</p></>;
  if (n === 1 || p.repeat) {
    const about = n === 1 ? options.find(o => nameKey(o.name) === nameKey(value[0] ?? ""))?.text : undefined;
    return <>
      {title}
      {Array.from({ length: n }, (_, i) => (
        <select key={i} className="select-dropdown" aria-label={p.title} value={free.find(o => nameKey(o.name) === nameKey(value[i] ?? ""))?.name ?? ""} onChange={ev => slot(i, ev.target.value)}>
          <option value="">—</option>
          {free.map(o => <option key={o.name} value={o.name}>{o.name}</option>)}
        </select>
      ))}
      {about && <p className="je-pick-about">{about}</p>}
    </>;
  }
  const key = nameKey(find), shown = free.filter(o => !key || has(o.name) || nameKey(o.name).includes(key));
  return <>
    {title}
    {free.length > 12 && <input className="session-input-text" type="search" placeholder={tr("sheets.grants.search")} aria-label={tr("sheets.grants.search")} value={find} onChange={ev => setFind(ev.target.value)} />}
    <ul className="je-picks">{shown.map(o => (
      <li key={o.name} title={o.text}><label><input type="checkbox" checked={has(o.name)} disabled={!has(o.name) && count >= n}
        onChange={() => put(has(o.name) ? value.filter(v => nameKey(v) !== nameKey(o.name)) : [...value, o.name])} /> {o.name}</label></li>
    ))}</ul>
  </>;
}
/** Kept once it's left: a comma would make it two. */
function Typed({ label, value, put }: { label: string; value: string; put: (v: string) => void }) {
  const [text, setText] = useState(value);
  return <input className="session-input-text" aria-label={label} value={text} maxLength={80} onChange={ev => { const v = ev.target.value.replace(/,/g, ""); setText(v); put(v.trim()); }} />;
}
