// Builder.tsx — the sheet workshop's editor: the sheet's name, system and notes; its sections (ready-made blocks or empty), each
// with entries of a kind (a number, a resource, an attack, a skill made of parts…) that asks only for its own fields. The sheet
// as the tables will show it is beside it, worked out as it's typed. New, open (your library, a file), save to your cloud, download.
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { actionKind, actionList, type ActionRules } from "@criticaltable/shared";
import { useT } from "../i18n/i18n";
import { ActionButton } from "../ui/ActionButton";
import { InlineNotice } from "../ui/InlineNotice";
import { Modal } from "../ui/Modal";
import { useAction } from "../ui/useAction";
import { useLoad } from "../ui/useLoad";
import { nameOf, type LibItem } from "../shared/library";
import { FIELD_TYPES, type JsonSheet } from "../shared/sheet/json";
import {
  ENTRY_TYPES, SECTION_BLOCKS, TURNS, emptyDraft, ofKind, fromSheet, moved, newCost, newEffect, newField, newPart, optionsOf, retype, isLabeled, usedFields, sectionBlock, shows, skillEntry,
  startEntry, type Draft, type DraftCost, type DraftEffect, type DraftEntry, type DraftField, type DraftPart, type DraftSection, type EntryType, type Field,
  type SectionBlock,
} from "./draft";
import { downloadSheet, myJsonFiles, readLibraryRules, readLibrarySheet, readSheet, saveSheet, sheetOf, type Origin } from "./files";
import { SheetPreview } from "./SheetPreview";

/** The action kinds and lists of the system the sheet is for (its file in your library), when one is picked. */
const Rules = createContext<ActionRules | null>(null);
/** A choice column's options: its system list's when it has one (and the system is picked), else as typed. */
const choicesOf = (f: DraftField, rules: ActionRules | null) => {
  const list = f.list && rules ? actionList(rules, f.list) : undefined;
  return list ? list.options.map(o => o.name) : optionsOf(f);
};

export type Props = {
  draft: Draft; origin: Origin; dirty: boolean;
  /** a change made here */
  change: (f: (d: Draft) => Draft) => void;
  /** another sheet in the workshop (new, opened, saved); `ask`: first ask whether to drop unsaved changes */
  load: (d: Draft, origin: Origin, ask?: boolean) => void;
  setOrigin: (o: Origin) => void;
  /** the draft is now kept in your cloud, as this file */
  saved: (d: Draft, origin: Origin) => void;
};

export function Builder({ draft, origin, dirty, change, load, setOrigin, saved }: Props) {
  const t = useT();
  const words = useWords();
  const setSection = (i: number, f: (s: DraftSection) => DraftSection) =>
    change(d => ({ ...d, sections: d.sections.map((s, k) => (k === i ? f(s) : s)) }));
  const labels = useMemo(() => [...new Set(draft.sections.flatMap(s => s.entries.map(e => e.label.trim())).filter(Boolean))], [draft]);
  const rules = useLoad(async () => (draft.rules ? readLibraryRules(draft.rules.assetId, draft.rules.title) : null), [draft.rules?.assetId]);

  return (
    <Rules.Provider value={draft.rules ? rules.data : null}>
    <div className="workshop-builder">
      <div className="workshop-editor">
        <Toolbar draft={draft} origin={origin} dirty={dirty} load={load} setOrigin={setOrigin} saved={saved} />
        <p className="profile-hint">{t("workshop.formulaHint")}</p>
        <div className="workshop-sheet-fields">
          <label>{t("workshop.sheetName")} <input className="session-input-text workshop-name" maxLength={80} value={draft.name}
                                                  onChange={e => change(d => ({ ...d, name: e.target.value }))} /></label>
          <label>{t("workshop.system")} <input className="session-input-text" maxLength={80} value={draft.system}
                                               onChange={e => change(d => ({ ...d, system: e.target.value }))} /></label>
          <RulesPick picked={draft.rules} pick={r => change(d => ({ ...d, rules: r }))} />
          {draft.rules && rules.error && <span className="error-msg" role="alert">{rules.error.message}</span>}
        </div>
        <datalist id="workshopLabels">{labels.map(l => <option key={l} value={l} />)}</datalist>
        <datalist id="workshop-tabs">{[...new Set(draft.sections.map(s => s.tab?.trim()).filter(Boolean))].map(x => <option key={x} value={x} />)}</datalist>
        {draft.sections.map((s, i) => (
          <SectionCard key={s.key} section={s} first={i === 0} last={i === draft.sections.length - 1} words={words}
                       set={f => setSection(i, f)}
                       move={by => change(d => ({ ...d, sections: moved(d.sections, i, by) }))}
                       remove={() => change(d => ({ ...d, sections: d.sections.filter((_, k) => k !== i) }))} />
        ))}
        <AddSection add={b => change(d => ({ ...d, sections: [...d.sections, sectionBlock(b, { ...words, title: b === "empty" ? "" : t(`workshop.block.${b}`) })] }))} />
        <label className="workshop-notes">{t("workshop.notes")}
          <textarea className="session-input-text" rows={3} maxLength={20000} value={draft.notes} onChange={e => change(d => ({ ...d, notes: e.target.value }))} />
        </label>
      </div>
      <Preview draft={draft} rules={draft.rules ? rules.data : null} />
    </div>
    </Rules.Provider>
  );
}

/** Which system file of your library gives the sheet its action kinds (a section of spells) and lists (a column's options). */
function RulesPick({ picked, pick }: { picked: Draft["rules"]; pick: (r: Draft["rules"]) => void }) {
  const t = useT();
  const { data: files } = useLoad(myJsonFiles, []);
  const list = files ?? (picked ? [{ asset_id: picked.assetId, title: picked.title } as LibItem] : []);
  return (
    <label title={t("workshop.rules.hint")}>{t("workshop.rules")}
      <select className="select-dropdown" value={picked?.assetId ?? ""}
              onChange={e => { const a = list.find(x => x.asset_id === Number(e.target.value)); pick(a ? { assetId: a.asset_id, title: nameOf(a) } : undefined); }}>
        <option value="">—</option>
        {list.map(a => <option key={a.asset_id} value={a.asset_id}>{nameOf(a)}</option>)}
      </select>
    </label>
  );
}

/** The names of the ready-made blocks, in the page's language. */
function useWords() {
  const t = useT();
  const list = (k: string) => t(k).split(",").map(w => w.trim()).filter(Boolean);
  return {
    attributes: list("workshop.words.attributes"), resources: list("workshop.words.resources"), skills: list("workshop.words.skills"),
    attack: t("workshop.words.attack"), training: t("workshop.words.training"), other: t("workshop.words.other"),
  };
}
type Words = ReturnType<typeof useWords>;

/** New, open, share, save, download: over the editor and over the Layout tab. */
export function Toolbar({ draft, origin, dirty, load, setOrigin, saved }: Omit<Props, "change">) {
  const t = useT();
  const [opening, setOpening] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const fromFile = useAction(async (file: File) => { load(fromSheet(readSheet(await file.text())), { assetId: null, shared: false }); }, e => e.message);
  const replace = dirty ? { question: t("workshop.replaceAsk"), yes: t("workshop.replace") } : undefined;
  return (
    <div className="workshop-toolbar">
      <ActionButton className="grey-button" confirm={replace} act={() => load(emptyDraft(), { assetId: null, shared: false }, false)}>{t("workshop.new")}</ActionButton>
      <button type="button" className="grey-button" onClick={() => setOpening(true)}>{t("workshop.open")}</button>
      <button type="button" className="grey-button" onClick={() => picker.current?.click()}>{t("workshop.openFile")}</button>
      <input ref={picker} type="file" accept="application/json,.json,.txt" hidden
             onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void fromFile.run(f); }} />
      <InlineNotice notice={fromFile.notice} />
      <span className="workshop-toolbar-gap" />
      <label className="workshop-share" title={t("workshop.shareHint")}>
        <input type="checkbox" checked={origin.shared} onChange={e => setOrigin({ ...origin, shared: e.target.checked })} /> {t("workshop.share")}
      </label>
      <ActionButton className="gold-button" act={async () => {
        const id = await saveSheet(draft, origin);
        saved(draft, { ...origin, assetId: id });
        return { kind: "ok", text: t("workshop.saved") };
      }}>{t("workshop.save")}</ActionButton>
      <ActionButton className="grey-button" act={() => downloadSheet(draft)}>{t("workshop.download")}</ActionButton>
      {opening && <OpenDialog onClose={() => setOpening(false)} onOpen={(d, o) => { load(d, o); setOpening(false); }} />}
    </div>
  );
}

/** The sheet as the tables will show it, or why it can't be one yet. */
function Preview({ draft, rules }: { draft: Draft; rules: ActionRules | null }) {
  const t = useT();
  const read = useMemo((): { sheet?: JsonSheet; why?: string } => { try { return { sheet: sheetOf(draft) }; } catch (e) { return { why: (e as Error).message }; } }, [draft]);
  return (
    <aside className="workshop-preview" aria-label={t("workshop.preview")}>
      {read.sheet ? <SheetPreview sheet={read.sheet} rules={rules ?? undefined} /> : <p className="empty-msg">{read.why}</p>}
    </aside>
  );
}

function AddSection({ add }: { add: (b: SectionBlock) => void }) {
  const t = useT();
  return (
    <div className="workshop-add">
      <span>{t("workshop.addSection")}</span>
      {SECTION_BLOCKS.map(b => <button key={b} type="button" className="grey-button" onClick={() => add(b)}>+ {t(`workshop.block.${b}`)}</button>)}
    </div>
  );
}

/** ↑ ↓ ✕ of a section or an entry. */
function Arrange({ first, last, move, remove, what }: { first: boolean; last: boolean; move: (by: -1 | 1) => void; remove: () => void; what: string }) {
  const t = useT();
  return (
    <span className="workshop-arrange">
      <button type="button" className="grey-button" disabled={first} title={t("workshop.moveUp", { what })} aria-label={t("workshop.moveUp", { what })} onClick={() => move(-1)}>↑</button>
      <button type="button" className="grey-button" disabled={last} title={t("workshop.moveDown", { what })} aria-label={t("workshop.moveDown", { what })} onClick={() => move(1)}>↓</button>
      <button type="button" className="red-button" title={t("workshop.remove", { what })} aria-label={t("workshop.remove", { what })} onClick={remove}>✕</button>
    </span>
  );
}

type SectionProps = {
  section: DraftSection; first: boolean; last: boolean; words: Words;
  set: (f: (s: DraftSection) => DraftSection) => void; move: (by: -1 | 1) => void; remove: () => void;
};
function SectionCard({ section: s, first, last, words, set, move, remove }: SectionProps) {
  const t = useT();
  const [type, setType] = useState<EntryType>("number");
  const setEntry = (j: number, f: (e: DraftEntry) => DraftEntry) => set(x => ({ ...x, entries: x.entries.map((e, k) => (k === j ? f(e) : e)) }));
  const add = () => set(x => ({
    ...x, entries: [...x.entries, type === "skill" ? skillEntry("", words.attributes[0] ?? "", words.training, words.other) : startEntry(type)],
  }));
  const what = s.title || t("workshop.section");
  const rules = useContext(Rules);
  return (
    <fieldset className="workshop-section">
      <legend className="workshop-section-head">
        <input className="session-input-text" placeholder={t("workshop.sectionTitle")} aria-label={t("workshop.sectionTitle")} maxLength={80}
               value={s.title} onChange={e => set(x => ({ ...x, title: e.target.value }))} />
        <label title={t("workshop.tabOf.hint")}>{t("workshop.tabOf")} <input className="session-input-text" size={10} maxLength={24} list="workshop-tabs" value={s.tab ?? ""}
               onChange={e => set(x => ({ ...x, tab: e.target.value || undefined }))} /></label>
        {!s.fields.length && <label>{t("workshop.columns")} <select className="select-dropdown" value={s.columns} onChange={e => set(x => ({ ...x, columns: Number(e.target.value) }))}>
          {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}
        </select></label>}
        {(s.kind || !!rules?.kinds.length) && (
          <label title={t("workshop.kind.hint")}>{t("workshop.kind")}
            <select className="select-dropdown" value={s.kind ?? ""} onChange={e => set(x => ofKind(x, rules ? actionKind(rules, e.target.value) : undefined))}>
              <option value="">—</option>
              {s.kind && !rules?.kinds.some(k => k.name === s.kind) && <option value={s.kind}>{s.kind}</option>}
              {rules?.kinds.map(k => <option key={k.name} value={k.name}>{k.name}</option>)}
            </select>
          </label>
        )}
        <label title={t("workshop.addable.hint")}><input type="checkbox" checked={!!s.addable} onChange={e => set(x => ({ ...x, addable: e.target.checked || undefined }))} /> {t("workshop.addable")}</label>
        <Arrange first={first} last={last} move={move} remove={remove} what={what} />
      </legend>
      <Fields section={s} set={set} />
      {s.entries.map((e, j) => (
        <EntryCard key={e.key} entry={e} section={s} first={j === 0} last={j === s.entries.length - 1} set={f => setEntry(j, f)}
                   move={by => set(x => ({ ...x, entries: moved(x.entries, j, by) }))}
                   remove={() => set(x => ({ ...x, entries: x.entries.filter((_, k) => k !== j) }))} />
      ))}
      <div className="workshop-add">
        <select className="select-dropdown" aria-label={t("workshop.entryType")} value={type} onChange={e => setType(e.target.value as EntryType)}>
          {ENTRY_TYPES.map(x => <option key={x} value={x}>{t(`workshop.type.${x}`)}</option>)}
        </select>
        <button type="button" className="grey-button" onClick={add}>+ {t("workshop.addEntry")}</button>
      </div>
    </fieldset>
  );
}

type EntryProps = { entry: DraftEntry; section: DraftSection; first: boolean; last: boolean; set: (f: (e: DraftEntry) => DraftEntry) => void; move: (by: -1 | 1) => void; remove: () => void };
function EntryCard({ entry: e, section: { fields, labels, hidden }, first, last, set, move, remove }: EntryProps) {
  const t = useT();
  // an attack that doesn't roll to hit asks for no roll or critical; one that doesn't roll damage, for no damage or its type
  const attack = e.type === "attack", tests = !attack || e.tests, hurts = !attack || e.hurts;
  const asked = (f: Field) => shows(e, f) && !hidden.includes(f) && (["roll", "threat", "times"].includes(f) ? tests : ["damage", "dtype"].includes(f) ? hurts : f === "critType" ? tests && hurts : true);
  const name = (f: Field) => (isLabeled(f) && labels[f]?.trim()) || t(`workshop.field.${f}`);
  const field = (f: Exclude<Field, "parts" | "cost" | "effects" | "turn" | "changes">, size = 10): ReactNode => asked(f) && (
    <label key={f} title={f === "dtype" || f === "critType" ? t(`workshop.${f}Hint`) : undefined}>{name(f)}
      <input className="session-input-text" size={size} maxLength={300} placeholder={t(`workshop.example.${f}`)} value={e[f]}
             onChange={ev => set(x => ({ ...x, [f]: ev.target.value }))} />
    </label>
  );
  return (
    <div className="workshop-entry">
      <div className="workshop-entry-head">
        <input className="session-input-text workshop-label" placeholder={t("workshop.label")} aria-label={t("workshop.label")} maxLength={80}
               value={e.label} onChange={ev => set(x => ({ ...x, label: ev.target.value }))} />
        <select className="select-dropdown" aria-label={t("workshop.entryType")} value={e.type} onChange={ev => set(x => retype(x, ev.target.value as EntryType))}>
          {ENTRY_TYPES.map(x => <option key={x} value={x}>{t(`workshop.type.${x}`)}</option>)}
        </select>
        <Arrange first={first} last={last} move={move} remove={remove} what={e.label || t("workshop.entry")} />
      </div>
      {attack && (
        <div className="workshop-fields">
          <label><input type="checkbox" checked={e.tests} onChange={ev => set(x => ({ ...x, tests: ev.target.checked }))} /> {t("workshop.tests")}</label>
          <label><input type="checkbox" checked={e.hurts} onChange={ev => set(x => ({ ...x, hurts: ev.target.checked }))} /> {t("workshop.hurts")}</label>
        </div>
      )}
      <div className="workshop-fields">
        {field("value", e.type === "text" ? 24 : 10)}{field("max")}{field("roll")}{field("damage")}{field("threat", 4)}{field("times", 4)}{field("dtype", 12)}{field("critType", 12)}{field("use", 24)}
        {!attack && asked("roll") && (
          <label title={t("workshop.clickHint")}>{t("workshop.click")}
            <select className="select-dropdown" value={e.say ? "say" : "roll"} onChange={ev => set(x => ({ ...x, say: ev.target.value === "say" }))}>
              <option value="roll">{t("workshop.click.roll")}</option>
              <option value="say">{t("workshop.click.say")}</option>
            </select>
          </label>
        )}
        {asked("turn") && (
          <label title={t("workshop.turnHint")}>{t("workshop.field.turn")}
            <select className="select-dropdown" value={e.turn} onChange={ev => set(x => ({ ...x, turn: ev.target.value as DraftEntry["turn"] }))}>
              {TURNS.map(c => <option key={c} value={c}>{c ? t(`chat.cost.${c}`) : "—"}</option>)}
            </select>
          </label>
        )}
      </div>
      {fields.some(f => f.name.trim()) && <Cells fields={fields} cells={e.cells} set={(k, v) => set(x => ({ ...x, cells: { ...x.cells, [k]: v } }))} />}
      {asked("parts") && <Parts parts={e.parts} set={parts => set(x => ({ ...x, parts }))} />}
      {asked("cost") && <Costs cost={e.cost} set={cost => set(x => ({ ...x, cost }))} />}
      {asked("effects") && <Effects effects={e.effects} set={effects => set(x => ({ ...x, effects }))} />}
      {asked("changes") && (
        <div className="workshop-parts">
          <span className="workshop-small">{t("workshop.field.changes")}</span>
          <textarea className="session-input-text workshop-changes" rows={Math.max(2, e.changes.split("\n").length)} maxLength={4000} placeholder={t("sheets.changesExample").replace(/ ⏎ /g, "\n")} title={t("sheets.changesHint")}
                    aria-label={t("workshop.field.changes")} value={e.changes}
                    onChange={ev => set(x => ({ ...x, changes: ev.target.value, ...(ev.target.value.trim() && !x.changes.trim() && !x.check ? { check: true, on: true } : {}) }))} />
          {!!e.changes.trim() && <>
            <input className="session-input-text" size={12} maxLength={40} placeholder={t("workshop.group")} title={t("workshop.groupHint")} aria-label={t("workshop.group")} value={e.group} onChange={ev => set(x => ({ ...x, group: ev.target.value }))} />
            <input className="session-input-text" size={12} maxLength={40} placeholder={t("sheets.oneAtATime")} title={t("sheets.oneAtATimeHint")} aria-label={t("sheets.oneAtATime")} value={e.one} onChange={ev => set(x => ({ ...x, one: ev.target.value }))} />
          </>}
        </div>
      )}
      <div className="workshop-fields">
        <label title={t("workshop.switchHint")}><input type="checkbox" checked={e.check} onChange={ev => set(x => ({ ...x, check: ev.target.checked, on: ev.target.checked }))} /> {t("workshop.switch")}</label>
        {e.check && <label><input type="checkbox" checked={e.on} onChange={ev => set(x => ({ ...x, on: ev.target.checked }))} /> {t("workshop.on")}</label>}
      </div>
      <details className="workshop-about" open={!!e.text || !!e.source || undefined}>
        <summary>{t("workshop.about")}</summary>
        <textarea className="session-input-text" rows={2} maxLength={4000} value={e.text} onChange={ev => set(x => ({ ...x, text: ev.target.value }))} />
        <input className="session-input-text" size={24} maxLength={80} placeholder={t("sheets.fieldSource")} title={t("sheets.fieldSource.hint")} aria-label={t("sheets.fieldSource")}
               value={e.source} onChange={ev => set(x => ({ ...x, source: ev.target.value }))} />
      </details>
    </div>
  );
}

/**
 * The section's columns: first the usual ones its entries' kinds ask for (Roll, Value…), each renamed as the sheet shows it or taken
 * out of the section (and put back); then its own (Item | Weight | Cost): each a name and a type; a choice's options; a number column may be added up.
 */
function Fields({ section: sec, set: setSection }: { section: DraftSection; set: (f: (s: DraftSection) => DraftSection) => void }) {
  const t = useT();
  const fields = sec.fields, used = usedFields(sec), shown = used.filter(f => !sec.hidden.includes(f)), gone = sec.hidden.filter(f => used.includes(f));
  const set = (fields: DraftField[]) => setSection(x => ({ ...x, fields }));
  const put = (i: number, f: Partial<DraftField>) => set(fields.map((x, k) => (k === i ? { ...x, ...f } : x)));
  const count = shown.length + fields.length;
  const rules = useContext(Rules), lists = [...rules?.lists ?? [], ...rules?.game ?? []];
  return (
    <details className="workshop-about workshop-columns" open={fields.length > 0 || sec.hidden.length > 0 || Object.keys(sec.labels).length > 0 || undefined}>
      <summary title={t("workshop.fieldsHint")}>{t("workshop.fields")}{count > 0 && ` (${count})`}</summary>
      {(shown.length > 0 || gone.length > 0) && <p className="workshop-small">{t("workshop.builtIn")}</p>}
      {shown.map(f => (
        <div key={f} className="workshop-part">
          <span className="workshop-builtin">{t(`workshop.field.${f}`)}</span>
          {isLabeled(f) && <input className="session-input-text" size={10} maxLength={24} placeholder={t("workshop.builtInLabel")} aria-label={`${t(`workshop.field.${f}`)}: ${t("workshop.builtInLabel")}`}
                                  value={sec.labels[f] ?? ""} onChange={e => setSection(x => ({ ...x, labels: { ...x.labels, [f]: e.target.value } }))} />}
          <button type="button" className="red-button" title={t("workshop.remove", { what: t(`workshop.field.${f}`) })} aria-label={t("workshop.remove", { what: t(`workshop.field.${f}`) })}
                  onClick={() => setSection(x => ({ ...x, hidden: [...x.hidden, f] }))}>✕</button>
        </div>
      ))}
      {gone.length > 0 && (
        <div className="workshop-part">
          {gone.map(f => (
            <button key={f} type="button" className="grey-button" title={t("workshop.builtInBack")}
                    onClick={() => setSection(x => ({ ...x, hidden: x.hidden.filter(h => h !== f) }))}>↺ {t(`workshop.field.${f}`)}</button>
          ))}
        </div>
      )}
      {fields.map((f, i) => (
        <div key={f.key} className="workshop-part">
          <input className="session-input-text" size={10} maxLength={24} placeholder={t("workshop.fieldName")} aria-label={t("workshop.fieldName")}
                 value={f.name} onChange={e => put(i, { name: e.target.value })} />
          <select className="select-dropdown" aria-label={t("workshop.fieldType")} value={f.type} onChange={e => put(i, { type: e.target.value as DraftField["type"] })}>
            {FIELD_TYPES.map(x => <option key={x} value={x}>{t(`workshop.fieldType.${x}`)}</option>)}
          </select>
          {f.type === "choice" && (lists.length > 0 || f.list) && (
            <select className="select-dropdown" title={t("workshop.fieldList.hint")} aria-label={t("workshop.fieldList")} value={f.list ?? ""}
                    onChange={e => put(i, { list: e.target.value || undefined })}>
              <option value="">{t("workshop.fieldList.none")}</option>
              {f.list && !lists.some(l => l.name === f.list) && <option value={f.list}>{f.list}</option>}
              {lists.map(l => <option key={l.name} value={l.name}>{l.name.startsWith("@") ? t(`gm.actions.game.${l.name.slice(1)}`) : l.name}</option>)}
            </select>
          )}
          {f.type === "choice" && <input className="session-input-text" size={18} maxLength={400} placeholder={t(f.list ? "workshop.fieldOptions.else" : "workshop.fieldOptions")} aria-label={t("workshop.fieldOptions")}
                                         value={f.options} onChange={e => put(i, { options: e.target.value })} />}
          {(f.type === "number" || f.type === "check") && (
            <select className="select-dropdown" title={t("workshop.fieldTotalHint")} aria-label={t("workshop.fieldTotal")} value={f.total === "all" ? "all" : f.total ? "on" : ""}
                    onChange={e => put(i, { total: e.target.value === "all" ? "all" : e.target.value === "on" })}>
              <option value="">{t("workshop.fieldTotal.none")}</option>
              <option value="on">{t("workshop.fieldTotal")}</option>
              <option value="all">{t("workshop.fieldTotal.all")}</option>
            </select>
          )}
          {f.type === "number" && <input className="session-input-text" size={16} maxLength={200} placeholder="=%Quantidade*%Espaços" title={t("workshop.fieldFormula.hint")}
                                         aria-label={t("workshop.fieldFormula")} value={f.formula ?? ""} onChange={e => put(i, { formula: e.target.value || undefined })} />}
          {f.type === "number" && !f.formula && <input className="session-input-text" size={3} maxLength={6} placeholder="0" title={t("workshop.fieldBlank.hint")}
                                                        aria-label={t("workshop.fieldBlank")} value={f.blank ?? ""} onChange={e => put(i, { blank: e.target.value || undefined })} />}
          <Arrange first={i === 0} last={i === fields.length - 1} move={by => set(moved(fields, i, by))} remove={() => set(fields.filter((_, k) => k !== i))}
                   what={f.name || t("workshop.field")} />
        </div>
      ))}
      {fields.length < 20 && <button type="button" className="grey-button" onClick={() => set([...fields, newField()])}>+ {t("workshop.field")}</button>}
    </details>
  );
}

/** An entry's cells, one per column of its section. */
function Cells({ fields, cells, set }: { fields: DraftField[]; cells: DraftEntry["cells"]; set: (key: string, v: string | boolean) => void }) {
  const rules = useContext(Rules);
  return (
    <div className="workshop-fields">
      {fields.filter(f => f.name.trim() && !f.formula?.trim()).map(f => {
        const v = cells[f.key];
        return f.type === "check" ? (
          <label key={f.key}><input type="checkbox" checked={v === true} onChange={e => set(f.key, e.target.checked)} /> {f.name}</label>
        ) : (
          <label key={f.key}>{f.name}
            {f.type === "choice" ? (
              <select className="select-dropdown" value={typeof v === "string" ? v : ""} onChange={e => set(f.key, e.target.value)}>
                <option value="">—</option>
                {typeof v === "string" && v && !choicesOf(f, rules).includes(v) && <option value={v}>{v}</option>}
                {choicesOf(f, rules).map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : (
              <input className="session-input-text" size={f.type === "number" ? 6 : 14} maxLength={f.type === "number" ? 300 : 200}
                     value={typeof v === "string" ? v : ""} onChange={e => set(f.key, e.target.value)} />
            )}
          </label>
        );
      })}
    </div>
  );
}

/** What a skill's roll adds up: another entry's number (its name), or a number; a box counts only when ticked. */
function Parts({ parts, set }: { parts: DraftPart[]; set: (p: DraftPart[]) => void }) {
  const t = useT();
  const put = (i: number, p: Partial<DraftPart>) => set(parts.map((x, k) => (k === i ? { ...x, ...p } : x)));
  return (
    <div className="workshop-parts">
      <span className="workshop-small">{t("workshop.field.parts")}</span>
      {parts.map((p, i) => (
        <div key={p.key} className="workshop-part">
          <input className="session-input-text" size={6} maxLength={24} placeholder={t("workshop.partLabel")} aria-label={t("workshop.partLabel")}
                 value={p.label} onChange={e => put(i, { label: e.target.value })} />
          <input className="session-input-text" size={12} maxLength={80} list="workshopLabels" placeholder={t("workshop.partOf")} aria-label={t("workshop.partOf")}
                 value={p.of} onChange={e => put(i, { of: e.target.value })} />
          {!p.of && <input className="session-input-text" size={8} maxLength={300} placeholder={t("workshop.partValue")} aria-label={t("workshop.partValue")}
                           value={p.value} onChange={e => put(i, { value: e.target.value })} />}
          <label title={t("workshop.boxHint")}><input type="checkbox" checked={p.check} onChange={e => put(i, { check: e.target.checked, on: e.target.checked })} /> {t("workshop.box")}</label>
          {p.check && <label><input type="checkbox" checked={p.on} onChange={e => put(i, { on: e.target.checked })} /> {t("workshop.on")}</label>}
          <button type="button" className="red-button" aria-label={t("workshop.remove", { what: p.label || t("workshop.part") })}
                  onClick={() => set(parts.filter((_, k) => k !== i))}>✕</button>
        </div>
      ))}
      {parts.length < 12 && <button type="button" className="grey-button" onClick={() => set([...parts, newPart()])}>+ {t("workshop.part")}</button>}
    </div>
  );
}

/** What using it costs: a resource's name (as the table calls it) and how much. */
function Costs({ cost, set }: { cost: DraftCost[]; set: (c: DraftCost[]) => void }) {
  const t = useT();
  const put = (i: number, c: Partial<DraftCost>) => set(cost.map((x, k) => (k === i ? { ...x, ...c } : x)));
  return (
    <div className="workshop-parts">
      <span className="workshop-small">{t("workshop.field.cost")}</span>
      {cost.map((c, i) => (
        <div key={c.key} className="workshop-part">
          <input className="session-input-text" size={8} maxLength={40} placeholder={t("workshop.costResource")} aria-label={t("workshop.costResource")}
                 value={c.resource} onChange={e => put(i, { resource: e.target.value })} />
          <input className="session-input-text" type="number" min={1} max={999} style={{ width: "5em" }} aria-label={t("workshop.costValue")}
                 value={c.value} onChange={e => put(i, { value: e.target.value })} />
          <button type="button" className="red-button" aria-label={t("workshop.remove", { what: c.resource || t("workshop.field.cost") })}
                  onClick={() => set(cost.filter((_, k) => k !== i))}>✕</button>
        </div>
      ))}
      {cost.length < 4 && <button type="button" className="grey-button" onClick={() => set([...cost, newCost()])}>+ {t("workshop.field.cost")}</button>}
    </div>
  );
}

/** The effects an attack puts on its targets: names as the table's System → Effects has them, and turns (empty: the effect's own). */
function Effects({ effects, set }: { effects: DraftEffect[]; set: (e: DraftEffect[]) => void }) {
  const t = useT();
  const put = (i: number, e: Partial<DraftEffect>) => set(effects.map((x, k) => (k === i ? { ...x, ...e } : x)));
  return (
    <div className="workshop-parts" title={t("workshop.effectsHint")}>
      <span className="workshop-small">{t("workshop.field.effects")}</span>
      {effects.map((e, i) => (
        <div key={e.key} className="workshop-part">
          <input className="session-input-text" size={12} maxLength={80} placeholder={t("workshop.effectName")} aria-label={t("workshop.effectName")}
                 value={e.name} onChange={ev => put(i, { name: ev.target.value })} />
          <input className="session-input-text" size={5} maxLength={12} placeholder={t("workshop.effectTurns")} aria-label={t("workshop.effectTurns")}
                 value={e.turns} onChange={ev => put(i, { turns: ev.target.value })} />
          <label className="workshop-small"><input type="checkbox" checked={!!e.crit} onChange={ev => put(i, { crit: ev.target.checked })} /> {t("workshop.effectCrit")}</label>
          <button type="button" className="red-button" aria-label={t("workshop.remove", { what: e.name || t("workshop.effect") })}
                  onClick={() => set(effects.filter((_, k) => k !== i))}>✕</button>
        </div>
      ))}
      {effects.length < 5 && <button type="button" className="grey-button" onClick={() => set([...effects, newEffect()])}>+ {t("workshop.effect")}</button>}
    </div>
  );
}

/** Your library's JSON files: the one picked opens, when it's a sheet. */
function OpenDialog({ onClose, onOpen }: { onClose: () => void; onOpen: (d: Draft, o: Origin) => void }) {
  const t = useT();
  const { data: files, error } = useLoad(myJsonFiles, []);
  const open = useAction(async (a: LibItem) => {
    const { sheet } = await readLibrarySheet(a.asset_id);
    onOpen(fromSheet(sheet), { assetId: a.asset_id, shared: a.share_rule === "all" });
  }, e => e.message);
  return (
    <Modal label={t("workshop.openTitle")} onClose={onClose}>
      <h2>{t("workshop.openTitle")}</h2>
      {error && <p className="empty-msg">{t("list.failed", { error: error.message })}</p>}
      <InlineNotice notice={open.notice} />
      {files && !files.length && <p className="empty-msg">{t("workshop.noJson")}</p>}
      <ul className="profile-list workshop-open-list">
        {files?.map(a => (
          <li key={a.asset_id}>
            <button type="button" className="grey-button" disabled={open.busy} onClick={() => void open.run(a)}>{nameOf(a)}</button>
          </li>
        ))}
      </ul>
      <button type="button" className="grey-button" onClick={onClose}>{t("common.close")}</button>
    </Modal>
  );
}
