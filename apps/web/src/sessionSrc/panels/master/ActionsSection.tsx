// ActionsSection.tsx — System -> Actions: what actions (spells, powers, skills' uses) are in this game (the system file's
// `actions`): lists of words (activations, ranges…), and kinds, each with the fields its actions fill in and what using one
// costs, all written by the maker. Then a builder that makes one action of a kind, shows it as rule text and copies it as a
// sheet entry. On the table's System tab and in the workshop.
import { useEffect, useState } from "react";
import {
  FIELD_ROLES, FIELD_TYPES, actionKind, actionList, cleanActionRules, cleanSystem, type ActionCostRule, type ActionFieldDef, type ActionKind,
  type ActionList, type ActionRules,
} from "@criticaltable/shared";
import { RESIST_OUTCOMES, STEP_KINDS, actionLookup, cleanAction, entryOfAction, filledAction, optionNumber, workCosts, type Action, type ActionStep } from "../../../shared/sheet/action";
import { FormulaError, calc, sumHasDice } from "../../../shared/sheet/formula";
import { SavedInput } from "../../../ui/SavedField";
import { toast } from "../../../shared/notice";
import { Section } from "../drawer/Section";
import { useSystem } from "./systemSource";
import { t } from "../../../i18n/i18n";

type Resist = NonNullable<Action["resist"]>;
const at = <T,>(all: T[], i: number, patch: Partial<T>) => all.map((x, j) => (j === i ? { ...x, ...patch } : x));
const without = <T,>(all: T[], i: number) => all.filter((_, j) => j !== i);
const up = <T,>(all: T[], i: number) => { if (!i) return all; const out = [...all]; [out[i - 1], out[i]] = [out[i]!, out[i - 1]!]; return out; };
const newName = (base: string, had: { name: string }[]) => {
  let n = had.length + 1;
  while (had.some(x => x.name.toLowerCase() === `${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
};
const Remove = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="grey-button btn-compact" aria-label={t("common.remove")} onClick={onClick}>×</button>
);
const Add = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" className="grey-button btn-compact" onClick={onClick}>+ {label}</button>
);

export function ActionsSection() {
  const { system, setSystem } = useSystem();
  const a = system.actions;
  const set = (patch: Partial<ActionRules>) => setSystem(cleanSystem({ ...system, actions: cleanActionRules({ ...a, ...patch }) }));
  return (<>
    <Section id="system-actions" title={t("gm.actions")}>
      <div className="system-form actions-rules">
        <p className="drawer-hint">{t("gm.actions.hint")}</p>
        <Lists lists={a.lists} set={lists => set({ lists })} />
        <Kinds kinds={a.kinds} lists={a.lists} set={kinds => set({ kinds })} />
      </div>
    </Section>
    <ActionBuilder rules={a} saves={system.targets.saveFrom} unit={system.measures.unit} />
  </>);
}

function Lists({ lists, set }: { lists: ActionList[]; set: (l: ActionList[]) => void }) {
  return (
    <fieldset className="actions-list">
      <legend title={t("gm.actions.lists.hint")}>{t("gm.actions.lists")}</legend>
      {lists.map((l, i) => (
        <div key={i} className="actions-kind">
          <div className="actions-row">
            <SavedInput className="session-input-text" aria-label={t("gm.actions.name")} value={l.name} onSave={v => set(at(lists, i, { name: v }))} />
            <Remove onClick={() => set(without(lists, i))} />
          </div>
          {l.options.map((o, j) => (
            <div key={j} className="actions-row actions-sub">
              <SavedInput className="session-input-text" aria-label={t("gm.actions.option")} value={o.name}
                          onSave={v => set(at(lists, i, { options: at(l.options, j, { name: v }) }))} />
              <SavedInput className="session-input-text actions-num" type="number" step="any" aria-label={t("gm.actions.number")} title={t("gm.actions.number.hint")}
                          value={o.value === undefined ? "" : String(o.value)}
                          onSave={v => set(at(lists, i, { options: at(l.options, j, { value: v === "" ? undefined : Number(v) }) }))} />
              <Remove onClick={() => set(at(lists, i, { options: without(l.options, j) }))} />
            </div>
          ))}
          <div className="actions-sub"><Add label={t("gm.actions.option")} onClick={() => set(at(lists, i, { options: [...l.options, { name: newName(t("gm.actions.option"), l.options) }] }))} /></div>
        </div>
      ))}
      <Add label={t("gm.actions.list")} onClick={() => set([...lists, { name: newName(t("gm.actions.list"), lists), options: [] }])} />
    </fieldset>
  );
}

function Kinds({ kinds, lists, set }: { kinds: ActionKind[]; lists: ActionList[]; set: (k: ActionKind[]) => void }) {
  const { resources } = useSystem();
  return (
    <fieldset className="actions-list">
      <legend>{t("gm.actions.kinds")}</legend>
      {kinds.map((k, i) => {
        const putField = (j: number, f: Partial<ActionFieldDef>) => set(at(kinds, i, { fields: at(k.fields, j, f) }));
        const putCost = (j: number, c: Partial<ActionCostRule>) => set(at(kinds, i, { costs: at(k.costs, j, c) }));
        return (
          <div key={i} className="actions-kind">
            <div className="actions-row">
              <SavedInput className="session-input-text actions-kind-name" aria-label={t("gm.actions.name")} value={k.name} onSave={v => set(at(kinds, i, { name: v }))} />
              <Remove onClick={() => set(without(kinds, i))} />
            </div>
            <span className="actions-label">{t("gm.actions.fields")}</span>
            {k.fields.map((f, j) => (
              <div key={j} className="actions-row actions-sub">
                <SavedInput className="session-input-text" aria-label={t("gm.actions.name")} value={f.name} onSave={v => putField(j, { name: v })} />
                <select className="select-dropdown" aria-label={t("gm.actions.type")} value={f.type}
                        onChange={e => { const type = e.target.value as ActionFieldDef["type"]; putField(j, { type, list: type === "choice" ? f.list ?? lists[0]?.name : undefined }); }}>
                  {FIELD_TYPES.map(x => <option key={x} value={x} disabled={x === "choice" && !lists.length}>{t(`gm.actions.type.${x}`)}</option>)}
                </select>
                {f.type === "choice" && (
                  <select className="select-dropdown" aria-label={t("gm.actions.list")} value={f.list} onChange={e => putField(j, { list: e.target.value })}>
                    {lists.map(l => <option key={l.name} value={l.name}>{l.name}</option>)}
                  </select>
                )}
                <SavedInput className="session-input-text" aria-label={t("gm.actions.default")} placeholder={t(f.type === "formula" ? "gm.actions.formula" : "gm.actions.default")}
                            value={f.default ?? ""} onSave={v => putField(j, { default: v || undefined })} />
                <select className="select-dropdown" aria-label={t("gm.actions.role")} title={t("gm.actions.role.hint")} value={f.role ?? ""}
                        onChange={e => putField(j, { role: (e.target.value || undefined) as ActionFieldDef["role"] })}>
                  <option value="">{t("gm.actions.role.none")}</option>
                  {FIELD_ROLES.map(r => <option key={r} value={r}>{t(`gm.actions.role.${r}`)}</option>)}
                </select>
                <button type="button" className="grey-button btn-compact" aria-label={t("gm.actions.up")} disabled={!j} onClick={() => set(at(kinds, i, { fields: up(k.fields, j) }))}>↑</button>
                <Remove onClick={() => set(at(kinds, i, { fields: without(k.fields, j) }))} />
              </div>
            ))}
            <div className="actions-sub">
              <Add label={t("gm.actions.field")} onClick={() => set(at(kinds, i, { fields: [...k.fields, { name: newName(t("gm.actions.field"), k.fields), type: "text" }] }))} />
            </div>
            <span className="actions-label" title={t("gm.actions.costs.hint")}>{t("gm.actions.costs")}</span>
            {k.costs.map((c, j) => (
              <div key={j} className="actions-row actions-sub">
                <select className="select-dropdown" aria-label={t("gm.actions.resource")} value={c.resource} onChange={e => putCost(j, { resource: e.target.value })}>
                  {!resources.some(r => r.name === c.resource) && <option value={c.resource}>{c.resource}</option>}
                  {resources.map(r => <option key={r.id} value={r.name}>{r.name}</option>)}
                </select>
                <SavedInput className="session-input-text" aria-label={t("gm.actions.formula")} placeholder="pick(%Círculo, 1, 3, 6, 10, 15)" value={c.formula}
                            onSave={v => putCost(j, { formula: v })} />
                <SavedInput className="session-input-text" aria-label={t("gm.actions.most")} title={t("gm.actions.most")} placeholder={t("gm.actions.most")}
                            value={c.most ?? ""} onSave={v => putCost(j, { most: v || undefined })} />
                <Remove onClick={() => set(at(kinds, i, { costs: without(k.costs, j) }))} />
              </div>
            ))}
            <div className="actions-sub">
              <Add label={t("gm.actions.cost")} onClick={() => set(at(kinds, i, { costs: [...k.costs, { resource: resources[0]?.name ?? "PM", formula: "1" }] }))} />
            </div>
          </div>
        );
      })}
      <Add label={t("gm.actions.kind")} onClick={() => set([...kinds, { name: newName(t("gm.actions.kind"), kinds), fields: [], costs: [] }])} />
    </fieldset>
  );
}

/** The action being built, kept in this browser. */
type Built = { label: string; text: string; action: Action };
const BUILT = "ct-action-builder";
const emptyBuilt = (): Built => ({ label: "", text: "", action: { steps: [{ do: "atk" }] } });
function keptBuilt(): Built {
  try {
    const b = JSON.parse(localStorage.getItem(BUILT) ?? "") as Built, action = cleanAction(b?.action);
    if (action) return { label: String(b.label ?? ""), text: String(b.text ?? ""), action };
  } catch { /* a new one */ }
  return emptyBuilt();
}

function ActionBuilder({ rules, saves, unit }: { rules: ActionRules; saves: string[]; unit: string }) {
  const [b, setB] = useState<Built>(keptBuilt);
  useEffect(() => { try { localStorage.setItem(BUILT, JSON.stringify(b)); } catch { /* it stays until the page closes */ } }, [b]);
  const a = b.action, kind = actionKind(rules, a.kind);
  const put = (patch: Partial<Action>) => setB(x => ({ ...x, action: { ...x.action, ...patch } }));
  const putField = (name: string, v: string) => {
    const fields = { ...a.fields };
    if (v === "") delete fields[name]; else fields[name] = v;
    put({ fields });
  };
  const putStep = (i: number, s: Partial<ActionStep>) => put({ steps: at(a.steps, i, s) });
  const pick = (value: string | undefined, options: string[], onPick: (v: string | undefined) => void, label: string) => (
    <select className="select-dropdown" aria-label={label} value={value ?? ""} onChange={e => onPick(e.target.value || undefined)}>
      <option value="">—</option>
      {!!value && !options.includes(value) && <option value={value}>{value}</option>}
      {options.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  );
  const copy = async () => {
    await navigator.clipboard.writeText(JSON.stringify(entryOfAction(b.label, a, rules, b.text), null, 2));
    toast(t("gm.actions.copied"), "ok");
  };
  return (
    <Section id="system-action-builder" title={t("gm.actions.builder")}>
      <div className="system-form action-builder">
        <label>{t("gm.actions.name")}
          <input className="session-input-text" value={b.label} maxLength={80} onChange={e => setB(x => ({ ...x, label: e.target.value }))} />
        </label>
        <label className="system-row">{t("gm.actions.kind")}
          {pick(a.kind, rules.kinds.map(k => k.name), v => put({ kind: v }), t("gm.actions.kind"))}
        </label>
        {!rules.kinds.length && <p className="drawer-hint">{t("gm.actions.noKinds")}</p>}
        {kind?.fields.map(f => {
          const v = a.fields?.[f.name];
          const value = v === undefined ? "" : String(v);
          if (f.type === "choice") return (
            <label key={f.name} className="system-row">{f.name}
              {pick(value || f.default, actionList(rules, f.list)?.options.map(o => o.name) ?? [], x => putField(f.name, x ?? ""), f.name)}
            </label>
          );
          return (
            <label key={f.name} className={f.type === "number" ? "system-row" : undefined}>{f.name}
              <input className={f.type === "number" ? "session-input-text actions-num" : "session-input-text"} type={f.type === "number" ? "number" : "text"}
                     value={value} placeholder={f.default ?? ""} aria-label={f.name} onChange={e => putField(f.name, e.target.value)} />
            </label>
          );
        })}
        <div className="actions-row">
          <span>{t("gm.actions.resist")}</span>
          {pick(a.resist?.save, saves, v => put({ resist: v ? { ...a.resist, save: v } : undefined }), t("gm.actions.resist"))}
          {a.resist && (
            <select className="select-dropdown" aria-label={t("gm.actions.onSuccess")} value={a.resist.onSuccess ?? ""}
                    onChange={e => put({ resist: { ...a.resist!, onSuccess: (e.target.value || undefined) as Resist["onSuccess"] } })}>
              <option value="">—</option>
              {RESIST_OUTCOMES.map(o => <option key={o} value={o}>{t(`gm.actions.onSuccess.${o}`)}</option>)}
            </select>
          )}
        </div>

        <fieldset className="actions-list">
          <legend>{t("gm.actions.steps")}</legend>
          {a.steps.map((s, i) => (
            <div key={i} className="actions-row action-step">
              <span className="action-step-n">{i + 1}.</span>
              <select className="select-dropdown" aria-label={t("gm.actions.steps")} value={s.do} onChange={e => putStep(i, { do: e.target.value as ActionStep["do"] })}>
                {STEP_KINDS.map(k => <option key={k} value={k}>{t(`gm.actions.do.${k}`)}</option>)}
              </select>
              {s.do === "atk" && <input className="session-input-text actions-dice" placeholder={t("gm.actions.hit")} title={t("gm.actions.hit")} value={s.hit ?? ""} onChange={e => putStep(i, { hit: e.target.value || undefined })} />}
              {(s.do === "atk" || s.do === "heal") && <input className="session-input-text actions-dice" placeholder="2d8+%Sabedoria" title={t("gm.actions.dice")} value={s.formula ?? s.dice ?? ""} onChange={e => putStep(i, { dice: e.target.value || undefined, formula: undefined })} />}
              <input className="session-input-text" placeholder={t(s.do === "say" ? "gm.actions.words" : "gm.actions.label")} value={s.label ?? ""} onChange={e => putStep(i, { label: e.target.value || undefined })} />
              <button type="button" className="grey-button btn-compact" aria-label={t("gm.actions.up")} disabled={!i} onClick={() => put({ steps: up(a.steps, i) })}>↑</button>
              <Remove onClick={() => put({ steps: without(a.steps, i) })} />
            </div>
          ))}
          <Add label={t("gm.actions.step")} onClick={() => put({ steps: [...a.steps, { do: "atk" }] })} />
        </fieldset>
        <label>{t("gm.actions.text")}
          <textarea className="session-input-text" rows={3} value={b.text} maxLength={2000} onChange={e => setB(x => ({ ...x, text: e.target.value }))} />
        </label>

        <div className="action-preview" aria-label={t("gm.actions.preview")}>
          {actionLines(b.label, a, rules, unit).map((l, i) => <p key={i}>{l}</p>)}
        </div>
        <div className="actions-row">
          <button type="button" className="gold-button" onClick={() => void copy().catch(e => toast((e as Error).message, "err"))}>{t("gm.actions.copy")}</button>
          <button type="button" className="grey-button" onClick={() => setB(emptyBuilt())}>{t("gm.actions.clear")}</button>
        </div>
        <p className="drawer-hint">{t("gm.actions.copyHint")}</p>
      </div>
    </Section>
  );
}

const noSheet = (ref: string): number => { throw new FormulaError("name", ref); };

/** The action as a book writes it: name and kind, each field, cost, resistance, then each step. A formula that needs the
 *  sheet stays as written; one of the action's own fields alone is worked out ("pick(%Círculo, 1, 3, 6)" → 3). */
export function actionLines(label: string, raw: Action, rules: ActionRules, unit: string): string[] {
  const a = filledAction(raw, rules), kind = actionKind(rules, a.kind);
  const look = actionLookup(a, noSheet, optionNumber(rules, a));
  const worked = (text: string) => {
    try { const s = calc(text, look); return sumHasDice(s) ? text : String(Math.round(s.k * 100) / 100); } catch { return text; }
  };
  const facts = (kind?.fields ?? []).filter(f => a.fields?.[f.name] !== undefined).map(f => {
    const v = String(a.fields![f.name]);
    const n = f.role === "range" ? optionNumber(rules, a)(f.name, v) : undefined;
    return `${f.name}: ${f.type === "formula" ? worked(v) : v}${n ? ` (${n} ${unit})` : ""}`;
  });
  workCosts(a, look);
  const cost = (a.cost ?? []).map(c => `${c.value ?? c.formula} ${c.resource}${c.most ? ` (${t("gm.actions.most")}: ${c.max ?? c.most})` : ""}`).join(", ");
  const dcField = kind?.fields.find(f => f.role === "dc" && a.resist?.dc === `%{${f.name}}`);
  const dc = a.resist?.dc && worked(dcField ? String(a.fields?.[dcField.name] ?? a.resist.dc) : a.resist.dc);
  const resist = a.resist ? `${t("gm.actions.resist")}: ${a.resist.save}${dc ? ` (${t("gm.actions.dc")} ${dc})` : ""}${a.resist.onSuccess ? `, ${t(`gm.actions.onSuccess.${a.resist.onSuccess}`)}` : ""}` : "";
  const steps = a.steps.map((s, i) => `${i + 1}. ${t(`gm.actions.do.${s.do}`)}${s.hit ? ` ${s.hit} →` : ""}${s.formula ?? s.dice ? ` ${s.formula ?? s.dice}` : ""}${s.label ? ` ${s.label}` : ""}`);
  return [label.trim() || t("gm.actions.noName"), a.kind ?? "", facts.join(" · "), cost && `${t("gm.actions.cost")}: ${cost}`, resist, ...steps].filter(Boolean);
}
