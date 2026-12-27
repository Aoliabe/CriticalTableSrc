// MatchSystem.tsx — a sheet's spells and powers matched to the system's saved actions (shared/sheet/matching.ts), in the form (✎):
// 🔗 on an entry, and "Match with the system" for all those not matched yet. Nothing changes until it's confirmed.
import { useMemo, useState } from "react";
import type { LibraryAction, SheetValues } from "@criticaltable/shared";
import { libraryOfKind, type EditedEntry, type EditedSheet } from "../../shared/sheet/jsonEdits";
import { guesses, matchChange, matchDiff, matchOf, undoOf, unmatchChange, unmatched } from "../../shared/sheet/matching";
import type { Change, Save } from "./JsonSheetForm";
import linkIcon from "../../../assets/link.png";
import { t as tr } from "../../i18n/i18n";

/** What the matching needs of the sheet: its changes as they're kept, and how it would be with others. */
export type Matching = { values: SheetValues; tried: (change: Change) => EditedSheet };

/** The system's names of that kind, the closest first. The whole list is put in when it's opened: a sheet has many of these. */
function NamePick({ library, kind, name, value, none, put }: { library: LibraryAction[]; kind: string; name: string; value: string; none: string; put: (label: string) => void }) {
  const [all, setAll] = useState(false);
  const near = useMemo(() => guesses(library, name, kind).map(g => g.label), [library, name, kind]);
  const rest = useMemo(() => (all ? libraryOfKind(library, kind).map(x => x.label).sort((a, b) => a.localeCompare(b)) : []), [all, library, kind]);
  return (
    <select className="je-match-pick" aria-label={tr("sheets.match.pick", { name })} value={value} onPointerDown={() => setAll(true)} onFocus={() => setAll(true)} onChange={ev => put(ev.target.value)}>
      <option value="">{none}</option>
      {value && !near.includes(value) && !all && <option value={value}>{value}</option>}
      {near.length > 0 && <optgroup label={tr("sheets.match.closest")}>{near.map(l => <option key={l} value={l}>{l}</option>)}</optgroup>}
      {all && <optgroup label={tr("sheets.match.all")}>{rest.filter(l => !near.includes(l)).map(l => <option key={l} value={l}>{l}</option>)}</optgroup>}
    </select>
  );
}

/** What it would change in that entry, in small. */
function Diff({ was, now }: { was: EditedEntry; now?: EditedEntry }) {
  if (!now) return null;
  const d = matchDiff(was, now), bits = [
    ...d.cells.map(c => `${c.name}: ${c.was || "—"} → ${c.now || "—"}`),
    ...(d.text ? [tr("sheets.match.text")] : []),
    ...(d.gives ? [`${d.gives.replace(/\n/g, ", ")} (${tr("sheets.match.off")})`] : []),
  ];
  return <small className="je-match-diff">{bits.length ? bits.join(" · ") : tr("sheets.match.same")}</small>;
}
const entryIn = (sheet: EditedSheet | null, id: string) => sheet?.sections.flatMap(s => s.entries).find(e => e.id === id);

/** An entry's 🔗: lit when it's matched. */
export const MatchButton = ({ on, open, flip }: { on: string | undefined; open: boolean; flip: () => void }) => (
  <button type="button" className={on ? "je-tool on" : "je-tool"} aria-expanded={open} title={on ? tr("sheets.match.is", { name: on }) : tr("sheets.match.one")} onClick={flip}><img src={linkIcon} alt="" /></button>
);

/** …opened: which one it is, picked and then confirmed. */
export function MatchRow({ e, kind, library, matching, save, close }: { e: EditedEntry; kind: string; library: LibraryAction[]; matching: Matching; save: Save; close: () => void }) {
  const is = matchOf(library, e, kind)?.label ?? "";
  const [pick, setPick] = useState(() => { const first = guesses(library, e.label, kind, 2)[0]; return is || (first?.sure ? first.label : ""); });
  const change = pick === is ? null : pick ? matchChange(library, e, kind, pick) : unmatchChange(e);
  const now = useMemo(() => (change ? matching.tried(change) : null), [matching, pick, is]);
  return (
    <div className="json-edit-row je-use-row je-match">
      <NamePick library={library} kind={kind} name={e.label} value={pick} none={tr("sheets.match.none")} put={setPick} />
      <button type="button" className="grey-button btn-compact" disabled={!change} onClick={() => { if (change) void save(change); close(); }}>{tr("sheets.match.confirm")}</button>
      {change && <Diff was={e} now={entryIn(now, e.id)} />}
    </div>
  );
}

/** Every entry not matched yet, each with its best guess: what's confirmed is matched together, and can be undone. */
export function MatchAll({ sheet, library, matching, save }: { sheet: EditedSheet; library: LibraryAction[]; matching: Matching; save: Save }) {
  const [open, setOpen] = useState(false), [picks, setPicks] = useState<Record<string, string>>({}), [back, setBack] = useState<Change | null>(null);
  const left = useMemo(() => unmatched(sheet, library), [sheet, library]);
  const change = useMemo(() => Object.assign({}, ...left.map(u => {
    const pick = picks[u.entry.id] ?? u.guess ?? "";
    return pick ? matchChange(library, u.entry, u.kind, pick) : {};
  })) as Change, [left, picks, library]);
  const now = useMemo(() => (open ? matching.tried(change) : null), [open, matching, change]);
  const count = Object.keys(change).filter(k => k.endsWith("|from")).length;
  if (!open) return left.length || back ? (
    <p className="je-match-bar">
      {left.length > 0 && <button type="button" className="grey-button btn-compact" title={tr("sheets.match.hint")} onClick={() => { setPicks({}); setOpen(true); }}>{tr("sheets.match.open", { n: left.length })}</button>}
      {back && <button type="button" className="grey-button btn-compact" onClick={() => { void save(back); setBack(null); }}>{tr("sheets.match.undo")}</button>}
    </p>
  ) : null;
  return (
    <section className="je-match-all" aria-label={tr("sheets.match.title")}>
      <h3>{tr("sheets.match.title")}</h3>
      <p className="json-form-hint">{tr("sheets.match.hint")}</p>
      <ul>
        {left.map(u => {
          const pick = picks[u.entry.id] ?? u.guess ?? "";
          return (
            <li key={u.entry.id}>
              <span className="je-match-name" title={u.kind}>{u.entry.label}</span>
              <NamePick library={library} kind={u.kind} name={u.entry.label} value={pick} none={tr("sheets.match.leave")} put={l => setPicks(p => ({ ...p, [u.entry.id]: l }))} />
              {pick && <Diff was={u.entry} now={entryIn(now, u.entry.id)} />}
            </li>
          );
        })}
      </ul>
      <p className="je-match-bar">
        <button type="button" className="grey-button btn-compact" disabled={!count} onClick={() => { setBack(undoOf(matching.values, change)); void save(change); setOpen(false); }}>{tr("sheets.match.do", { n: count })}</button>
        <button type="button" className="grey-button btn-compact" onClick={() => setPicks(Object.fromEntries(left.map(u => [u.entry.id, ""])))}>{tr("sheets.match.clear")}</button>
        <button type="button" className="grey-button btn-compact" onClick={() => setOpen(false)}>{tr("common.cancel")}</button>
      </p>
    </section>
  );
}
