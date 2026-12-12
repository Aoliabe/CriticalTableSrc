// TargetRulesForm.tsx — System → Damage: the damage types and elements the master names (DamageForm), the rules tokens follow while
// they have an effect of the rule's name, or always (TokenRulesForm: resistance, vulnerability, immunity, flat reduction, less healing,
// max roll), each about some types and elements, or all damage, its amount a number or the value of one of the token's resources; and
// what armor does (ArmorForm). What damage goes through and what happens to a token after is in HealthForm.tsx.
import { ARMOR_DOES, DAMAGE_STACKING, ARMOR_WAYS, type ArmorDoes, type ArmorWay, RULE_KINDS, RULE_LIMITS, cleanSystem, type DamageStacking, type RuleKind, type RuleOrder, type TargetRule, type TargetRules } from "@criticaltable/shared";
import { SavedInput } from "../../../ui/SavedField";
import { SheetNames } from "./SheetNames";
import { chooseSystem } from "../../store/actions";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

const valued = (k: RuleKind) => k !== "immune" && k !== "max";
const list = (v: string) => v.split(",").map(x => x.trim()).filter(Boolean);

/** The table's rules for targets, and a way to change some of them. */
export function useTargets() {
  const system = useTable(s => s.system), tg = system.targets;
  const set = (patch: Partial<TargetRules>) => chooseSystem(cleanSystem({ ...system, targets: { ...tg, ...patch } }));
  return { system, tg, set };
}

export function DamageForm() {
  const { tg, set } = useTargets();
  return (
    <div className="system-form">
      <label>{t("gm.damageTypes")}
        <SavedInput className="session-input-text" aria-label={t("gm.damageTypes")} placeholder="slashing, piercing" value={tg.types.join(", ")} onSave={v => set({ types: list(v) })} />
      </label>
      <label>{t("gm.elements")}
        <SavedInput className="session-input-text" aria-label={t("gm.elements")} placeholder="fire, cold" value={tg.elements.join(", ")} onSave={v => set({ elements: list(v) })} />
      </label>
      <SheetNames title={t("gm.damageFrom")} value={tg.damageFrom} onChange={damageFrom => set({ damageFrom })} />
      <label>{t("gm.stacking")} <select className="select-dropdown" aria-label={t("gm.stacking")} value={tg.stacking} onChange={e => set({ stacking: e.target.value as DamageStacking })}>
        {DAMAGE_STACKING.map(k => <option key={k} value={k}>{t(`gm.stacking.${k}`)}</option>)}
      </select></label>
      <label>{t("gm.reductionOrder")} <select className="select-dropdown" aria-label={t("gm.reductionOrder")} value={tg.order} onChange={e => set({ order: e.target.value as RuleOrder })}>
        <option value="flat">{t("gm.flatFirst")}</option><option value="percent">{t("gm.percentFirst")}</option>
      </select></label>
    </div>
  );
}

export function TokenRulesForm() {
  const { system, tg, set } = useTargets(), effects = system.effects, resources = useTable(s => s.resources);
  const rule = (i: number, patch: Partial<TargetRule>) => set({ rules: tg.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const first = effects[0]?.name ?? t("gm.newRule", { n: tg.rules.length + 1 });
  return (
    <div className="target-rules" role="list" aria-label={t("gm.tokenRules")}>
      {tg.rules.map((r, i) => (
        <div key={i} className="target-card" role="listitem">
          <div className="target-card-line">
            <select className="select-dropdown" aria-label={t("gm.ruleEffect")} value={r.name} onChange={e => rule(i, { name: e.target.value })}>
              <option value="">{t("gm.ruleAlways")}</option>
              {r.name && !effects.some(e => e.name === r.name) && <option value={r.name}>{r.name}</option>}
              {effects.map(e => <option key={e.name} value={e.name}>{e.name}</option>)}
            </select>
            <button type="button" className="grey-button" aria-label={t("common.remove")} onClick={() => set({ rules: tg.rules.filter((_, j) => j !== i) })}>×</button>
          </div>
          <div className="target-card-line">
            <select className="select-dropdown" aria-label={t("gm.ruleKind")} value={r.kind} onChange={e => rule(i, { kind: e.target.value as RuleKind })}>
              {RULE_KINDS.map(k => <option key={k} value={k}>{t(`gm.rule.${k}`)}</option>)}
            </select>
          </div>
          {valued(r.kind) && (
            <div className="target-card-line">
              <select className="select-dropdown" aria-label={t("gm.ruleBy")} title={t("gm.ruleBy")} value={r.by ?? ""}
                      onChange={e => { const { by: _b, ...rest } = r; set({ rules: tg.rules.map((x, j) => (j === i ? (e.target.value ? { ...rest, by: e.target.value } : rest) : x)) }); }}>
                <option value="">{t("gm.ruleByNumber")}</option>
                {r.by && !resources.some(x => x.name === r.by) && <option value={r.by}>{r.by}</option>}
                {resources.map(x => <option key={x.id} value={x.name}>{x.name}</option>)}
              </select>
              {!r.by && <SavedInput type="number" className="session-input-text target-rule-value" min={0} max={r.kind === "reduce" ? 999 : 100} aria-label={t("gm.ruleValue")} value={String(r.value)} onSave={v => rule(i, { value: Number(v) })} />}
            </div>
          )}
          <div className="target-card-line">
            {r.types.map(x => (
              <button key={x} type="button" className="target-chip" title={t("common.remove")} onClick={() => rule(i, { types: r.types.filter(y => y !== x) })}>{x} ×</button>
            ))}
            {[...tg.types, ...tg.elements].some(x => !r.types.includes(x)) ? (
              <select className="select-dropdown" aria-label={t("gm.ruleType")} title={t("gm.ruleType")} value="" onChange={e => { if (e.target.value) rule(i, { types: [...r.types, e.target.value] }); }}>
                <option value="">{r.types.length ? `+ ${t("gm.ruleTypeMore")}` : t("gm.anyType")}</option>
                {[...tg.types, ...tg.elements].filter(x => !r.types.includes(x)).map(x => <option key={x} value={x}>{x}</option>)}
              </select>
            ) : !r.types.length && <span>{t("gm.anyType")}</span>}
          </div>
        </div>
      ))}
      {tg.rules.length < RULE_LIMITS.rules && (
        <button type="button" className="grey-button" onClick={() => set({ rules: [...tg.rules, { name: first, kind: "resist", types: [], value: 50 }] })}>+ {t("gm.rule")}</button>
      )}
    </div>
  );
}

export function ArmorForm() {
  const { tg, set } = useTargets(), resources = useTable(s => s.resources);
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
