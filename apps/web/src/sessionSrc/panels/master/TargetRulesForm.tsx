// TargetRulesForm.tsx — System → Damage: the damage types, elements and attack tags the master names (DamageForm), the rules every
// token follows (TokenRulesForm: resistance, vulnerability, immunity, flat reduction, less healing, max roll; an effect's own are in its
// card, with the same RuleCard), each about some types, elements and tags, or all damage, but those it lets past; its amount a number or
// the token's resources ("DR + 2"); and what armor does (ArmorForm). What damage goes through and what happens to a token after is in HealthForm.tsx.
import { ARMOR_DOES, DAMAGE_STACKING, ARMOR_WAYS, type ArmorDoes, type ArmorWay, RULE_KINDS, RULE_LIMITS, cleanSystem, type DamageStacking, type RuleKind, type RuleOrder, type TargetRule, type TargetRules } from "@criticaltable/shared";
import { useId, type ReactNode } from "react";
import { SavedInput } from "../../../ui/SavedField";
import { SheetNames } from "./SheetNames";
import { useSystem } from "./systemSource";
import { t } from "../../../i18n/i18n";

const valued = (k: RuleKind) => k !== "immune" && k !== "max";
const list = (v: string) => v.split(",").map(x => x.trim()).filter(Boolean);

/** The table's rules for targets, and a way to change some of them. */
export function useTargets() {
  const { system, resources, setSystem } = useSystem(), tg = system.targets;
  const set = (patch: Partial<TargetRules>) => setSystem(cleanSystem({ ...system, targets: { ...tg, ...patch } }));
  return { system, tg, set, resources };
}

export function DamageForm() {
  const { tg, set } = useTargets();
  return (
    <div className="system-form">
      <Named label={t("gm.damageTypes")} placeholder="slashing, piercing" names={tg.types} list={tg.typesList} set={(types, typesList) => set({ types, typesList })} />
      <Named label={t("gm.elements")} placeholder="fire, cold" names={tg.elements} list={tg.elementsList} set={(elements, elementsList) => set({ elements, elementsList })} />
      <Named label={t("gm.attackTags")} hint={t("gm.attackTagsHint")} placeholder="melee, ranged, magic" names={tg.tags} list={tg.tagsList} set={(tags, tagsList) => set({ tags, tagsList })} />
      <SheetNames title={t("gm.damageFrom")} value={tg.damageFrom} onChange={damageFrom => set({ damageFrom })} />
      <label>{t("gm.stacking")} <select className="select-dropdown" aria-label={t("gm.stacking")} value={tg.stacking} onChange={e => set({ stacking: e.target.value as DamageStacking })}>
        {DAMAGE_STACKING.map(k => <option key={k} value={k}>{t(`gm.stacking.${k}`)}</option>)}
      </select></label>
      <label>{t("gm.reductionOrder")} <select className="select-dropdown" aria-label={t("gm.reductionOrder")} value={tg.order} onChange={e => set({ order: e.target.value as RuleOrder })}>
        <option value="flat">{t("gm.flatFirst")}</option><option value="percent">{t("gm.percentFirst")}</option>
      </select></label>
      <label className="gp-check" title={t("gm.highestHint")}><input type="checkbox" checked={!!tg.highest} onChange={e => set({ highest: e.target.checked || undefined })} /> {t("gm.highest")}</label>
    </div>
  );
}

/** Damage types, elements or attack tags: typed here, or a list's options (System -> Lists), which then follow the list. */
function Named({ label, hint, placeholder, names, list: from, set }: { label: string; hint?: string; placeholder: string; names: string[]; list?: string;
                                                                       set: (names: string[], list: string | undefined) => void }) {
  const { system } = useSystem(), lists = system.actions.lists;
  return (
    <label title={hint}>{label}
      <span className="named-from">
        {from
          ? <input className="session-input-text" aria-label={label} title={t("gm.fromListHint")} readOnly value={names.join(", ")} />
          : <SavedInput className="session-input-text" aria-label={label} placeholder={placeholder} value={names.join(", ")} onSave={v => set(list(v), undefined)} />}
        {(lists.length > 0 || from) && (
          <select className="select-dropdown" aria-label={t("gm.namesFrom", { name: label.toLowerCase() })} title={t("gm.namesFrom", { name: label.toLowerCase() })} value={from ?? ""}
                  onChange={e => set(names, e.target.value || undefined)}>
            <option value="">{t("gm.typedHere")}</option>
            {lists.map(l => <option key={l.name} value={l.name}>{l.name}</option>)}
          </select>
        )}
      </span>
    </label>
  );
}

/** One rule's card: its kind, amount (a number, or the token's resources and numbers: "DR + 2"), what damage it's about, and what goes past it. */
export function RuleCard({ rule: r, onChange, onRemove, head, words = [] }: { rule: TargetRule; onChange: (r: TargetRule) => void; onRemove: () => void; head?: ReactNode;
                                                                         /** its effect's word params ("Elemento"): "%Elemento" may be picked, the element it was told */ words?: string[] }) {
  const { system: { targets: tg }, resources } = useSystem(), id = useId();
  const known = [...tg.types, ...tg.elements, ...tg.tags, ...words.map(w => (/^[\p{L}\p{N}_]+$/u.test(w) ? `%${w}` : `%{${w}}`))], except = r.except ?? [];
  const amount = (v: string) => {
    const text = v.trim(), { by: _b, ...rest } = r;
    onChange(/^\d*$/.test(text) ? { ...rest, value: Number(text || 0) } : { ...rest, by: text.slice(0, RULE_LIMITS.by) });
  };
  const chips = (list: string[], set: (l: string[]) => void, empty: string, more: string, label: string) => (
    <div className="target-card-line">
      {list.map(x => <button key={x} type="button" className="target-chip" title={t("common.remove")} onClick={() => set(list.filter(y => y !== x))}>{x} ×</button>)}
      {known.some(x => !r.types.includes(x) && !except.includes(x)) ? (
        <select className="select-dropdown" aria-label={label} title={label} value="" onChange={e => { if (e.target.value) set([...list, e.target.value]); }}>
          <option value="">{list.length ? `+ ${more}` : empty}</option>
          {known.filter(x => !r.types.includes(x) && !except.includes(x)).map(x => <option key={x} value={x}>{x}</option>)}
        </select>
      ) : !list.length && empty && <span>{empty}</span>}
    </div>
  );
  return (
    <div className="target-card" role="listitem">
      <div className="target-card-line">
        {head}
        <select className="select-dropdown" aria-label={t("gm.ruleKind")} value={r.kind} onChange={e => onChange({ ...r, kind: e.target.value as RuleKind })}>
          {RULE_KINDS.map(k => <option key={k} value={k}>{t(`gm.rule.${k}`)}</option>)}
        </select>
        {valued(r.kind) && <>
          <SavedInput className="session-input-text target-rule-value" list={id} maxLength={RULE_LIMITS.by} aria-label={t("gm.ruleBy")} title={t("gm.ruleBy")}
                      placeholder="5, DR + 2" value={r.by ?? String(r.value)} onSave={amount} />
          <datalist id={id}>{resources.map(x => <option key={x.id} value={x.name} />)}</datalist>
        </>}
        <button type="button" className="grey-button" aria-label={t("common.remove")} onClick={onRemove}>×</button>
      </div>
      {chips(r.types, types => onChange({ ...r, types }), t("gm.anyType"), t("gm.ruleTypeMore"), t("gm.ruleType"))}
      {known.length > 0 &&
        chips(except, x => { const { except: _e, ...rest } = r; onChange(x.length ? { ...rest, except: x } : rest); }, t("gm.ruleExcept"), t("gm.ruleExcept"), t("gm.ruleExcept"))}
    </div>
  );
}

/** System -> Damage: the rules every token follows, and those of effects that are gone (to give to another, or remove).
 *  An effect's own rules are in its card (System -> Effects). */
export function TokenRulesForm() {
  const { system, tg, set } = useTargets(), effects = system.effects;
  const rule = (i: number, r: TargetRule) => set({ rules: tg.rules.map((x, j) => (j === i ? r : x)) });
  const has = (name: string) => effects.some(e => e.name.toLowerCase() === name.toLowerCase());
  return (
    <div className="target-rules" role="list" aria-label={t("gm.tokenRules")}>
      {tg.rules.map((r, i) => (!r.name || !has(r.name)) && (
        <RuleCard key={i} rule={r} onChange={x => rule(i, x)} onRemove={() => set({ rules: tg.rules.filter((_, j) => j !== i) })}
                  head={r.name ? (
                    <select className="select-dropdown" aria-label={t("gm.ruleEffect")} value={r.name} onChange={e => rule(i, { ...r, name: e.target.value })}>
                      <option value="">{t("gm.ruleAlways")}</option>
                      <option value={r.name}>{r.name} ({t("gm.ruleGone")})</option>
                      {effects.map(e => <option key={e.name} value={e.name}>{e.name}</option>)}
                    </select>
                  ) : undefined} />
      ))}
      {tg.rules.length < RULE_LIMITS.rules && (
        <button type="button" className="grey-button" onClick={() => set({ rules: [...tg.rules, { name: "", kind: "resist", types: [], value: 50 }] })}>+ {t("gm.rule")}</button>
      )}
      <small className="drawer-hint">{t("gm.ruleEffectsHint")}</small>
    </div>
  );
}

export function ArmorForm() {
  const { tg, set, resources } = useTargets();
  return (
    <div className="target-rules" role="group" aria-label={t("gm.armor")}>
      <datalist id="armor-resources">{resources.map(x => <option key={x.id} value={x.name} />)}</datalist>
      <div className="target-rule">
        <select className="select-dropdown" aria-label={t("gm.armor")} value={tg.armorDoes} onChange={e => set({ armorDoes: e.target.value as ArmorDoes })}>
          {ARMOR_DOES.map(w => <option key={w} value={w}>{t(`gm.armorDoes.${w}`)}</option>)}
        </select>
        {(tg.armorDoes === "flat" || tg.armorDoes === "percent") && (<>
          <SavedInput className="session-input-text" list="armor-resources" aria-label={t("gm.armorBy")} placeholder="DR + 2" value={tg.armorBy} onSave={v => set({ armorBy: v.trim() })} />
          {tg.armorDoes === "percent" && <span>%</span>}
        </>)}
      </div>
      {tg.armorDoes !== "off" && (
        <label>{t("gm.armorSpends")} <select className="select-dropdown" aria-label={t("gm.armorSpends")} value={tg.armor} onChange={e => set({ armor: e.target.value })}>
          <option value="">{t("gm.noArmor")}</option>
          {!!tg.armor && !resources.some(x => x.name === tg.armor) && <option value={tg.armor}>{tg.armor}</option>}
          {resources.map(x => <option key={x.id} value={x.name}>{x.name}</option>)}
        </select></label>
      )}
      {tg.armorDoes !== "off" && !!tg.armor && (["armorPc", "armorNpc"] as const).map(k => (
        <label key={k}>{t(`gm.${k}`)} <select className="select-dropdown" aria-label={t(`gm.${k}`)} value={tg[k]} onChange={e => set({ [k]: e.target.value as ArmorWay })}>
          {ARMOR_WAYS.map(w => <option key={w} value={w}>{t(`gm.armorWay.${w}`)}</option>)}
        </select></label>
      ))}
    </div>
  );
}
