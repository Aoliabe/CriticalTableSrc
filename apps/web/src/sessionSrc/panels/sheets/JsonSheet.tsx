// JsonSheet.tsx — a character sheet written as JSON (shared/sheet/json.ts, docs/character-sheet-json.md): its sections, with
// what can be rolled as buttons. Like a PDF sheet, it fills the token's empty resources and offers its initiative in the turn order.
// Whoever may write on it changes plain values, descriptions and table cells in place (a resource's now, an attribute, an item's
// weight) and rolls from the labels; in a section players may add to (`addable`, or every one when none is marked) they also
// rename, add and take out entries there. With ✎ on it's a form for the rest: every entry's label, value, roll, description; parts of a total (a
// skill's attribute, its training box…); entries added and taken out; the notes. Changes are the character's, kept apart from
// the file (shared/sheet/jsonEdits.ts).
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { aimedRoll, mainDice, type Luck, type SheetCharacter, type SheetValues } from "@criticaltable/shared";
import { canGrow, isOff, jsonRollables, signed, type Felt, type JsonEntry, type JsonField } from "../../../shared/sheet/json";
import { libraryOfKind, notesChange, turnChange, withEdits, type EditedEntry } from "../../../shared/sheet/jsonEdits";
import { AttackNotes, CellInput, RemoveEntry, SectionAdd, SheetForm, addedEntry, allAttacks, changesNote, partsText, useEntryDrag, wrongText, type Change } from "../../../ui/sheets/JsonSheetForm";
import { useGrants } from "../../../ui/sheets/Grants";
import { useCreation } from "../../../ui/sheets/Creation";
import { ModsEdit } from "../../../ui/sheets/Mods";
import { formulaLike } from "../../../shared/sheet/formula";
import { takesMods } from "../../../shared/sheet/mods";
import { SheetList, SheetTable, cellText, fieldTag, opens as hasMore, type TableRow } from "../../../ui/sheets/SheetTable";
import { Sections, sectionDrawn, sheetDrawn } from "../../../ui/sheets/Looked";
import { useSheetTabs } from "../../../ui/sheets/SheetTabs";
import { SheetNotes } from "../../../ui/sheets/SheetNotes";
import type { Rollable } from "../../../shared/sheet/types";
import { api } from "../../../shared/api";
import { toast } from "../../../shared/notice";
import { keepShadow } from "../../../shared/sheet/shadow";
import { useLoad } from "../../../ui/useLoad";
import { libText } from "../../../shared/libCache";
import { socket } from "../../network/sockets";
import { liveOf, rollFromSheet, say, sheetDice } from "../../store/actions";
import { aim, noteSheetInit, openChat, table, tableRules } from "../../store/tableStore";
import { LIMITS, SHEET_VALUES } from "@criticaltable/shared";
import { IconButton } from "../../../ui/IconButton";
import chatIcon from "../../../../assets/chatIcon.png";
import diceIcon from "../../../../assets/diceIcon.png";
import bookmarkIcon from "../../../../assets/bookmarkIcon.png";
import { useTable } from "../../store/useTable";
import { attackEntry, feltText, rollsOf, rolledAction, shareAndUse, takeAction } from "./entryAction";
import { convertJsonSheet, convertersMark, fillFrom } from "./sheetValues";
import { isModelSheet } from "@criticaltable/shared";
import { t as tr } from "../../../i18n/i18n";

type Props = {
  /** of this character at this table */
  base: string;
  url: string;
  /** the file, in the character's sheet */
  asset: number;
  /** which monster of it, when it's a bestiary */
  part?: string | null; partId?: string | null;
  character: SheetCharacter;
  token: string;
  luck: Luck;
  rolled: () => void;
  /** ✎ is on */
  writing: boolean;
};

/** `values` with `change`: null takes a field back to what the file says. */
const over = (values: SheetValues, change: Change) => {
  const out = { ...values };
  for (const [k, v] of Object.entries(change)) { if (v === null) delete out[k]; else out[k] = v; }
  return out;
};

export function JsonSheet({ base, url, asset, part, partId, character: c, token, luck, rolled, writing }: Props) {
  const converter = useTable(s => convertersMark(s.system.converters));
  const { data: file, error } = useLoad(async () => {
    const made = await convertJsonSheet(await libText(asset, url, part, partId), table.getState().tokens[token]?.kind ?? "pc");
    if (c.mine) void keepShadow(c.id, asset, made);                       // for its owner's profile
    return made.sheet;
  }, [url, converter]);
  const valuesUrl = `${base}/values/${asset}`;
  const [values, setValues] = useState<SheetValues | null>(null);
  // Answers can come back out of order (a save's echo on the socket after the next save): only the latest asked is taken,
  // and a reload waits until the saves under way are done.
  const sync = useRef({ asked: 0, saving: 0, missed: false, load: () => {} });
  useEffect(() => {
    let gone = false;
    const s = sync.current;
    s.load = () => {
      if (s.saving) { s.missed = true; return; }
      const at = ++s.asked;
      api.get<{ values: SheetValues }>(valuesUrl).then(
        r => { if (!gone && at === s.asked && !s.saving) setValues(r.values); },
        err => { console.warn("The sheet's changes:", err); if (!gone) setValues(v => v ?? {}); });
    };
    const changed = (d: { character: number; asset: number }) => { if (d.character === c.id && d.asset === asset) s.load(); };
    s.load();
    socket.on("sheet:values", changed);
    return () => { gone = true; s.load = () => {}; socket.off("sheet:values", changed); };
  }, [valuesUrl, c.id, asset]);
  const typedHere = useRef(false);                                        // the next change shown is one made here
  const save = async (change: Change) => {
    const s = sync.current, at = ++s.asked;
    typedHere.current = true;
    s.saving++;
    setValues(v => over(v ?? {}, change));
    try {
      const r = await api.patch<{ values: SheetValues }>(valuesUrl, { values: change });
      if (at === s.asked) setValues(r.values);
    } catch (err) {
      toast((err as Error).message || tr("sheets.couldNotSave"), "err");
      s.missed = true;                                                    // what's shown may not be what was kept
    } finally {
      s.saving--;
      if (!s.saving && (s.missed || at !== s.asked)) { s.missed = false; s.load(); }
    }
  };
  const actionRules = useTable(s => tableRules(s));                       // its kinds' sections and the columns on the system's lists
  const sheet = useMemo(() => (file && values ? withEdits(file, values, actionRules) : null), [file, values, actionRules]);

  const matching = useMemo(() => (file && values ? { values, tried: (change: Change) => withEdits(file, over(values, change), actionRules) } : undefined), [file, values, actionRules]);

  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const flip = (k: string) => setOpen(o => { const n = new Set(o); if (!n.delete(k)) n.add(k); return n; });
  const drag = useEntryDrag(save);
  const system = useTable(s => s.system), effects = useTable(s => s.tokens[token]?.effects), resources = useTable(s => s.resources);
  const sizeName = useTable(s => s.tokens[token]?.sizeName), sizeGave = useTable(s => s.tokens[token]?.sizeGave);     // a system's own size changes it too
  // the areas it stands in now: some effects work only there
  const inAreas = useTable(s => s.drawings.filter(d => d.inside?.includes(token)).map(d => d.id).join());
  // what's shown and rolled: the sheet as the token's effects leave it (the base still fills the token and is what's edited)
  const live = useMemo(() => (sheet ? liveOf(sheet, token) : null), [sheet, token, effects, sizeName, sizeGave, system, resources, inAreas]);
  const rollables = useMemo(() => (live ? jsonRollables(live.sheet, mainDice(system.rolls)) : []), [live, system]);
  useEffect(() => {                                                       // the token's resources, as the sheet has them
    if (!sheet) return;
    const mine = typedHere.current;
    typedHere.current = false;
    fillFrom(token, { fields: [], words: [], json: sheet }, asset, mine).catch(err => console.warn("The sheet's values:", err));
  }, [sheet, token, asset]);
  useEffect(() => {
    const init = rollables.find(r => r.kind === "initiative" && r.roll && !r.missing);
    if (init) noteSheetInit(token, sheetDice(init, token).dice);
  }, [rollables, system, effects, sizeName, token]);

  const may = c.mine || c.manager || c.controls;
  const editing = writing && (c.controlled ? c.manager : may);
  const tabs = useSheetTabs(sheet, { id: `${c.id}/${asset}`, writing: may });
  const made = isModelSheet(system, asset) || !!c.files.find(f => f.id === asset)?.copy || !!sheet?.made;       // here, from the game's model sheet; or as one
  const grants = useGrants({ sheet, library: actionRules.library, values: values ?? undefined, save, made });
  const creation = useCreation({ sheet, rules: actionRules, values: values ?? undefined, save, made });
  if (error) return <p className="sheet-locked">{error.message}</p>;
  if (!sheet || !live) return <p className="sw-empty">{tr("sheets.openingSheet")}</p>;
  const roll = (r: Rollable) => { rollFromSheet(c.name, r, token, luck); if (r.kind !== "damage") rolled(); };
  const of = (e: EditedEntry) => rollsOf(rollables, e);
  const attackWith = (e: EditedEntry) => attackEntry(c.name, token, live, asset, rollables, e);
  /** Said in the chat; one with a `use` ("/r heal 2d8+3") then opens the chat's roll pop-up with it, this token rolling. */
  const share = (e: EditedEntry) => shareAndUse(c.name, token, live, asset, e);
  /** An action's rolls (a spell that attacks): the cast panel or the roll pop-up, without saying it in the chat first. */
  const act = (e: EditedEntry) => takeAction(c.name, token, e, live, asset);
  /** An entry turned on or off (Mage armor cast, the armor taken off): kept for the character, and said in the chat. */
  const turn = (e: EditedEntry) => {
    const on = isOff(e);
    void save(turnChange(sheet, e.id, on));
    void say(tr(on ? "sheets.turnedOn" : "sheets.turnedOff", { name: c.name, entry: e.label })).catch(err => toast((err as Error).message, "err"));
  };
  const view = live.sheet;
  /** A value written in place: a plain one (not a formula's), by whoever may write on the sheet. What a power or an effect makes of
   *  it now is shown beside it: the number written is always the sheet's own. */
  const typed = (e: EditedEntry) => may && !e.formulas?.value && !e.wrong;
  const own = (e: EditedEntry): JsonEntry => live.felt.get(e)?.base ?? e;
  const nowText = (x: JsonEntry) => `${x.value ?? "–"}${x.max !== undefined ? ` / ${x.max}` : ""}`;
  /** Its label rolls it: an attack opens the pop-up, a roll is rolled (not one the sheet says, nor an action's: the chat icon has those). */
  const labelRoll = (e: EditedEntry): (() => void) | null => {
    if (!may) return null;
    const rs = of(e);
    if (e.kind === "attack") return rs.length ? () => attackWith(e) : null;
    const r = !e.say && rs.find(x => x.roll && x.kind !== "damage");
    return r ? () => roll(r) : null;
  };
  // a table's model sheet is everyone's: it goes by the character's name
  const name = isModelSheet(system, asset) ? c.name : sheet.name;
  if (editing) return <SheetForm sheet={sheet} name={name} save={save} rules={actionRules} tabs={tabs} matching={matching} made={made} />;
  return (
    <div {...sheetDrawn(view)}>
      <h2>{name}{sheet.system && <small> · {sheet.system}</small>}</h2>
      {may && creation.button()}
      {tabs.bar}
      <Sections of={view}>
      {view.sections.map((s, i) => {
        const shownNow = tabs.rows(s);
        if (!shownNow) return null;
        const grow = may && canGrow(view, s);
        /** a cell written in place: not a formula's */
        const cell = may ? (x: JsonEntry, f: JsonField) => {
          const e = x as EditedEntry;
          const was = e.written?.[f.name];                                // as it's written; its mods made it another
          if (f.formula || (was === undefined ? e.cellFormulas?.[f.name] : formulaLike(was))) return undefined;
          const input = <CellInput e={e} f={f} save={save} plain={(v, put) => <InPlace value={v} label={`${e.label}: ${f.name}`} put={put} />} />;
          return was === undefined ? input : <>{input}<strong className="json-now"> → {cellText(e, f)}</strong></>;
        } : undefined;
        const mods = may && takesMods(actionRules, s.kind), opens = (x: typeof s, e: EditedEntry) => mods || hasMore(x, e, may);
        const rows: TableRow[] = shownNow.map(e => {
              const rolls = of(e), k = e.id, shown = open.has(k), box = e.parts?.find(p => p.check && p.on) ?? e.parts?.find(p => p.check), felt = live.felt.get(e);
              const at = may ? drag.target(i, s.entries.map(x => x.id), k) : {}, drop = drag.drop(k);
              return { key: k, e, open: shown, mods: mods ? <ModsEdit e={e} kind={s.kind} rules={actionRules} save={save} /> : undefined,
                about: e.text && may ? <InPlaceText value={e.text} label={e.label} put={v => void save({ [`${e.id}|text`]: v || null })} /> : undefined,
                headProps: { className: [isOff(e) ? "json-off" : "", drop].filter(Boolean).join(" ") || undefined, ...at },
                head: <>
                  {may && drag.handle(i, k)}
                  {may && <IconButton icon={bookmarkIcon} className={e.pin ? "json-icon json-pin on" : "json-icon json-pin"} aria-pressed={!!e.pin}
                                      title={tr(e.pin ? "sheets.unpin" : "sheets.pin")} onClick={() => void save({ [`${e.id}|pin`]: e.pin ? null : true })} />}
                  {may && e.kind === "attack" && rolls.length > 0 && <IconButton icon={diceIcon} className="json-icon json-attack" title={tr("sheets.attackWithIt")} onClick={() => attackWith(e)} />}
                  {may && e.kind !== "attack" && rolledAction(e) && <IconButton icon={diceIcon} className="json-icon json-attack" title={tr("sheets.useIt")} onClick={() => act(e)} />}
                  {may && e.kind !== "attack" && (e.say || e.text || felt || e.formulas?.use || e.use || e.action) && <IconButton icon={chatIcon} className="json-icon" title={[tr("sheets.sendToChat"), e.use].filter(Boolean).join("\n")} onClick={() => share(e)} />}
                  {e.check && (may
                    ? <button type="button" className={e.on ? "json-box json-switch on" : "json-box json-switch"} aria-pressed={!!e.on} title={tr(e.on ? "sheets.turnOff" : "sheets.turnOn")} onClick={() => turn(e)}>{e.on ? "●" : "○"}</button>
                    : <span className={e.on ? "json-box on" : "json-box"}>{e.on ? "●" : "○"}</span>)}
                  {box && <span className={box.on ? "json-box on" : "json-box"} title={box.label}>{box.on ? "●" : "○"}</span>}
                  {opens(s, e) && (
                    <button type="button" className="json-about-toggle" aria-expanded={shown} title={tr(shown ? "sheets.hideText" : "sheets.showText")} onClick={() => flip(k)}>
                      {shown ? "▾" : "▸"}{labelRoll(e) || grow ? "" : ` ${e.label}`}
                    </button>
                  )}
                  {grow
                    ? <InPlace value={e.label} label={tr("sheets.fieldLabel")} put={v => { if (v) void save({ [`${e.id}|label`]: v }); }} />
                    : labelRoll(e)
                    ? <button type="button" className="json-about-toggle json-label-roll" title={tr("sheets.rollThis")} onClick={labelRoll(e)!}> {e.label}</button>
                    : !opens(s, e) && e.label}
                  {grow && <RemoveEntry id={e.id} save={save} className="json-remove" />}
                </>,
                bodyProps: { className: [e.wrong ? "json-wrong" : felt ? "json-fx" : "", isOff(e) ? "json-off" : "", drop].filter(Boolean).join(" ") || undefined, ...at,
                    title: [e.parts && partsText(view, e.parts), felt ? feltLine(e, felt) : Object.values(e.formulas ?? {}), e.offs?.length && tr("sheets.offNamed", { names: e.offs.join(", ") }), e.wrong && wrongText(e.wrong), changesNote(e)].flat().filter(Boolean).join("\n") || undefined },
                body: <>
                  {!e.parts && (e.value !== undefined || !!e.max) && (typed(e)
                    ? <span>{fieldTag(s, "value")}<InPlace value={String(own(e).value ?? "")} label={e.label} wraps put={v => void save({ [`${e.id}|value`]: v })} />{nowText(own(e)) !== nowText(e) ? <strong className="json-now"> → {nowText(e)}</strong> : e.max !== undefined && ` / ${e.max}`}</span>
                    : <span>{fieldTag(s, "value")}{nowText(e)}</span>)}
                  {e.say && e.roll && <span className="json-roll">{fieldTag(s, "roll")}{e.roll}</span>}
                  {may && rolls.filter(r => r.roll).map(r => (
                    <button key={r.kind} type="button" className="gold-button btn-compact" onClick={() => roll(r)} aria-label={s.labels?.[r.kind === "damage" ? "damage" : "roll"]}
                      title={[e.parts && r.kind !== "damage" && partsText(view, e.parts), sheetDice(r, token, luck).dice].filter(Boolean).join("\r\n")}>
                      {fieldTag(s, r.kind === "damage" ? "damage" : "roll")}{r.kind === "damage" ? `⚔ ${r.roll}` : r.roll.replace(new RegExp(`^${mainDice(system.rolls)}(?=[+-])`), "")}
                    </button>
                  ))}
                  {!may && rolls.filter(r => r.roll).map(r => <span key={r.kind} className="json-roll">{fieldTag(s, r.kind === "damage" ? "damage" : "roll")}{r.roll}</span>)}
                  {e.kind === "attack" && <AttackNotes entry={e} />}
                </> };
            });
        return (
          <section key={i} {...sectionDrawn(view, s.look)}>
            {s.title && <h3>{s.title}</h3>}
            {(() => {
              const after = grow && !tabs.looking && <div className="json-adds"><SectionAdd title={s.title} kind={s.kind} attacks={allAttacks(s)} add={(t, a) => void save(addedEntry(t, a))}
                                                                         saved={libraryOfKind(actionRules.library, s.kind)} addFrom={l => grants.add(s.title, l, s.kind)} /></div>;
              return s.fields?.length ? <SheetTable section={s} rows={rows} cell={cell} after={after} /> : <SheetList section={s} rows={rows} after={after} />;
            })()}
          </section>
        );
      })}
      {tabs.notes && (may || sheet.notes) && <SheetNotes value={sheet.notes ?? ""} drawn={sectionDrawn(view, undefined, true)} put={may ? v => void save(notesChange(v)) : undefined} />}
      </Sections>
      {grants.panel}
      {creation.panel}
    </div>
  );
}

/** A value changed where it's shown: kept on Enter or leaving it, put back on Escape. `wraps`: a long one takes as many lines as it needs. */
function InPlace({ value, label, wraps, put }: { value: string; label: string; wraps?: boolean; put: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const keep = () => { if (text.trim() !== value) put(text.trim()); };
  const box = {
    "aria-label": label, value: text, maxLength: LIMITS.chatText, onBlur: keep,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setText(e.target.value),
    onKeyDown: (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const el = e.currentTarget;
      if (e.key === "Enter") { e.preventDefault(); el.blur(); }
      if (e.key === "Escape") { setText(value); requestAnimationFrame(() => el.blur()); }
    },
  };
  // by the value kept, not the one being typed: another element would lose the focus
  return wraps && value.length > 14 ? <textarea className="json-in-place json-in-place-long" rows={2} {...box} />
    : <input className="json-in-place" size={Math.max(2, Math.min(text.length, 24))} {...box} />;
}

/** A description changed where it's shown: grows with its lines, kept on leaving it or Ctrl+Enter, put back on Escape. */
function InPlaceText({ value, label, put }: { value: string; label: string; put: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const keep = () => { if (text.trim() !== value.trim()) put(text.trim()); };
  return <textarea className="json-in-place json-in-place-text" aria-label={label} value={text} maxLength={SHEET_VALUES.text}
                   rows={Math.max(2, text.split("\n").length)} onChange={e => setText(e.target.value)} onBlur={keep}
                   onKeyDown={e => {
                     if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) e.currentTarget.blur();
                     if (e.key === "Escape") { setText(value); requestAnimationFrame(() => (e.target as HTMLTextAreaElement).blur()); }
                   }} />;
}

/** "=5+%Agilidade+%Armadura = 29 · Enfraquecido −5 → 24": the base, the effects, what it is now. */
function feltLine(e: JsonEntry, f: Felt & { base: JsonEntry }) {
  const shown = (x: JsonEntry) => (x.value === undefined ? "" : `${x.value}${x.max !== undefined ? ` / ${x.max}` : ""}`);
  const was = shown(f.base), now = shown(e), formula = f.base.formulas?.value ?? f.base.formulas?.max;
  return `${formula ? `${formula} = ` : ""}${was ? `${was} · ` : ""}${feltText(f)}${now && now !== was ? ` → ${now}` : ""}`;
}
