// JsonSheet.tsx — a character sheet written as JSON (shared/sheet/json.ts, docs/character-sheet-json.md): its sections, with
// what can be rolled as buttons. Like a PDF sheet, it fills the token's empty resources and offers its initiative in the turn order.
// With ✎ on (whoever may write on the sheet) it's a form: every entry's label, value, roll, description; parts of a total (a
// skill's attribute, its training box…); entries added and taken out; the notes. Changes are the character's, kept apart from
// the file (shared/sheet/jsonEdits.ts).
import { useEffect, useMemo, useRef, useState } from "react";
import { aimedRoll, mainDice, type Luck, type SheetCharacter, type SheetValues } from "@criticaltable/shared";
import { isOff, jsonRollables, signed, type Felt, type JsonEntry } from "../../../shared/sheet/json";
import { withEdits, type EditedEntry } from "../../../shared/sheet/jsonEdits";
import { AttackNotes, SheetForm, partsText, useEntryDrag, wrongText, type Change } from "../../../ui/sheets/JsonSheetForm";
import { SheetList, SheetTable, fieldTag, moreCells, type TableRow } from "../../../ui/sheets/SheetTable";
import type { Rollable } from "../../../shared/sheet/types";
import { api } from "../../../shared/api";
import { toast } from "../../../shared/notice";
import { useLoad } from "../../../ui/useLoad";
import { libText } from "../../../shared/libCache";
import { socket } from "../../network/sockets";
import { diceOnSheet, liveOf, rollFromSheet, say, withEffects } from "../../store/actions";
import { aim, noteSheetInit, openChat, table } from "../../store/tableStore";
import { LIMITS } from "@criticaltable/shared";
import { IconButton } from "../../../ui/IconButton";
import chatIcon from "../../../../assets/chatIcon.png";
import diceIcon from "../../../../assets/diceIcon.png";
import { useTable } from "../../store/useTable";
import { convertersMark, fillFrom, readJsonSheet } from "./sheetValues";
import { isModelSheet } from "@criticaltable/shared";
import { t as tr } from "../../../i18n/i18n";

type Props = {
  /** of this character at this table */
  base: string;
  url: string;
  /** the file, in the character's sheet */
  asset: number;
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

export function JsonSheet({ base, url, asset, character: c, token, luck, rolled, writing }: Props) {
  const converter = useTable(s => convertersMark(s.system.converters));
  const { data: file, error } = useLoad(async () => {
    return readJsonSheet(await libText(asset, url), table.getState().tokens[token]?.kind ?? "pc");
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
  const sheet = useMemo(() => (file && values ? withEdits(file, values) : null), [file, values]);

  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const flip = (k: string) => setOpen(o => { const n = new Set(o); if (!n.delete(k)) n.add(k); return n; });
  const drag = useEntryDrag(save);
  const system = useTable(s => s.system), effects = useTable(s => s.tokens[token]?.effects), resources = useTable(s => s.resources);
  // what's shown and rolled: the sheet as the token's effects leave it (the base still fills the token and is what's edited)
  const live = useMemo(() => (sheet ? liveOf(sheet, token) : null), [sheet, token, effects, system, resources]);
  const rollables = useMemo(() => (live ? jsonRollables(live.sheet, mainDice(system.rolls)) : []), [live, system]);
  useEffect(() => {                                                       // the token's resources, as the sheet has them
    if (!sheet) return;
    const mine = typedHere.current;
    typedHere.current = false;
    fillFrom(token, { fields: [], words: [], json: sheet }, asset, mine).catch(err => console.warn("The sheet's values:", err));
  }, [sheet, token, asset]);
  useEffect(() => {
    const init = rollables.find(r => r.kind === "initiative" && r.roll);
    if (init) noteSheetInit(token, diceOnSheet(withEffects(init, token).rollable, system));
  }, [rollables, system, effects, token]);

  if (error) return <p className="sheet-locked">{error.message}</p>;
  if (!sheet || !live) return <p className="sw-empty">{tr("sheets.openingSheet")}</p>;
  const may = c.mine || c.manager || c.controls;
  const editing = writing && (c.controlled ? c.manager : may);
  const roll = (r: Rollable) => { rollFromSheet(c.name, r, token, luck); if (r.kind !== "damage") rolled(); };
  // an attack's rolls show on the attack alone, not on the item that bears its name (the sword under Equipment)
  const of = (e: EditedEntry) => rollables.filter(r => r.label === e.label && r.field.name === e.label
    && (e.kind === "attack") === (r.kind === "attack" || r.kind === "damage"));
  /** An attack into the chat's roll pop-up: this token rolls it, its roll to hit, critical and damage filled in. */
  const attackWith = (e: EditedEntry) => {
    const rs = of(e), hit = rs.find(r => r.kind === "attack"), hurt = rs.find(r => r.kind === "damage");
    aim({ way: "hurt", dice: hurt ? withEffects(hurt, token).rollable.roll : "", label: `${c.name}: ${e.label}`.slice(0, 90), secret: false, roller: token,
      ...(e.cost ? { costs: e.cost } : {}), ...(hit?.setup ? { setup: hit.setup } : {}),
      ...(hit?.roll ? { hit: diceOnSheet(withEffects(hit, token).rollable, system), threat: hit.threat, times: hit.times } : {}) });
    openChat(true);
  };
  /** Said in the chat; one with a `use` ("/r heal 2d8+3") then opens the chat's roll pop-up with it, this token rolling. */
  const share = (e: EditedEntry) => {
    void shareEntry(c.name, e, live.felt.get(e)).catch(err => toast((err as Error).message, "err"));
    if (e.wrong?.field === "use") return toast(`${e.label}: ${wrongText(e.wrong)}`, "err");
    const a = e.use ? aimedRoll(e.use) : null;
    if (!a) return;
    aim({ ...a, label: (a.label || (a.way === "save" ? "" : `${c.name}: ${e.label}`)).slice(0, 90), secret: false, roller: token, ...(e.cost ? { costs: e.cost } : {}) });
    openChat(true);
  };
  /** An entry turned on or off (Mage armor cast, the armor taken off): kept for the character, and said in the chat. */
  const turn = (e: EditedEntry) => {
    const on = isOff(e);
    void save({ [`${e.id}|on`]: on });
    void say(tr(on ? "sheets.turnedOn" : "sheets.turnedOff", { name: c.name, entry: e.label })).catch(err => toast((err as Error).message, "err"));
  };
  const view = live.sheet;
  // a table's model sheet is everyone's: it goes by the character's name
  const name = isModelSheet(system, asset) ? c.name : sheet.name;
  if (editing) return <SheetForm sheet={sheet} name={name} save={save} />;
  return (
    <div className="json-sheet">
      <h2>{name}{sheet.system && <small> · {sheet.system}</small>}</h2>
      {view.sections.map((s, i) => {
        const rows: TableRow[] = s.entries.map(e => {
              const rolls = of(e), k = e.id, shown = open.has(k), box = e.parts?.find(p => p.check), felt = live.felt.get(e);
              const at = may ? drag.target(i, s.entries.map(x => x.id), k) : {}, drop = drag.drop(k);
              return { key: k, e, open: shown,
                headProps: { className: [isOff(e) ? "json-off" : "", drop].filter(Boolean).join(" ") || undefined, ...at },
                head: <>
                  {may && drag.handle(i, k)}
                  {may && e.kind === "attack" && rolls.length > 0 && <IconButton icon={diceIcon} className="json-icon json-attack" title={tr("sheets.attackWithIt")} onClick={() => attackWith(e)} />}
                  {may && e.kind !== "attack" && (e.say || e.text || felt || e.formulas?.use || e.use) && <IconButton icon={chatIcon} className="json-icon" title={[tr("sheets.sendToChat"), e.use].filter(Boolean).join("\n")} onClick={() => share(e)} />}
                  {e.check && (may
                    ? <button type="button" className={e.on ? "json-box json-switch on" : "json-box json-switch"} aria-pressed={!!e.on} title={tr(e.on ? "sheets.turnOff" : "sheets.turnOn")} onClick={() => turn(e)}>{e.on ? "●" : "○"}</button>
                    : <span className={e.on ? "json-box on" : "json-box"}>{e.on ? "●" : "○"}</span>)}
                  {box && <span className={box.on ? "json-box on" : "json-box"} title={box.label}>{box.on ? "●" : "○"}</span>}
                  {e.text || moreCells(s, e).length ? (
                    <button type="button" className="json-about-toggle" aria-expanded={shown} title={tr(shown ? "sheets.hideText" : "sheets.showText")} onClick={() => flip(k)}>
                      {shown ? "▾" : "▸"} {e.label}
                    </button>
                  ) : e.label}
                </>,
                bodyProps: { className: [e.wrong ? "json-wrong" : felt ? "json-fx" : "", isOff(e) ? "json-off" : "", drop].filter(Boolean).join(" ") || undefined, ...at,
                    title: [e.parts && partsText(view, e.parts), felt ? feltLine(e, felt) : Object.values(e.formulas ?? {}), e.offs?.length && tr("sheets.offNamed", { names: e.offs.join(", ") }), e.wrong && wrongText(e.wrong)].flat().filter(Boolean).join("\n") || undefined },
                body: <>
                  {!e.parts && e.value !== undefined && <span>{fieldTag(s, "value")}{e.value}{e.max !== undefined && ` / ${e.max}`}</span>}
                  {e.say && e.roll && <span className="json-roll">{fieldTag(s, "roll")}{e.roll}</span>}
                  {may && rolls.filter(r => r.roll).map(r => (
                    <button key={r.kind} type="button" className="gold-button btn-compact" onClick={() => roll(r)} aria-label={s.labels?.[r.kind === "damage" ? "damage" : "roll"]}
                      title={[e.parts && r.kind !== "damage" && partsText(view, e.parts), diceOnSheet(withEffects(r, token).rollable, system, luck)].filter(Boolean).join("\r\n")}>
                      {fieldTag(s, r.kind === "damage" ? "damage" : "roll")}{r.kind === "damage" ? `⚔ ${r.roll}` : r.roll.replace(new RegExp(`^${mainDice(system.rolls)}(?=[+-])`), "")}
                    </button>
                  ))}
                  {!may && rolls.filter(r => r.roll).map(r => <span key={r.kind} className="json-roll">{fieldTag(s, r.kind === "damage" ? "damage" : "roll")}{r.roll}</span>)}
                  {e.kind === "attack" && <AttackNotes entry={e} />}
                </> };
            });
        return (
          <section key={i} className="json-section">
            {s.title && <h3>{s.title}</h3>}
            {s.fields?.length ? <SheetTable section={s} rows={rows} /> : <SheetList section={s} rows={rows} />}
          </section>
        );
      })}
      {sheet.notes && <section className="json-section"><p className="json-notes">{sheet.notes}</p></section>}
    </div>
  );
}

/** An entry said in the chat: its name, its line, what it says. Each roll written in it ("Teste: [[1d20+22]]") is then
 *  rolled on its own, by the server, named after the entry and the words before it. */
async function shareEntry(character: string, e: EditedEntry, felt?: Felt) {
  const name = `${character}: ${e.label}`;
  const inline = /\[\[([^\]]+)\]\]/g, text = e.text ?? "";
  const value = e.value !== undefined && e.value !== "" ? `${e.value}${felt ? ` (${feltText(felt)})` : ""}` : felt ? feltText(felt) : "";
  const roll = e.say && e.roll ? e.roll : "";                                  // a roll the sheet says rather than rolls
  const body = [name, [value, roll].filter(Boolean).join(" · "), text.replace(inline, "$1")].filter(Boolean).join("\n");
  const cut = LIMITS.chatText;
  await say(body.length > cut ? body.slice(0, cut - 1) + "…" : body);
  for (const m of [...text.matchAll(inline)].slice(0, 3)) {                      // the chat takes 6 messages in 4 s
    const before = text.slice(0, m.index).split("\n").pop()!.replace(/[:\s]+$/, "").trim();
    // one the table's dice can't read ("[[floor((1d4cs>4)/4)]]", Roll20's own) is a notice; the next ones are still rolled
    await say(`/r ${m[1]!.trim()} ${[name, before.length <= 30 ? before : ""].filter(Boolean).join(" · ")}`.slice(0, cut))
      .catch(err => toast(`${m[0]}: ${(err as Error).message}`, "err"));
  }
}

/** "Enfraquecido −5, Fraco": the effects on an entry (with their numbers) and those reaching it through its formula (named). */
function feltText(f: Felt) {
  const own = new Map<string, number>();
  for (const x of f.own) if (!own.has(x.name)) own.set(x.name, x.n);
  return [...[...own].map(([name, n]) => `${name} ${signed(n).replace("-", "−")}`), ...f.through].join(", ");
}
/** "=5+%Agilidade+%Armadura = 29 · Enfraquecido −5 → 24": the base, the effects, what it is now. */
function feltLine(e: JsonEntry, f: Felt & { base: JsonEntry }) {
  const shown = (x: JsonEntry) => (x.value === undefined ? "" : `${x.value}${x.max !== undefined ? ` / ${x.max}` : ""}`);
  const was = shown(f.base), now = shown(e), formula = f.base.formulas?.value ?? f.base.formulas?.max;
  return `${formula ? `${formula} = ` : ""}${was ? `${was} · ` : ""}${feltText(f)}${now && now !== was ? ` → ${now}` : ""}`;
}
