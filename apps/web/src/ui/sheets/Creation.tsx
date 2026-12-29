// Creation.tsx — "Create character": the steps of a sheet (its own, its system's, or worked out from it: creation.ts), one at a time:
// a race, the attributes, a class… A guide, not a gate: any step may be skipped or come back to, and the sheet is written on as always.
import { useMemo, useState } from "react";
import { rollValue, type CreationStep, type KitPart, type LibraryAction, type SheetValues } from "@criticaltable/shared";
import { boxCount, kitOf, plainRoll, rolledChange, stepsOf, type BoxCount } from "../../shared/sheet/creation";
import { nameKey } from "../../shared/sheet/formula";
import { begun, ofSort, takeBack } from "../../shared/sheet/grants";
import { canGrow, liveSheet, type JsonEntry } from "../../shared/sheet/json";
import { fromLibraryChange, libraryNamed, libraryOfKind, type EditedEntry, type EditedSheet } from "../../shared/sheet/jsonEdits";
import { Modal } from "../Modal";
import { useGrants } from "./Grants";
import { Field, PartsForm, RemoveEntry, addedEntry, type Save } from "./JsonSheetForm";
import type { ModRules } from "./Mods";
import { t as tr } from "../../i18n/i18n";

const NONE: LibraryAction[] = [];
type Guided = { sheet: EditedSheet | null; rules?: ModRules; values?: SheetValues; save: Save; made?: boolean };
/**
 * The button that opens it (`always`: also once it has begun) and the guide itself. The sheet's own steps go first, then its
 * system's, then the ones worked out from the sheet. A sheet that came with a character on it is offered those only as it's written.
 */
export function useCreation({ sheet, rules, values, save, made }: Guided) {
  const [open, setOpen] = useState(false);
  const library = rules?.library ?? NONE;
  const { steps, from } = useMemo(() => (sheet ? stepsOf(sheet, rules, !!made) : { steps: [], from: "auto" as const }), [sheet, rules, made]);
  if (!sheet || !values || !steps.length) return { button: () => null, panel: null };
  const started = steps.some(s => s.sort) ? begun(sheet, library, steps) : Object.keys(values).length > 0;
  return {
    button: (always?: boolean) => (always || (!started && (made || from === "sheet"))
      ? <p className="je-match-bar"><button type="button" className="gold-button btn-compact" onClick={() => setOpen(true)}>{tr("sheets.create")}</button></p> : null),
    panel: open ? <CreationGuide sheet={sheet} steps={steps} library={library} values={values} save={save} close={() => setOpen(false)} /> : null,
  };
}

export function CreationGuide({ sheet, steps: given, library, values, save, close }: { sheet: EditedSheet; steps: CreationStep[]; library: LibraryAction[]; values: SheetValues; save: Save; close: () => void }) {
  const [steps] = useState(given);                                      // the same ones while it's open, whatever is written
  // it opens where it was left: at the first pick still to make
  const [at, setAt] = useState(() => Math.max(0, begun(sheet, library, steps) ? steps.findIndex(s => s.sort && !ofSort(sheet, library, s.sort).length) : 0));
  const grants = useGrants({ sheet, library, values, save, made: true }), step = steps[at]!;
  const [rolled, setRolled] = useState<Record<string, Rolled>>({});     // kept while the guide is open: a second roll takes the first's place
  const live = useMemo(() => liveSheet(sheet, []).sheet, [sheet]);
  const sectionOf = (title?: string) => sheet.sections.find(s => nameKey(s.title) === nameKey(title ?? ""));
  const picked = step.sort ? ofSort(sheet, library, step.sort) : [];
  const ofThis = library.filter(x => step.sort && nameKey(x.sort ?? "") === nameKey(step.sort)), kind = ofThis[0]?.action.kind;
  const home = sectionOf(step.to?.[0]) ?? sheet.sections.find(s => s.kind && nameKey(s.kind) === nameKey(String(kind ?? "")));
  // what it comes to with everything added; a maximum alone counts too (nothing written as current yet)
  const text = (e: JsonEntry) => (e.parts ? e.roll ?? "" : e.max ? `${e.value ?? "–"} / ${e.max}` : String(e.value ?? ""));
  const nowOf = (e: EditedEntry) => { const x = live.sections.flatMap(s => s.entries).find(l => (l as EditedEntry).id === e.id), now = x && text(x); return now && now !== text(e) ? now : null; };
  const row = (e: EditedEntry, of?: string, whole?: boolean) => (
    <li key={e.id}><span>{e.label}{whole && !!e.value && <small> {String(e.value)}</small>}</span>
      <span className="je-tools">
        {grants.opens(e, of) && <button type="button" className="je-tool on" title={tr("sheets.grants")} onClick={grants.opens(e, of)}>★</button>}
        {whole ? <button type="button" className="je-tool je-gone" title={tr("sheets.create.takeBack")} aria-label={tr("sheets.create.takeBack")} onClick={() => void save(takeBack(sheet, library, e.id))}>×</button>
          : <RemoveEntry id={e.id} save={save} />}
      </span></li>
  );
  const fillsBy = (step.fill ?? []).map(name => ({ title: sectionOf(name)?.title, entries: sectionOf(name)?.entries ?? sheet.sections.flatMap(s => s.entries).filter(e => nameKey(e.label) === nameKey(name)) }));
  const fills = fillsBy.flatMap(x => x.entries), heads = fillsBy.length > 1;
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
        {step.kit && <Kit parts={kitOf(sheet, step.kit)} sheet={sheet} library={library} save={save} add={grants.add} rolled={rolled} setRolled={setRolled} />}
        {!step.sort && step.to?.map(title => {
          const s = sectionOf(title), options = libraryOfKind(library, s?.kind);
          return s && <details key={title} open={step.to!.length < 4 || s.entries.length > 0}><summary>{s.title}</summary>
            {options.length > 0 ? <>
              {s.entries.length > 0 && <ul className="je-create-has">{s.entries.map(e => row(e, s.kind))}</ul>}
              <Shelf options={options} add={l => grants.add(s.title, l, s.kind)} />
            </> : canGrow(sheet, s) ? <OwnList section={s} save={save} /> : <p className="drawer-hint">{tr("sheets.create.noShelf")}</p>}</details>;
        })}
        {step.count && fills.length > 0 && <Count {...boxCount(sheet, library, step.count, fills)} />}
        {fillsBy.map((f, n) => f.entries.length > 0 && <div key={n}>{heads && f.title && <h4>{f.title}</h4>}<ul className="je-create-fill">{f.entries.map(e => (
          <li key={e.id}><span>{e.label}</span>
            {e.parts ? <><PartsForm sheet={sheet} entry={e} save={save} />{nowOf(e) && <strong className="json-now"> → {nowOf(e)}</strong>}</> : <span>
              {plainRoll(e) ? <Field className="je-num" value={e.roll ?? ""} title={e.label} commit={v => void save({ [`${e.id}|roll`]: v })} />
                : e.formulas?.value ? <b>{String(e.value ?? "")}</b> : e.value === undefined && (e.roll || e.damage || e.use) ? <b>{e.roll ?? e.damage ?? e.use}</b> : <Field className="je-value" value={String(e.value ?? "")} title={e.label} commit={v => void save({ [`${e.id}|value`]: v })} />}
              {(e.max !== undefined || e.formulas?.max) && <>/<Field className="je-num" value={String(e.formulas?.max ?? e.max ?? "")} title={tr("sheets.fieldMax")} commit={v => void save({ [`${e.id}|max`]: v })} /></>}
              {nowOf(e) && <strong className="json-now"> → {nowOf(e)}</strong>}
            </span>}</li>
        ))}</ul></div>)}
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

/** A list the system has nothing for: the player's own words, a name and what goes with it. */
function OwnList({ section: s, save }: { section: EditedSheet["sections"][number]; save: Save }) {
  return <>
    {s.entries.length > 0 && <ul className="je-create-own">{s.entries.map(e => (
      <li key={e.id}><Field className="je-label" value={e.label} title={tr("sheets.fieldLabel")} commit={v => { if (v.trim()) void save({ [`${e.id}|label`]: v }); }} />
        <Field className="je-value" value={String(e.value ?? "")} title={e.label} commit={v => void save({ [`${e.id}|value`]: v })} />
        <RemoveEntry id={e.id} save={save} /></li>
    ))}</ul>}
    <button type="button" className="grey-button btn-compact" onClick={() => void save(addedEntry(s.title, false))}>+ {tr("sheets.newEntry")}</button>
  </>;
}

/** "7 of 11 · 4 left", and where they come from. It stays in sight as the list scrolls. */
function Count({ done, n, from }: BoxCount) {
  return (
    <p className="je-create-count" role="status">
      <b>{tr("sheets.create.count", { done, n })}</b>{done !== n && <> · {tr(done < n ? "sheets.create.left" : "sheets.create.over", { n: Math.abs(n - done) })}</>}
      <small>{from.map(x => `${x.label ?? tr("sheets.create.extra")} ${x.n}`).join(" + ")}</small>
    </p>
  );
}

type Rolled = { n: number; text: string };
/** What a new character starts with: what comes together, what's one of several, and the money's roll. ✓ once it's on the sheet. */
function Kit({ parts, sheet, library, save, add, rolled, setRolled }: { parts: KitPart[]; sheet: EditedSheet; library: LibraryAction[]; save: Save; add: (section: string, label: string, kind?: string) => void;
  rolled: Record<string, Rolled>; setRolled: (r: Record<string, Rolled>) => void }) {
  if (!parts.length) return null;
  return (
    <section className="je-create-kit"><h4>{tr("sheets.create.kit")}</h4>
      {parts.map((p, i) => {
        if (p.roll) {
          const last = rolled[p.title], roll = () => {
            let text = "";
            const n = rollValue(p.roll!, undefined, undefined, x => { text = x; }), change = rolledChange(sheet, p.to, n, last?.n);
            if (change) { setRolled({ ...rolled, [p.title]: { n, text } }); void save(change); }
          };
          return rolledChange(sheet, p.to, 0) && <p key={i}>{p.title} <button type="button" className="grey-button btn-compact" onClick={roll}>{last ? tr("sheets.create.again") : tr("sheets.create.roll", { dice: p.roll })}</button>
            {last && <span role="status"> {last.text}</span>}</p>;
        }
        const s = sheet.sections.find(x => nameKey(x.title) === nameKey(p.to));
        if (!s) return null;
        const items = (p.from ?? []).flatMap(l => libraryNamed(library, l, s.kind) ?? []), has = items.filter(x => s.entries.some(e => libraryNamed(library, e.from ?? e.label, s.kind) === x));
        if (!items.length) return null;
        if (p.all) {
          const missing = items.filter(x => !has.includes(x));
          return <p key={i}>{p.title}: {items.map(x => x.label).join(", ")}{" "}
            {missing.length ? <button type="button" className="grey-button btn-compact" onClick={() => void save(Object.assign({}, ...missing.map((x, n) => fromLibraryChange(s.title, x.label, n))))}>{tr(items.length > 1 ? "sheets.create.addAll" : "sheets.create.add")}</button> : "✓"}</p>;
        }
        return <details key={i}><summary>{p.title}{has.length ? ` ✓ ${has.map(x => x.label).join(", ")}` : ""}</summary><Shelf options={items} add={l => add(s.title, l, s.kind)} /></details>;
      })}
    </section>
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
