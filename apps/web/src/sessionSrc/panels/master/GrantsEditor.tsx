// GrantsEditor.tsx — in the action builder, what a race, a class or a background brings (LibraryAction.grants), step by step;
// and System -> Creating a character, the steps an empty sheet made from this system is filled in by (ActionRules.creation).
import { useId, useState } from "react";
import { PICKS, cleanActionRules, cleanSystem, type CreationStep, type KitPart, type LibraryAction } from "@criticaltable/shared";
import { LINES, newLine, newPick, type DraftLine, type DraftPick, type DraftStep, type GrantsDraft, type LineIs } from "../../../shared/sheet/grantsDraft";
import { libraryNamed } from "../../../shared/sheet/jsonEdits";
import { SavedInput } from "../../../ui/SavedField";
import { Section } from "../drawer/Section";
import { useSystem } from "./systemSource";
import { t } from "../../../i18n/i18n";

const at = <T,>(all: T[], i: number, patch: Partial<T>) => all.map((x, j) => (j === i ? { ...x, ...patch } : x));
const without = <T,>(all: T[], i: number) => all.filter((_, j) => j !== i);
const Remove = ({ onClick }: { onClick: () => void }) => <button type="button" className="grey-button btn-compact" aria-label={t("common.remove")} onClick={onClick}>×</button>;
const sortsOf = (library: readonly LibraryAction[]) => [...new Set(library.flatMap(x => x.sort ?? []))].sort((a, b) => a.localeCompare(b));

/** A sort, typed or one the list has already. */
export function SortInput({ library, value, onChange }: { library: readonly LibraryAction[]; value: string; onChange: (v: string) => void }) {
  const id = useId();
  return (<>
    <input className="session-input-text" list={id} maxLength={80} value={value} aria-label={t("gm.grants.sort")} placeholder={t("gm.grants.sort.example")} onChange={e => onChange(e.target.value)} />
    <datalist id={id}>{sortsOf(library).map(s => <option key={s} value={s} />)}</datalist>
  </>);
}

export function GrantsEditor({ draft, library, set }: { draft: GrantsDraft; library: readonly LibraryAction[]; set: (d: GrantsDraft) => void }) {
  const { steps } = draft, putStep = (i: number, p: Partial<DraftStep>) => set({ ...draft, steps: at(steps, i, p) });
  return (
    <details className="grants-editor">
      <summary>{t("gm.grants")}{steps.length ? ` (${steps.length})` : ""}</summary>
      <p className="drawer-hint">{t("gm.grants.hint")}</p>
      <label className="actions-row" title={t("gm.grants.per.hint")}><span>{t("gm.grants.per")}</span>
        <input className="session-input-text" value={draft.per} placeholder={t("gm.grants.per.example")} onChange={e => set({ ...draft, per: e.target.value })} />
      </label>
      {steps.map((s, i) => (
        <details key={i} className="grants-step">
          <summary>{t("gm.grants.level", { n: s.level || 1 })}{s.first ? ` · ${t(`gm.grants.${s.first}`)}` : ""}{s.lines.length ? `: ${[...new Set(s.lines.map(l => (l.is === "pick" && l.name) || t(`gm.grants.is.${l.is}`)))].join(", ")}` : ""}</summary>
          <div className="actions-row">
            <input type="number" min={1} max={100} className="session-input-text actions-num" aria-label={t("gm.grants.from")} title={t("gm.grants.from")} placeholder="1" value={s.level} onChange={e => putStep(i, { level: e.target.value })} />
            <select className="select-dropdown" aria-label={t("gm.grants.when")} title={t("gm.grants.when")} value={s.first} onChange={e => putStep(i, { first: e.target.value as DraftStep["first"] })}>
              <option value="">{t("gm.grants.always")}</option>
              <option value="first">{t("gm.grants.first")}</option>
              <option value="later">{t("gm.grants.later")}</option>
            </select>
            <Remove onClick={() => set({ ...draft, steps: without(steps, i) })} />
          </div>
          {s.lines.map((l, j) => <Line key={j} line={l} library={library} set={p => putStep(i, { lines: at(s.lines, j, p) })} remove={() => putStep(i, { lines: without(s.lines, j) })} />)}
          <select className="select-dropdown" aria-label={t("gm.grants.add")} value="" onChange={e => { if (e.target.value) putStep(i, { lines: [...s.lines, newLine(e.target.value as LineIs)] }); }}>
            <option value="">+ {t("gm.grants.add")}</option>
            {LINES.map(x => <option key={x} value={x}>{t(`gm.grants.is.${x}`)}</option>)}
          </select>
        </details>
      ))}
      <button type="button" className="grey-button btn-compact" onClick={() => set({ ...draft, steps: [...steps, { level: steps.at(-1)?.level ?? "", first: "", lines: [] }] })}>+ {t("gm.grants.step")}</button>
    </details>
  );
}

const NAMED: LineIs[] = ["entries", "set", "add", "pick"], SHORT: LineIs[] = ["set", "add"];
function Line({ line: l, library, set, remove }: { line: DraftLine; library: readonly LibraryAction[]; set: (p: Partial<DraftLine>) => void; remove: () => void }) {
  const p = l.pick ?? newPick(), put = (x: Partial<DraftPick>) => set({ pick: { ...p, ...x } });
  const names = l.is === "entries" || (l.is === "pick" && p.does === "entry") ? l.text.split("\n").map(x => x.trim()).filter(Boolean) : [];
  const missing = names.filter(n => !libraryNamed(library, n)), hint = t(`gm.grants.text.${l.is === "pick" ? p.does : l.is}`);
  const field = (key: "sort" | "to" | "where", className = "session-input-text") => <input className={className} value={p[key]} aria-label={t(`gm.grants.${key}`)} title={t(`gm.grants.${key}.hint`)} placeholder={t(`gm.grants.${key}`)} onChange={e => put({ [key]: e.target.value })} />;
  return (
    <div className="grants-line">
      <div className="actions-row">
        <span className="actions-label">{t(`gm.grants.is.${l.is}`)}</span>
        {NAMED.includes(l.is) && <input className="session-input-text" value={l.name} aria-label={t(`gm.grants.name.${l.is}`)} placeholder={t(`gm.grants.name.${l.is}`)} onChange={e => set({ name: e.target.value })} />}
        {SHORT.includes(l.is) && <input className="session-input-text" value={l.text} aria-label={hint} placeholder={hint} onChange={e => set({ text: e.target.value })} />}
        <Remove onClick={remove} />
      </div>
      {l.is === "pick" && (
        <div className="actions-row">
          <input type="number" min={1} max={20} className="session-input-text actions-num" aria-label={t("gm.grants.n")} title={t("gm.grants.n")} value={p.n} onChange={e => put({ n: e.target.value })} />
          <select className="select-dropdown" aria-label={t("gm.grants.does")} value={p.does} onChange={e => put({ does: e.target.value as DraftPick["does"] })}>
            {PICKS.map(x => <option key={x} value={x}>{t(`gm.grants.does.${x}`)}</option>)}
          </select>
          {p.does === "entry" && <SortInput library={library} value={p.sort} onChange={sort => put({ sort })} />}
          {p.does !== "number" && field("to")}
          {p.does === "number" && <label className="gp-check"><input type="checkbox" checked={p.repeat} onChange={e => put({ repeat: e.target.checked })} /> {t("gm.grants.repeat")}</label>}
          <label className="gp-check" title={t("gm.grants.shared.hint")}><input type="checkbox" checked={p.shared} onChange={e => put({ shared: e.target.checked })} /> {t("gm.grants.shared")}</label>
        </div>
      )}
      {l.is === "pick" && p.does === "entry" && <textarea className="session-input-text" rows={Math.max(1, p.where.split("\n").length)} value={p.where} aria-label={t("gm.grants.where")} title={t("gm.grants.where.hint")} placeholder={t("gm.grants.where")} onChange={e => put({ where: e.target.value })} />}
      {!SHORT.includes(l.is) && <textarea className="session-input-text" rows={Math.min(8, Math.max(2, l.text.split("\n").length))} value={l.text} aria-label={hint} placeholder={hint} onChange={e => set({ text: e.target.value })} />}
      {missing.length > 0 && <p className="drawer-hint">{t("gm.grants.missing", { names: missing.join(", ") })}</p>}
    </div>
  );
}

const list = (v: string) => v.split(",").map(x => x.trim()).filter(Boolean);
/** What a new character starts with. A part is kept once it has somewhere to go and something (or dice) to give. */
function KitFields({ kit, put }: { kit: KitPart[]; put: (kit: KitPart[]) => void }) {
  const [draft, setDraft] = useState<KitPart | null>(null), all = draft ? [...kit, draft] : kit;
  const set = (i: number, p: Partial<KitPart>) => {
    const next = { ...all[i]!, ...p }, whole = !!next.title && !!next.to && !!(next.roll || next.from?.length);
    if (i < kit.length) put(at(kit, i, p)); else if (whole) { setDraft(null); put([...kit, next]); } else setDraft(next);
  };
  const row = (i: number, key: "title" | "to" | "from" | "roll" | "when" | "unless") => {
    const v = all[i]![key], many = key === "from" || key === "when" || key === "unless", name = t(`gm.creation.kit.${key}`);
    return <label key={key} className="actions-row" title={t(`gm.creation.kit.${key}.hint`)}><span>{name}</span>
      <SavedInput className="session-input-text" value={Array.isArray(v) ? v.join(", ") : v ?? ""} onSave={x => set(i, { [key]: many ? list(x) : x.trim() })} /></label>;
  };
  return (
    <details><summary>{t("gm.creation.kit")}{kit.length ? ` (${kit.length})` : ""}</summary>
      {all.map((p, i) => (
        <div key={i} className="actions-kind">
          {row(i, "title")}{row(i, "to")}{!p.roll && row(i, "from")}{!p.from?.length && row(i, "roll")}{row(i, "when")}{row(i, "unless")}
          <div className="actions-row">
            {!p.roll && <label className="gp-check"><input type="checkbox" checked={!!p.all} onChange={e => set(i, { all: e.target.checked || undefined })} /> {t("gm.creation.kit.all")}</label>}
            <Remove onClick={() => (i < kit.length ? put(without(kit, i)) : setDraft(null))} />
          </div>
        </div>
      ))}
      {!draft && kit.length < 20 && <button type="button" className="grey-button btn-compact" onClick={() => setDraft({ title: "", to: "" })}>+ {t("gm.creation.kit.add")}</button>}
    </details>
  );
}
/** System -> Creating a character: the guide's steps, in order. */
export function CreationSection() {
  const { system, setSystem } = useSystem(), a = system.actions;
  return (
    <Section id="system-creation" title={t("gm.creation")}>
      <div className="system-form actions-rules">
        <p className="drawer-hint">{t("gm.creation.hint")}</p>
        <StepsEditor steps={a.creation ?? NO_STEPS} library={a.library} keep={creation => setSystem(cleanSystem({ ...system, actions: cleanActionRules({ ...a, creation }) }))} />
      </div>
    </Section>
  );
}

const NO_STEPS: CreationStep[] = [];
/** The steps of creating a character, a system's or a sheet's own (the sheet workshop). `keep` cleans them. */
export function StepsEditor({ steps, library, keep }: { steps: CreationStep[]; library: readonly LibraryAction[]; keep: (steps: CreationStep[]) => void }) {
  const id = useId();
  const put = (i: number, p: Partial<CreationStep>) => keep(at(steps, i, p));
  const field = (i: number, key: "to" | "fill") => (
    <label className="actions-row" title={t(`gm.creation.${key}.hint`)}><span>{t(`gm.creation.${key}`)}</span>
      <SavedInput className="session-input-text" value={(steps[i]![key] ?? []).join(", ")} onSave={v => put(i, { [key]: list(v) })} />
    </label>
  );
  return (<>
    <datalist id={id}>{sortsOf(library).map(s => <option key={s} value={s} />)}</datalist>
    {steps.map((s, i) => (
      <div key={i} className="actions-kind creation-step">
        <div className="actions-row">
          <span className="action-step-n">{i + 1}.</span>
          <SavedInput className="session-input-text" aria-label={t("gm.actions.name")} value={s.title} onSave={v => v.trim() && put(i, { title: v.trim() })} />
          <button type="button" className="grey-button btn-compact" aria-label={t("gm.actions.up")} disabled={!i} onClick={() => { const all = [...steps]; [all[i - 1], all[i]] = [all[i]!, all[i - 1]!]; keep(all); }}>↑</button>
          <Remove onClick={() => keep(without(steps, i))} />
        </div>
        <label className="actions-row" title={t("gm.creation.sort.hint")}><span>{t("gm.creation.sort")}</span>
          <SavedInput className="session-input-text" list={id} value={s.sort ?? ""} onSave={v => put(i, { sort: v.trim() })} />
        </label>
        {field(i, "to")}
        {field(i, "fill")}
        {!!s.fill?.length && <div className="actions-row" title={t("gm.creation.count.hint")}><span>{t("gm.creation.count")}</span>
          <SavedInput className="session-input-text" placeholder={t("gm.creation.count.box")} aria-label={t("gm.creation.count.box")} value={s.count?.box ?? ""} onSave={v => put(i, { count: { ...s.count, box: v.trim() } })} />
          {s.count && <SavedInput className="session-input-text" placeholder={t("gm.creation.count.extra")} aria-label={t("gm.creation.count.extra")} value={s.count.extra ?? ""} onSave={v => put(i, { count: { box: s.count!.box, extra: v.trim() } })} />}
        </div>}
        <KitFields kit={s.kit ?? []} put={kit => put(i, { kit })} />
        <label className="actions-row"><span>{t("gm.creation.text")}</span>
          <SavedInput className="session-input-text" value={s.text ?? ""} onSave={v => put(i, { text: v.trim() })} />
        </label>
      </div>
    ))}
    {steps.length < 20 && <button type="button" className="grey-button btn-compact" onClick={() => keep([...steps, { title: t("gm.creation.new", { n: steps.length + 1 }), text: t("gm.creation.newText") }])}>+ {t("gm.creation.step")}</button>}
  </>);
}
