// JsonSheetForm.tsx — a JSON sheet's form (✎ on): every entry's label, value, roll, description; parts of a total (a skill's
// attribute, its training box…); entries added and taken out; the notes. Used at the tables (JsonSheet.tsx) and in the profile
// (JsonSheetViewer.tsx). Changes are handed to `save` as the character's (shared/sheet/jsonEdits.ts).
import { useEffect, useState, type DragEvent, type ReactNode } from "react";
import type { LibraryAction, SheetValue, SheetValues } from "@criticaltable/shared";
import { canGrow, entryNamed, partValue, signed, type Calculated, type JsonEntry, type JsonField, type JsonPart } from "../../shared/sheet/json";
import { cellKey, libraryOfKind, moveChange, newEntryId, notesChange, type EditedEntry, type EditedSheet, type EntryField } from "../../shared/sheet/jsonEdits";
import { changesText } from "../../shared/sheet/changes";
import type { FormulaWhy } from "../../shared/sheet/formula";
import type { SheetTabs } from "./SheetTabs";
import { SheetNotes } from "./SheetNotes";
import { ModsEdit, type ModRules } from "./Mods";
import { MatchAll, MatchButton, MatchRow, type Matching } from "./MatchSystem";
import { matchOf } from "../../shared/sheet/matching";
import { useGrants } from "./Grants";
import { useCreation } from "./Creation";
import editIcon from "../../../assets/editIcon.png";
import { t as tr } from "../../i18n/i18n";

export type Change = Record<string, SheetValue | null>;
export type Save = (change: Change) => Promise<void>;

/** Why a formula can't be worked out, in words. */
export function wrongText(w: { why: FormulaWhy; ref?: string }) {
  if (w.why === "name") return tr("sheets.formulaName", { name: w.ref ?? "" });
  if (w.why === "loop") return tr("sheets.formulaLoop", { name: w.ref ?? "" });
  if (w.why === "number") return tr("sheets.formulaNumber", { name: w.ref ?? "" });
  return tr(w.why === "dice" ? "sheets.formulaDice" : "sheets.formulaSyntax");
}

/** What a power gives the sheet, a line each, and those that can't be given ("⚠ Strenght: no such name"). */
export const changesNote = (e: JsonEntry) => [changesText(e.passive?.changes), ...(e.changeWrong ?? []).map(w => `⚠ ${w.to}: ${wrongText(w)}`)].filter(Boolean).join("\n");

/** "DES +1 · ½ nível +8 · treino +6 · outros +0": an unticked box and a part of nothing are left out. */
export function partsText(sheet: EditedSheet, parts: JsonPart[]) {
  return parts
    .filter(p => !(p.check && !p.on))
    .map(p => `${p.of ? short(p.of) : p.label} ${signed(partValue(sheet, p))}`)
    .join(" · ");
}
/** "Destreza" → "DES" */
/** Under a sheet's attack: what its roll pop-up starts with besides its dice (no test, damage type, effects, turn and resource costs). */
export function AttackNotes({ entry: e }: { entry: JsonEntry }) {
  const bits = [
    e.test === false && tr("chat.noTest"), e.hurts === false && tr("chat.noDamage"), e.hurts !== false && e.type,
    ...(e.effects ?? []).map(x => (x.turns ? `${x.name} (${x.turns})` : x.name)),
    e.turn && tr(`chat.cost.${e.turn}`), ...(e.cost ?? []).map(c => `-${c.value} ${c.resource}${c.each ? " ⟳" : ""}`),
  ].filter(Boolean);
  return bits.length ? <small className="json-attack-notes">{bits.join(" · ")}</small> : null;
}

export const short = (label: string) => label.normalize("NFD").replace(/[̀-ͯ]/g, "").slice(0, 3).toUpperCase();

/** Entries dragged by their handle (⠿) to another place in their section; `drop`: where one would land. */
export function useEntryDrag(save: Save) {
  const [held, setHeld] = useState<{ id: string; section: number } | null>(null), [over, setOver] = useState<string | null>(null);
  const done = () => { setHeld(null); setOver(null); };
  return {
    handle: (section: number, id: string): ReactNode => (
      <span className="json-drag" draggable title={tr("sheets.dragEntry")}
            onDragStart={ev => { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", id); setHeld({ id, section }); }}
            onDragEnd={done}>⠿</span>
    ),
    drop: (id: string) => (over === id && held?.id !== id ? "json-drop" : ""),
    target: (section: number, ids: string[], id: string) => (!held || held.section !== section ? {} : {
      onDragOver: (ev: DragEvent) => { ev.preventDefault(); setOver(id); },
      onDrop: (ev: DragEvent) => {
        ev.preventDefault();
        const change = moveChange(ids, held.id, id, ids.indexOf(held.id) < ids.indexOf(id));
        done();
        if (Object.keys(change).length) void save(change);
      },
    }),
  };
}
type Drag = ReturnType<typeof useEntryDrag>;

/** A new entry in that section (an attack, with a roll and damage to start from). */
export function addedEntry(title: string, attack: boolean): Change {
  const id = newEntryId(title);
  return { [`${id}|new`]: attack ? "attack" : "", [`${id}|label`]: tr("sheets.newEntry"), ...(attack ? { [`${id}|roll`]: "+0", [`${id}|damage`]: "1d6" } : {}) };
}

/** × that asks once more before it takes the entry out. */
export function RemoveEntry({ id, save, className = "je-tool je-gone" }: { id: string; save: Save; className?: string }) {
  const [arming, setArming] = useState(false);
  useEffect(() => { if (!arming) return; const t = setTimeout(() => setArming(false), 3000); return () => clearTimeout(t); }, [arming]);
  return (
    <button type="button" className={arming ? `${className} armed` : className} title={tr(arming ? "sheets.removeSure" : "sheets.removeEntry")}
            onClick={() => (arming ? void save({ [`${id}|gone`]: true }) : setArming(true))}>{arming ? tr("sheets.removeSure") : "×"}</button>
  );
}

/** `rules`: the system's kinds and saved actions (System -> Actions), for its kinds' sections. `tabs`: the sheet's, as it's shown.
 *  `matching`: at a table, for matching its entries to the system's. `made`: a sheet made here, not one that came finished.
 *  `values`: what was changed on it, needed by the guide (also with no system). */
export function SheetForm({ sheet, name, save, rules, tabs, matching, made, values = matching?.values }: { sheet: EditedSheet; name: string; save: Save; rules?: ModRules; tabs: SheetTabs; matching?: Matching; made?: boolean; values?: SheetValues }) {
  const drag = useEntryDrag(save), grants = useGrants({ sheet, library: rules?.library, values, save, made });
  const creation = useCreation({ sheet, rules, values, save, made });
  const add = (title: string, attack: boolean) => void save(addedEntry(title, attack));
  return (
    <div className="json-sheet json-form">
      <h2>{name}{sheet.system && <small> · {sheet.system}</small>}</h2>
      <p className="json-form-hint">{tr("sheets.formHint")}</p>
      {creation.button(true)}
      {matching && !!rules?.library?.length && <MatchAll sheet={sheet} library={rules.library} matching={matching} save={save} />}
      {tabs.bar}
      {sheet.sections.map((s, i) => {
        const shown = tabs.rows(s);
        if (!shown) return null;
        const grow = canGrow(sheet, s);
        return (
          <section key={i} className="json-section">
            {s.title && <h3>{s.title}</h3>}
            <ul className="json-edit-list">
              {shown.map(e => <EntryForm key={e.id} gives={grants.opens(e, s.kind)} sheet={sheet} entry={e} save={save} drag={drag} section={i} ids={s.entries.map(x => x.id)} grow={grow} fields={s.fields} mods={<ModsEdit e={e} kind={s.kind} rules={rules} save={save} />}
                match={matching && s.kind && libraryOfKind(rules?.library, s.kind).length ? { kind: s.kind, library: rules!.library!, matching } : undefined} />)}
            </ul>
            {grow && !tabs.looking && <SectionAdd title={s.title} kind={s.kind} attacks={allAttacks(s)} add={add}
                                 saved={libraryOfKind(rules?.library, s.kind)} addFrom={l => grants.add(s.title, l, s.kind)} />}
          </section>
        );
      })}
      {tabs.notes && <SheetNotes value={sheet.notes ?? ""} put={v => void save(notesChange(v))} />}
      {grants.panel}
      {creation.panel}
    </div>
  );
}

/** Every entry there is an attack (none in an empty section). */
export const allAttacks = (s: { entries: { kind?: string }[] }) => s.entries.length > 0 && s.entries.every(e => e.kind === "attack");
/** + Entry, always a plain one, and + Attack beside it; in a kind's section, + the kind's name (an entry of it, an attack where
 *  all of them are: `attacks`) and one of the system's saved actions of that kind (`saved`, added by `addFrom`). */
export function SectionAdd({ title, kind, attacks, add, saved, addFrom }: {
  title: string; kind?: string; attacks: boolean; add: (title: string, attack: boolean) => void; saved?: LibraryAction[]; addFrom?: (label: string) => void;
}) {
  return <>
    <button type="button" className="grey-button btn-compact json-add" onClick={() => add(title, !!kind && attacks)}>+ {kind || tr("sheets.addEntry")}</button>
    {!kind && <button type="button" className="grey-button btn-compact json-add" onClick={() => add(title, true)}>+ {tr("sheets.addAttack")}</button>}
    {!!saved?.length && addFrom && (
      <select className="select-dropdown json-add json-add-from" aria-label={tr("sheets.addFromSystem")} title={tr("sheets.addFromSystem.hint")} value=""
              onChange={ev => { if (ev.target.value) addFrom(ev.target.value); }}>
        <option value="">+ {tr("sheets.addFromSystem")}</option>
        {[...saved].sort((a, b) => a.label.localeCompare(b.label)).map(x => <option key={x.label} value={x.label}>{x.label}</option>)}
      </select>
    )}
  </>;
}

/** A table cell written where it's asked: a box, one of a choice's options, or text (a number, "=…" a formula). */
export function CellInput({ e, f, save, plain }: { e: EditedEntry; f: JsonField; save: Save; plain?: (v: string, put: (v: string) => void) => ReactNode }) {
  const key = cellKey(e.id, f.name), v = e.written?.[f.name] ?? e.cellFormulas?.[f.name] ?? e.cells?.[f.name];
  if (f.type === "check") return (
    <button type="button" className={v === true ? "json-box json-switch on" : "json-box json-switch"} aria-pressed={v === true} aria-label={f.name}
            onClick={() => void save({ [key]: v !== true })}>{v === true ? "●" : "○"}</button>
  );
  if (f.type === "choice") return (
    <select className="je-of" aria-label={f.name} value={v === undefined ? "" : String(v)} onChange={ev => void save({ [key]: ev.target.value })}>
      <option value="">—</option>
      {f.row && v !== undefined && v !== "" && !f.options?.includes(String(v)) && <option value={String(v)}>{String(v)}</option>}
      {f.options?.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  );
  const put = (x: string) => void save({ [key]: x.trim() });
  return <>{plain ? plain(v === undefined ? "" : String(v), put) : <Field className={f.type === "number" ? "je-num" : "je-roll"} value={v === undefined ? "" : String(v)} title={f.name} placeholder={f.name} commit={put} />}</>;
}

/** A kind's field that takes two of the grid's columns: words (Alvo, Pré-requisito), or a list with long options (Efeito). The same
 *  for every entry of a section, so their fields stay lined up. */
const wideField = (f: JsonField) => f.type === "text" || (f.type === "choice" && !!f.options?.some(o => o.length > 14));

function EntryForm({ sheet, entry: e, save, drag, section, ids, grow, fields, mods, match, gives }: { sheet: EditedSheet; entry: EditedEntry; save: Save; drag: Drag; section: number; ids: string[]; grow: boolean; fields?: JsonField[]; mods: ReactNode; match?: { kind: string; library: LibraryAction[]; matching: Matching }; gives?: () => void }) {
  const [linking, setLinking] = useState(false);
  const [about, setAbout] = useState(false), [using, setUsing] = useState(false), [giving, setGiving] = useState(false);
  const set = (f: EntryField, v: string) => void save({ [`${e.id}|${f}`]: v });
  const now = (v: unknown) => (v === undefined ? "" : String(v));
  // a field holding a formula shows the formula, and what it came to beside it
  const shown = (f: Calculated) => now(e.formulas?.[f] ?? e[f]);
  const came = (f: Calculated) => e.formulas?.[f] !== undefined && (
    <small className={e.wrong?.field === f ? "je-calc wrong" : "je-calc"} title={e.wrong?.field === f ? wrongText(e.wrong) : undefined}>= {e.wrong?.field === f ? "?" : now(e[f])}</small>
  );
  const attack = e.kind === "attack";
  return (
    <li className={`json-edit ${drag.drop(e.id)}`} {...drag.target(section, ids, e.id)}>
      <div className="json-edit-row">
        {drag.handle(section, e.id)}
        <Field className="je-label" value={e.label} title={tr("sheets.fieldLabel")} commit={v => v.trim() && set("label", v)} />
        {e.parts ? <PartsForm sheet={sheet} entry={e} save={save} /> : (
          <span className="je-fields">
            <Field className="je-value" value={shown("value")} placeholder={tr("sheets.fieldValue")} title={tr("sheets.fieldValue")} commit={v => set("value", v)} />{came("value")}
            {(e.max !== undefined || e.formulas?.max) && <>/<Field className="je-num" value={shown("max")} title={tr("sheets.fieldMax")} commit={v => set("max", v)} />{came("max")}</>}
            {!attack && (e.roll !== undefined || e.formulas?.roll) && <><Field className="je-roll" value={shown("roll")} placeholder="+5" title={tr("sheets.fieldRoll")} commit={v => set("roll", v)} />{came("roll")}</>}
            {attack && (
              <span className="je-attack">
                <label className="je-part">{tr("sheets.capHit")} <Field className="je-roll" value={shown("roll")} placeholder="+5" title={tr("sheets.fieldHit")} commit={v => set("roll", v)} />{came("roll")}</label>
                <label className="je-part">{tr("sheets.capDamage")} <Field className="je-roll" value={shown("damage")} placeholder="1d8+2" title={tr("sheets.fieldDamage")} commit={v => set("damage", v)} />{came("damage")}</label>
                <label className="je-part">{tr("sheets.capCritical")} <Field className="je-num" value={shown("threat")} placeholder="20" title={tr("sheets.fieldThreat")} commit={v => set("threat", v)} />{came("threat")}
                  ×<Field className="je-num" value={now(e.times)} placeholder="2" title={tr("sheets.fieldTimes")} commit={v => set("times", v)} />
                  <Field className="je-roll" value={shown("critDamage")} placeholder="+1d10" title={tr("sheets.fieldCritDamage")} commit={v => set("critDamage", v)} />{came("critDamage")}</label>
              </span>
            )}
          </span>
        )}
        <span className="je-tools">
        {gives && <button type="button" className="je-tool on" title={tr("sheets.grants")} onClick={gives}>★</button>}
        {match && <MatchButton on={matchOf(match.library, e, match.kind)?.label} open={linking} flip={() => setLinking(!linking)} />}
        <button type="button" className={e.check ? "je-tool on" : "je-tool"} aria-pressed={!!e.check} title={tr("sheets.canTurnOff")}
                onClick={() => void save(e.check ? { [`${e.id}|check`]: false, [`${e.id}|on`]: null } : { [`${e.id}|check`]: true, [`${e.id}|on`]: true })}>⏻</button>
        <button type="button" className={e.use || e.formulas?.use || using ? "je-tool on" : "je-tool"} aria-pressed={using} title={tr("sheets.fieldUse")} onClick={() => setUsing(!using)}>/r</button>
        <button type="button" className={e.passive?.changes || giving ? "je-tool on" : "je-tool"} aria-pressed={giving} title={tr("sheets.fieldChanges")} onClick={() => setGiving(!giving)}>±</button>
        <button type="button" className={e.text || e.source || about ? "je-tool on" : "je-tool"} aria-pressed={about} title={tr("sheets.fieldText")} onClick={() => setAbout(!about)}><img src={editIcon} alt="" /></button>
        {grow && <RemoveEntry id={e.id} save={save} />}
        </span>
      </div>
      {match && linking && <MatchRow e={e} {...match} save={save} close={() => setLinking(false)} />}
      {!!fields?.length && (
        <div className="je-cells">
          {fields.map(f => {
            const v = e.cellFormulas?.[f.name] ?? e.cells?.[f.name];
            return (
              <label key={f.name} className={`je-cell${wideField(f) ? " wide" : ""}${v === undefined || v === "" || v === false ? " empty" : ""}`}>
                <span className="je-cell-name" title={f.name}>{f.name}</span><CellInput e={e} f={f} save={save} />
              </label>
            );
          })}
        </div>
      )}
      {mods}
      {(using || e.use || e.formulas?.use) && (
        <div className="json-edit-row je-use-row">
          <Field className="je-use" value={shown("use")} placeholder="/r heal 2d8+%Sabedoria" title={tr("sheets.fieldUse")} commit={v => set("use", v)} />{came("use")}
        </div>
      )}
      {(giving || e.passive?.changes) && (
        <div className="json-edit-row je-use-row">
          <Field area className="je-use je-changes" value={changesText(e.passive?.changes)} placeholder={tr("sheets.changesExample").replace(/ ⏎ /g, "\n")} title={tr("sheets.changesHint")}
                 commit={v => void save({ [`${e.id}|changes`]: v, ...(v.trim() && !e.check && !e.passive?.changes ? { [`${e.id}|check`]: true, [`${e.id}|on`]: true } : {}) })} />
          <Field className="je-label" value={e.passive?.one ?? ""} placeholder={tr("sheets.oneAtATime")} title={tr("sheets.oneAtATimeHint")} commit={v => void save({ [`${e.id}|one`]: v })} />
          {!!e.changeWrong?.length && <small className="je-calc wrong">{e.changeWrong.map(w => `${w.to}: ${wrongText(w)}`).join(" · ")}</small>}
        </div>
      )}
      {about && <>
        <Field area className="je-text" value={e.text ?? ""} placeholder={tr("sheets.fieldText")} commit={v => set("text", v)} />
        <Field className="je-source" value={e.source ?? ""} placeholder={tr("sheets.fieldSource")} title={tr("sheets.fieldSource.hint")} commit={v => set("source", v)} />
      </>}
    </li>
  );
}

/** A total's parts: another entry's number (picked among that entry's section), a box, a number. */
export function PartsForm({ sheet, entry: e, save }: { sheet: EditedSheet; entry: EditedEntry; save: Save }) {
  return (
    <span className="je-parts">
      {e.parts!.map((p, n) => {
        const key = `${e.id}|p${n}`;
        if (p.of) {
          const from = sheet.sections.find(s => s.entries.some(x => x.label === p.of));
          const choices = from ? from.entries.filter(x => x.value !== undefined).map(x => x.label) : [p.of];
          return (
            <select key={n} className="je-of" value={p.of} title={p.label} onChange={ev => void save({ [`${key}of`]: ev.target.value })}>
              {choices.map(l => <option key={l} value={l}>{short(l)} {signed(Number(entryNamed(sheet, l)?.value) || 0)}</option>)}
            </select>
          );
        }
        if (p.check) return (
          <label key={n} className="je-check">
            <input type="checkbox" checked={!!p.on} onChange={ev => void save({ [`${key}on`]: ev.target.checked })} /> {p.label} {signed(p.value ?? 0)}
          </label>
        );
        return (
          <label key={n} className="je-part">{p.label} <Field className={p.formula ? "je-roll" : "je-num"} value={p.formula ?? String(p.value ?? 0)}
              commit={v => void save({ [key]: /^\s*=|%/.test(v) ? v.trim() : String(Number(v) || 0) })} />
            {p.formula && <small className={p.wrong ? "je-calc wrong" : "je-calc"} title={p.wrong ? wrongText(p.wrong) : undefined}>= {p.wrong ? "?" : p.value}</small>}</label>
        );
      })}
      <strong className="je-total">= {e.roll}</strong>
    </span>
  );
}

/** A text box that keeps what's typed until it's left (or Enter, on one line), then hands it over if it changed. */
export function Field({ value, commit, area, ...rest }: { value: string; commit: (v: string) => void; area?: boolean; className?: string; placeholder?: string; title?: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const done = () => { if (text !== value) commit(text); };
  return area
    ? <textarea {...rest} value={text} onChange={ev => setText(ev.target.value)} onBlur={done} />
    : <input {...rest} value={text} onChange={ev => setText(ev.target.value)} onBlur={done} onKeyDown={ev => { if (ev.key === "Enter") ev.currentTarget.blur(); if (ev.key === "Escape") { setText(value); } }} />;
}
