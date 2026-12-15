// ActionsSection.tsx — System -> Actions: what actions (spells, powers, skills' uses) are in this game (the system file's
// `actions`: how they're used, ranges, kinds with their fields, cost by circle, limit and DC), and a builder that makes one
// action (header, steps), shows it as rule text and copies it as a sheet entry. On the table's System tab and in the workshop.
import { useEffect, useState } from "react";
import { ACTION_FIELDS, cleanActionRules, cleanSystem, type ActionField, type ActionKind, type ActionRange, type ActionRules } from "@criticaltable/shared";
import { RESIST_OUTCOMES, STEP_KINDS, actionCost, entryOfAction, type Action, type ActionStep } from "../../../shared/sheet/action";
import { SavedInput } from "../../../ui/SavedField";
import { toast } from "../../../shared/notice";
import { Section } from "../drawer/Section";
import { useSystem } from "./systemSource";
import { t } from "../../../i18n/i18n";

type Resist = NonNullable<Action["resist"]>;
const list = (v: string) => v.split(",").map(x => x.trim()).filter(Boolean);

export function ActionsSection() {
  const { system, setSystem } = useSystem();
  const a = system.actions;
  const set = (patch: Partial<ActionRules>) => setSystem(cleanSystem({ ...system, actions: cleanActionRules({ ...a, ...patch }) }));
  return (<>
    <Section id="system-actions" title={t("gm.actions")}>
      <div className="system-form actions-rules">
        <p className="drawer-hint">{t("gm.actions.hint")}</p>
        <label>{t("gm.actions.activations")}
          <SavedInput className="session-input-text" value={a.activations.join(", ")} placeholder="Padrão, Movimento, Reação"
                      onSave={v => set({ activations: list(v) })} />
        </label>
        <Ranges ranges={a.ranges} set={ranges => set({ ranges })} />
        <Kinds kinds={a.kinds} set={kinds => set({ kinds })} />
      </div>
    </Section>
    <ActionBuilder rules={a} saves={system.targets.saveFrom} unit={system.measures.unit} />
  </>);
}

function Ranges({ ranges, set }: { ranges: ActionRange[]; set: (r: ActionRange[]) => void }) {
  const put = (i: number, r: Partial<ActionRange>) => set(ranges.map((x, j) => (j === i ? { ...x, ...r } : x)));
  return (
    <fieldset className="actions-list">
      <legend>{t("gm.actions.ranges")}</legend>
      {ranges.map((r, i) => (
        <div key={i} className="actions-row">
          <SavedInput className="session-input-text" aria-label={t("gm.actions.name")} value={r.name} onSave={v => put(i, { name: v })} />
          <SavedInput className="session-input-text actions-num" type="number" min={0} step="any" aria-label={t("gm.actions.distance")} title={t("gm.actions.distance")}
                      value={r.distance === undefined ? "" : String(r.distance)} onSave={v => put(i, { distance: v === "" ? undefined : Number(v) })} />
          <button type="button" className="grey-button btn-compact" aria-label={t("common.remove")} onClick={() => set(ranges.filter((_, j) => j !== i))}>×</button>
        </div>
      ))}
      <button type="button" className="grey-button btn-compact" onClick={() => set([...ranges, { name: newName(t("gm.actions.range"), ranges) }])}>+ {t("gm.actions.range")}</button>
    </fieldset>
  );
}

const newName = (base: string, had: { name: string }[]) => {
  let n = had.length + 1;
  while (had.some(x => x.name.toLowerCase() === `${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
};

function Kinds({ kinds, set }: { kinds: ActionKind[]; set: (k: ActionKind[]) => void }) {
  const { resources } = useSystem();
  const put = (i: number, k: Partial<ActionKind>) => set(kinds.map((x, j) => (j === i ? { ...x, ...k } : x)));
  return (
    <fieldset className="actions-list">
      <legend>{t("gm.actions.kinds")}</legend>
      {kinds.map((k, i) => {
        const fields = k.fields ?? [...ACTION_FIELDS];
        const flip = (f: ActionField) => put(i, { fields: fields.includes(f) ? fields.filter(x => x !== f) : ACTION_FIELDS.filter(x => x === f || fields.includes(x)) });
        return (
          <div key={i} className="actions-kind">
            <div className="actions-row">
              <SavedInput className="session-input-text" aria-label={t("gm.actions.name")} value={k.name} onSave={v => put(i, { name: v })} />
              <button type="button" className="grey-button btn-compact" aria-label={t("common.remove")} onClick={() => set(kinds.filter((_, j) => j !== i))}>×</button>
            </div>
            <div className="actions-fields">
              {ACTION_FIELDS.map(f => (
                <label key={f} className="gp-check"><input type="checkbox" checked={fields.includes(f)} onChange={() => flip(f)} /> {t(`gm.actions.field.${f}`)}</label>
              ))}
            </div>
            <label className="system-row">{t("gm.actions.resource")}
              <select className="select-dropdown" value={k.resource ?? ""} onChange={e => put(i, { resource: e.target.value || undefined })}>
                <option value="">—</option>
                {!!k.resource && !resources.some(r => r.name === k.resource) && <option value={k.resource}>{k.resource}</option>}
                {resources.map(r => <option key={r.id} value={r.name}>{r.name}</option>)}
              </select>
            </label>
            <label title={t("gm.actions.costByCircle.hint")}>{t("gm.actions.costByCircle")}
              <SavedInput className="session-input-text" value={(k.costByCircle ?? []).join(", ")} placeholder="1, 3, 6, 10, 15"
                          onSave={v => put(i, { costByCircle: list(v).map(Number) })} />
            </label>
            <label title={t("gm.actions.limit.hint")}>{t("gm.actions.limit")}
              <SavedInput className="session-input-text" value={k.limit ?? ""} placeholder="%Nível" onSave={v => put(i, { limit: v || undefined })} />
            </label>
            <label>{t("gm.actions.dc")}
              <SavedInput className="session-input-text" value={k.dc ?? ""} placeholder="10+floor(%Nível/2)+%Sabedoria" onSave={v => put(i, { dc: v || undefined })} />
            </label>
          </div>
        );
      })}
      <button type="button" className="grey-button btn-compact" onClick={() => set([...kinds, { name: newName(t("gm.actions.kind"), kinds) }])}>+ {t("gm.actions.kind")}</button>
    </fieldset>
  );
}

/** The action being built, kept in this browser. */
type Built = { label: string; text: string; action: Action };
const BUILT = "ct-action-builder";
const emptyBuilt = (): Built => ({ label: "", text: "", action: { steps: [{ do: "atk" }] } });
function keptBuilt(): Built {
  try { const b = JSON.parse(localStorage.getItem(BUILT) ?? "") as Built; if (b?.action?.steps) return b; } catch { /* a new one */ }
  return emptyBuilt();
}

function ActionBuilder({ rules, saves, unit }: { rules: ActionRules; saves: string[]; unit: string }) {
  const [b, setB] = useState<Built>(keptBuilt);
  useEffect(() => { try { localStorage.setItem(BUILT, JSON.stringify(b)); } catch { /* it stays until the page closes */ } }, [b]);
  const a = b.action, kind = rules.kinds.find(k => k.name.toLowerCase() === (a.kind ?? "").toLowerCase());
  const shows = (f: ActionField) => !kind?.fields || kind.fields.includes(f);
  const put = (patch: Partial<Action>) => setB(x => ({ ...x, action: { ...x.action, ...patch } }));
  const putStep = (i: number, s: Partial<ActionStep>) => put({ steps: a.steps.map((x, j) => (j === i ? { ...x, ...s } : x)) });
  const move = (i: number, by: number) => {
    const steps = [...a.steps], j = i + by;
    if (j < 0 || j >= steps.length) return;
    [steps[i], steps[j]] = [steps[j]!, steps[i]!];
    put({ steps });
  };
  const choice = (value: string | undefined, options: string[], onPick: (v: string | undefined) => void, label: string) => (
    options.length ? (
      <select className="select-dropdown" aria-label={label} value={value ?? ""} onChange={e => onPick(e.target.value || undefined)}>
        <option value="">—</option>
        {!!value && !options.includes(value) && <option value={value}>{value}</option>}
        {options.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    ) : <input className="session-input-text" aria-label={label} value={value ?? ""} onChange={e => onPick(e.target.value || undefined)} />
  );
  const copy = async () => {
    const entry = entryOfAction(b.label, a, rules, b.text);
    await navigator.clipboard.writeText(JSON.stringify(entry, null, 2));
    toast(t("gm.actions.copied"), "ok");
  };
  return (
    <Section id="system-action-builder" title={t("gm.actions.builder")}>
      <div className="system-form action-builder">
        <label>{t("gm.actions.name")}
          <input className="session-input-text" value={b.label} maxLength={80} onChange={e => setB(x => ({ ...x, label: e.target.value }))} />
        </label>
        <label className="system-row">{t("gm.actions.kind")}
          {choice(a.kind, rules.kinds.map(k => k.name), v => put({ kind: v }), t("gm.actions.kind"))}
        </label>
        {shows("circle") && (
          <label className="system-row">{t("gm.actions.field.circle")}
            <input className="session-input-text actions-num" type="number" min={0} max={20} value={a.circle ?? ""}
                   onChange={e => put({ circle: e.target.value === "" ? undefined : Number(e.target.value) })} />
          </label>
        )}
        {shows("tags") && (
          <label>{t("gm.actions.field.tags")}
            <input className="session-input-text" value={(a.tags ?? []).join(", ")} placeholder="arcana, evocação"
                   onChange={e => put({ tags: e.target.value ? e.target.value.split(",").map(x => x.trimStart()) : undefined })} />
          </label>
        )}
        {shows("activation") && <label className="system-row">{t("gm.actions.field.activation")}{choice(a.activation, rules.activations, v => put({ activation: v }), t("gm.actions.field.activation"))}</label>}
        {shows("range") && <label className="system-row">{t("gm.actions.field.range")}{choice(a.range, rules.ranges.map(r => r.name), v => put({ range: v }), t("gm.actions.field.range"))}</label>}
        {(["target", "area", "duration"] as const).filter(shows).map(f => (
          <label key={f}>{t(`gm.actions.field.${f}`)}
            <input className="session-input-text" value={a[f] ?? ""} onChange={e => put({ [f]: e.target.value || undefined })} />
          </label>
        ))}
        {shows("resist") && (
          <div className="actions-row">
            <span>{t("gm.actions.field.resist")}</span>
            {choice(a.resist?.save, saves, v => put({ resist: v ? { ...a.resist, save: v } : undefined }), t("gm.actions.field.resist"))}
            {a.resist && (
              <select className="select-dropdown" aria-label={t("gm.actions.onSuccess")} value={a.resist.onSuccess ?? ""}
                      onChange={e => put({ resist: { ...a.resist!, onSuccess: (e.target.value || undefined) as Resist["onSuccess"] } })}>
                <option value="">—</option>
                {RESIST_OUTCOMES.map(o => <option key={o} value={o}>{t(`gm.actions.onSuccess.${o}`)}</option>)}
              </select>
            )}
          </div>
        )}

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
              <button type="button" className="grey-button btn-compact" aria-label={t("gm.actions.up")} disabled={!i} onClick={() => move(i, -1)}>↑</button>
              <button type="button" className="grey-button btn-compact" aria-label={t("common.remove")} onClick={() => put({ steps: a.steps.filter((_, j) => j !== i) })}>×</button>
            </div>
          ))}
          <button type="button" className="grey-button btn-compact" onClick={() => put({ steps: [...a.steps, { do: "atk" }] })}>+ {t("gm.actions.step")}</button>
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

/** The action as a book writes it: name and kind, its facts, cost, resistance, then each step. */
export function actionLines(label: string, a: Action, rules: ActionRules, unit: string): string[] {
  const head = [a.kind, a.circle ? t("gm.actions.circleN", { n: a.circle }) : "", (a.tags ?? []).map(x => x.trim()).filter(Boolean).join(", ")].filter(Boolean).join(" · ");
  const range = a.range ? rules.ranges.find(r => r.name === a.range) : undefined;
  const facts = ([
    ["activation", a.activation], ["range", a.range && (range?.distance ? `${a.range} (${range.distance} ${unit})` : a.range)],
    ["target", a.target], ["area", a.area], ["duration", a.duration],
  ] as const).filter(([, v]) => v).map(([f, v]) => `${t(`gm.actions.field.${f}`)}: ${v}`);
  const cost = actionCost(a, rules).map(c => `${c.value} ${c.resource}`).join(", ");
  const dc = a.resist?.dc ?? rules.kinds.find(k => k.name === a.kind)?.dc;
  const resist = a.resist ? `${t("gm.actions.field.resist")}: ${a.resist.save}${dc ? ` (${t("gm.actions.dc")} ${dc})` : ""}${a.resist.onSuccess ? `, ${t(`gm.actions.onSuccess.${a.resist.onSuccess}`)}` : ""}` : "";
  const steps = a.steps.map((s, i) => `${i + 1}. ${t(`gm.actions.do.${s.do}`)}${s.hit ? ` ${s.hit} →` : ""}${s.formula ?? s.dice ? ` ${s.formula ?? s.dice}` : ""}${s.label ? ` ${s.label}` : ""}`);
  return [label.trim() || t("gm.actions.noName"), head, facts.join(" · "), cost && `${t("gm.actions.cost")}: ${cost}`, resist, ...steps].filter(Boolean);
}
