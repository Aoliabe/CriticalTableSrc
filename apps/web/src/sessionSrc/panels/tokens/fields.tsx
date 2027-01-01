// fields.tsx — the pieces that a token's card, its details and "Add a token" share.
import { useEffect, useState } from "react";
import { LIMITS, canEditResources, forKind, seesHidden, sizeNamed, tokenSizes, type HpView, type Resource, type ResourceValue, type Token, type TokenKind, type TokenPatch } from "@criticaltable/shared";
import { CONDITION_COLORS, conditionName } from "../../../shared/conditionLook";
import { SavedInput, SavedTextarea } from "../../../ui/SavedField";
import { InlineNotice } from "../../../ui/InlineNotice";
import { useAction, type Notice } from "../../../ui/useAction";
import { middleOf } from "../../engine/map";
import { changeToken, sendToken } from "../../store/actions";
import { isMonsterHere, kindHere, mayHide, openMasterTab, table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { HP_VIEW_NAMES } from "../master/hpViews";
import { t as tr } from "../../../i18n/i18n";

const SIZES = [tr("token.11Medium"), tr("token.22Large"), tr("token.33Huge"), tr("token.44Gargantuan"), "5×5", "6×6"];
/** Its size: one of the system's own (System -> Lists), by name, or else a number of squares. A token without one of the system's
 *  shows the squares it takes until one is picked. */
export function SizeSelect({ size, name, className, disabled, onPick }: { size: number; name?: string; className: string; disabled?: boolean; onPick: (p: { size: number; sizeName?: string }) => void }) {
  const actions = useTable(s => s.system.actions), own = tokenSizes(actions), now = sizeNamed(actions, name);
  return (
    <select className={`select-dropdown ${className}`} disabled={disabled} value={own ? now?.name ?? "" : size}
            onChange={e => { const s = own?.find(x => x.name === e.target.value); onPick(s ? { size: s.cells, sizeName: s.name } : { size: Number(e.target.value) || size }); }}>
      {own ? <>
        {!now && <option value="">{SIZES[size - 1]}</option>}
        {own.map(s => <option key={s.name} value={s.name}>{`${s.name} (${s.cells}×${s.cells})`}</option>)}
      </> : SIZES.map((t, i) => <option key={t} value={i + 1}>{t}</option>)}
    </select>
  );
}

// ------------------------------------------------------------------ resources
type Values = Record<string, ResourceValue>;
type RowsProps = { values: Values; kind: TokenKind; onSave: (id: number, v: ResourceValue) => void; disabled?: boolean;
  /** only the pinned ones and those with a value, the rest one at a time from "+ Add resource" (a token's card) */
  pinnedOnly?: boolean };

/** What a token's card shows, and what waits behind its "+ Add resource" (with the one picked from it, which stays there while it's filled in). */
export function cardResources(own: Resource[], values: Values | undefined, picked: number | null) {
  const has = (r: Resource) => { const v = values?.[r.id]; return !!v && (v.v !== null || v.m !== null); };
  const top = own.filter(r => r.pinned || (r.id !== picked && has(r))), others = own.filter(r => !top.includes(r));
  return { top, others, shown: others.find(r => r.id === picked) };
}

/** "+ Add resource": the resources this token has nothing in yet, and for whoever may change the table's own, the way to a new one. */
export function AddResource({ others, pick }: { others: Resource[]; pick: (id: number) => void }) {
  const [open, setOpen] = useState(false);
  const maker = useTable(s => canEditResources(s.role));
  if (!others.length && !maker) return null;
  return (
    <div className="res-add">
      <button type="button" className="grey-button" aria-expanded={open} onClick={() => setOpen(!open)}>{tr("drawer.addResource")}</button>
      {open && (
        <div className="res-add-list">
          {others.map(r => <button key={r.id} type="button" className="grey-button" onClick={() => { pick(r.id); setOpen(false); }}><i style={{ background: r.color }} />{r.name}</button>)}
          {maker && <button type="button" className="grey-button" title={tr("token.newResourceHint")}
                            onClick={() => { table.setState({ systemAsked: "newResource", card: null }); openMasterTab("system"); }}>{tr("token.newResource")}</button>}
        </div>
      )}
    </div>
  );
}

/** One row per resource: "● HP [now] / [max]" for bars, "● Defense [value]" for single values. Saved as you leave a field. */
export function ResourceRows({ values, kind, onSave, disabled, pinnedOnly }: RowsProps) {
  const resources = useTable(s => s.resources), own = forKind(resources, kind);
  const [picked, setPicked] = useState<number | null>(null);
  if (!resources.length) return <p className="drawer-hint">{tr("token.loadingResources")}</p>;
  const row = (r: Resource) => <ResourceRow key={r.id} resource={r} value={values[r.id] ?? { v: null, m: null }} save={v => onSave(r.id, v)} disabled={disabled} />;
  if (!pinnedOnly) return own.map(row);
  const { top, others, shown } = cardResources(own, values, picked);
  return (
    <>
      {top.map(row)}
      {shown && row(shown)}
      {!disabled && <AddResource others={others.filter(r => r !== shown)} pick={setPicked} />}
    </>
  );
}

const num = (s: string) => (s.trim() === "" ? null : Math.round(Number(s) * 100) / 100);   // 7.5 m: up to 2 decimals
const text = (n: number | null) => (n === null ? "" : String(n));

type RowProps = { resource: Resource; value: ResourceValue; save: (v: ResourceValue) => void; disabled?: boolean };
function ResourceRow({ resource: r, value, save, disabled }: RowProps) {
  const bar = r.kind === "bar";
  const input = { type: "number", step: "any", className: "session-input-text", disabled };
  return (
    <div className={bar ? "res-row" : "res-row res-single"}>
      <span className="res-name"><i style={{ background: r.color }} />{r.name}</span>
      <SavedInput {...input} className="session-input-text res-v" placeholder={bar ? "now" : "value"} aria-label={bar ? tr("token.now", { name: r.name }) : r.name}
                  value={text(value.v)} onSave={s => save({ v: num(s), m: bar ? value.m : null })} />
      {bar && (
        <>
          <span className="res-sep">/</span>
          <SavedInput {...input} className="session-input-text res-m" min="0" placeholder={tr("common.max")} aria-label={tr("token.maximum", { name: r.name })}
                      value={text(value.m)} onSave={s => { const m = num(s); save({ m, v: value.v ?? m }); }} />
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ a token on the table
/** Changes a token for everyone, and says when that didn't work. One change doesn't wait for another. */
export function useTokenChange(id: string) {
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);
  const change = (patch: TokenPatch) => {
    changeToken(id, patch).catch((err: Error) => setNotice({ kind: "err", text: err.message }));
  };
  return { change, notice };
}

type FieldsProps = { token: Token; editable: boolean; change: (patch: TokenPatch) => void; prefix: "tc" | "tv"; autoFocus?: boolean };

export function NameField({ token: t, editable, change, prefix, autoFocus }: FieldsProps) {
  return <label>{tr("common.name")} <SavedInput className={`session-input-text ${prefix}-name`} maxLength={LIMITS.tokenName} disabled={!editable} autoFocus={autoFocus}
                                 value={t.name} onSave={v => change({ name: v.trim() })} /></label>;
}
export function SizeField({ token: t, editable, change, prefix }: FieldsProps) {
  const own = t.sizeOwn && (t.sizeOwn.sizeName || `${t.sizeOwn.size}×${t.sizeOwn.size}`);
  return <label title={own ? tr("token.sizeMoved", { size: own }) : undefined}>{prefix === "tv" ? tr("token.sizeGrid") : tr("common.size")} <SizeSelect className={`${prefix}-size`} disabled={!editable} size={t.size} name={t.sizeName} onPick={change} /></label>;
}
export function NotesField({ token: t, editable, change, prefix }: FieldsProps) {
  return <label>{tr("sessions.notes")} <SavedTextarea className={`session-input-text ${prefix}-notes`} rows={prefix === "tv" ? 4 : 3} maxLength={LIMITS.tokenNotes}
                                     placeholder={tr("token.anything")} disabled={!editable}
                                     value={t.notes} onSave={notes => change({ notes })} /></label>;
}
/** Whether someone else's monster is all this is to them: no notes either. */
export const isBlurred = (t: Token) => !seesHidden(table.getState().role) && isMonsterHere(t);

/** What players see of this one's HP; for those who run the table, on what they bring. */
export function HpViewField({ token: t, change }: FieldsProps) {
  const role = useTable(s => s.role);
  useTable(s => s.members);
  if (!seesHidden(role) || (!isMonsterHere(t) && !mayHide(t))) return null;
  return (
    <label>{tr("token.playersSeeHpAs")} <select className="select-dropdown tv-hp-view" value={t.hpView ?? ""} onChange={e => change({ hpView: (e.target.value || null) as HpView | null })}>
      <option value="">{isMonsterHere(t) ? tr("token.allMonsters") : tr("common.exactHp")}</option>
      {Object.entries(HP_VIEW_NAMES).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
    </select></label>
  );
}

/** Sends it to another map; for those who run the table. */
export function MapField({ token: t }: { token: Token }) {
  const maps = useTable(s => s.maps), mapId = useTable(s => s.mapId);
  const { run, notice } = useAction(async (id: string) => { const to = maps.find(m => m.id === id); if (to) await sendToken(t.id, id, await middleOf(to)); }, err => err.message);
  if (maps.length < 2) return null;
  return (
    <label>{tr("common.map")} <select className="select-dropdown tv-map" value={mapId ?? ""} onChange={e => void run(e.target.value)}>
      {maps.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
    </select><InlineNotice notice={notice} /></label>
  );
}

/** What players get instead of a monster's numbers. */
function Blurred({ token: { blur, res } }: { token: Token }) {
  const resources = useTable(s => s.resources);
  if (blur!.condition) return <p className="tc-condition" style={{ color: CONDITION_COLORS[blur!.condition] }}>{conditionName(blur!.condition)}</p>;
  return resources.filter(r => res?.[r.id]).map(r => (
    <div key={r.id} className="res-row">
      <span className="res-name"><i style={{ background: r.color }} />{r.name}</span>
      <span className="tc-blur-bar"><i style={{ width: `${res[r.id]!.v}%`, background: r.color }} /></span>
    </div>
  ));
}

export function TokenResources({ token: t, editable, change, pinnedOnly }: FieldsProps & { pinnedOnly?: boolean }) {
  useTable(s => s.members);                                              // whose it is decides its kind
  if (t.blur) return <Blurred token={t} />;
  return <ResourceRows values={t.res ?? {}} kind={kindHere(t)} disabled={!editable} pinnedOnly={pinnedOnly} onSave={(rid, v) => {
    // on top of what it holds by now: someone else may just have changed another one
    const res = table.getState().tokens[t.id]?.res ?? {};
    change({ res: { ...res, [rid]: v } });
  }} />;
}
