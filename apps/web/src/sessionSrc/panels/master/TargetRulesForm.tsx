// TargetRulesForm.tsx — System → Damage: the damage types and elements the master names, and the rules tokens follow while they have
// an effect of the rule's name, or always (resistance, vulnerability, immunity, flat reduction, less healing, max roll), each about some
// types and elements, or all damage; its amount a number, or the value of one of the token's resources.
import { ARMOR_DOES, DAMAGE_STACKING, DOWN_WAYS, TOKEN_KINDS, type DownWay, type DamageStacking, ARMOR_WAYS, MARK_LIMITS, type ArmorDoes, type ArmorWay, RULE_KINDS, RULE_LIMITS, cleanSystem, type MarkStep, type RuleKind, type RuleOrder, type TargetRule, type TargetRules } from "@criticaltable/shared";
import { SavedInput } from "../../../ui/SavedField";
import { SheetNames } from "./SheetNames";
import { KIND_NAMES } from "../tokens/kinds";
import { chooseSystem } from "../../store/actions";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

const valued = (k: RuleKind) => k !== "immune" && k !== "max";
const list = (v: string) => v.split(",").map(x => x.trim()).filter(Boolean);

export function TargetRulesForm() {
  const system = useTable(s => s.system), tg = system.targets, effects = system.effects;
  const set = (patch: Partial<TargetRules>) => chooseSystem(cleanSystem({ ...system, targets: { ...tg, ...patch } }));
  const rule = (i: number, patch: Partial<TargetRule>) => set({ rules: tg.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const resources = useTable(s => s.resources), marks = tg.marks;
  const mark = (patch: Partial<typeof marks>) => set({ marks: { ...marks, ...patch } });
  const step = (i: number, patch: Partial<MarkStep>) => mark({ steps: marks.steps.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const first = effects[0]?.name ?? t("gm.newRule", { n: tg.rules.length + 1 });
  return (
    <div className="system-form">
      <label>{t("gm.damageTypes")}
        <SavedInput className="session-input-text" aria-label={t("gm.damageTypes")} placeholder="slashing, piercing" value={tg.types.join(", ")} onSave={v => set({ types: list(v) })} />
      </label>
      <label>{t("gm.elements")}
        <SavedInput className="session-input-text" aria-label={t("gm.elements")} placeholder="fire, cold" value={tg.elements.join(", ")} onSave={v => set({ elements: list(v) })} />
      </label>
      <SheetNames title={t("gm.attackFrom")} value={tg.attackFrom} onChange={attackFrom => set({ attackFrom })} />
      <SheetNames title={t("gm.damageFrom")} value={tg.damageFrom} onChange={damageFrom => set({ damageFrom })} />
      <label>{t("gm.stacking")} <select className="select-dropdown" aria-label={t("gm.stacking")} value={tg.stacking} onChange={e => set({ stacking: e.target.value as DamageStacking })}>
        {DAMAGE_STACKING.map(k => <option key={k} value={k}>{t(`gm.stacking.${k}`)}</option>)}
      </select></label>
      <label>{t("gm.reductionOrder")} <select className="select-dropdown" aria-label={t("gm.reductionOrder")} value={tg.order} onChange={e => set({ order: e.target.value as RuleOrder })}>
        <option value="flat">{t("gm.flatFirst")}</option><option value="percent">{t("gm.percentFirst")}</option>
      </select></label>
      <div className="target-rules" role="list" aria-label={t("gm.tokenRules")}>
        <strong>{t("gm.tokenRules")}</strong>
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
      <div className="target-rules" role="list" aria-label={t("gm.soak")}>
        <strong>{t("gm.soak")}</strong>
        {tg.soak.map((n, i) => (
          <div key={i} className="target-rule sheet-pick" role="listitem">
            <span>{i + 1}.</span>
            <select className="select-dropdown" aria-label={t("gm.soakResource")} value={n} onChange={e => set({ soak: tg.soak.map((x, j) => (j === i ? e.target.value : x)) })}>
              {!resources.some(x => x.name === n) && <option value={n}>{n}</option>}
              {resources.map(x => <option key={x.id} value={x.name}>{x.name}</option>)}
            </select>
            <button type="button" className="grey-button" aria-label={t("common.remove")} onClick={() => set({ soak: tg.soak.filter((_, j) => j !== i) })}>×</button>
          </div>
        ))}
        {tg.soak.length < MARK_LIMITS.soak && resources.some(x => !tg.soak.includes(x.name)) && (
          <button type="button" className="grey-button" onClick={() => set({ soak: [...tg.soak, resources.find(x => !tg.soak.includes(x.name))!.name] })}>+ {t("gm.soakResource")}</button>
        )}
      </div>
      <div className="target-rules" role="group" aria-label={t("gm.deathFaint")}>
        <strong>{t("gm.deathFaint")}</strong>
        {!tg.soak.length ? <small className="drawer-hint">{t("gm.downNeedsSoak")}</small> : TOKEN_KINDS.map(k => (
          <div key={k} className="target-rule">
            <span>{KIND_NAMES[k].many}</span>
            <select className="select-dropdown" aria-label={`${t("gm.deathFaint")}: ${KIND_NAMES[k].many}`} value={tg.down[k].does} onChange={e => set({ down: { ...tg.down, [k]: { ...tg.down[k], does: e.target.value as DownWay } } })}>
              {DOWN_WAYS.map(w => <option key={w} value={w}>{t(`gm.down.${w}`)}</option>)}
            </select>
            {tg.down[k].does !== "none" && (<>
              <span>{t("gm.downBelow", { res: tg.soak[tg.soak.length - 1]! })}</span>
              <SavedInput type="number" className="session-input-text target-rule-value" min={-999} max={9999} aria-label={`${t("gm.downBelow", { res: tg.soak[tg.soak.length - 1]! })} (${KIND_NAMES[k].many})`} value={String(tg.down[k].below)} onSave={v => set({ down: { ...tg.down, [k]: { ...tg.down[k], below: Number(v) } } })} />
            </>)}
          </div>
        ))}
      </div>
      <div className="target-rules" role="list" aria-label={t("gm.thresholds")}>
        <strong>{t("gm.thresholds")}</strong>
        <datalist id="threshold-resources">{resources.map(x => <option key={x.id} value={x.name} />)}</datalist>
        {marks.steps.map((x, i) => (
          <div key={i} className="target-rule" role="listitem">
            <span>{t("gm.damageAtLeast")}</span>
            <SavedInput className="session-input-text" list="threshold-resources" aria-label={t("gm.thresholdAt")} placeholder="Major, 10" value={x.at} onSave={v => step(i, { at: v.trim() })} />
            <span>→</span>
            <SavedInput type="number" className="session-input-text target-rule-value" min={0} max={MARK_LIMITS.n} aria-label={t("gm.marksMade")} value={String(x.n)} onSave={v => step(i, { n: Number(v) })} />
            <span>{t("gm.marks")}</span>
            <button type="button" className="grey-button" aria-label={t("common.remove")} onClick={() => mark({ steps: marks.steps.filter((_, j) => j !== i) })}>×</button>
          </div>
        ))}
        {marks.steps.length > 0 && (<>
          <div className="target-rule">
            <span>{t("gm.belowFirst")}</span>
            <SavedInput type="number" className="session-input-text target-rule-value" min={0} max={MARK_LIMITS.n} aria-label={t("gm.belowFirst")} value={String(marks.below)} onSave={v => mark({ below: Number(v) })} />
            <span>{t("gm.marks")}</span>
          </div>
          <div className="target-rule">
            <span>{t("gm.everyOver")}</span>
            <SavedInput type="number" className="session-input-text target-rule-value" min={0} max={MARK_LIMITS.every} aria-label={t("gm.everyOver")} value={String(marks.every)} onSave={v => mark({ every: Number(v) })} />
          </div>
        </>)}
        {marks.steps.length < MARK_LIMITS.steps && (
          <button type="button" className="grey-button" onClick={() => mark({ steps: [...marks.steps, { at: resources[0]?.name ?? "10", n: marks.steps.length + 2 }] })}>+ {t("gm.threshold")}</button>
        )}
      </div>
      <div className="target-rules" role="group" aria-label={t("gm.armor")}>
        <strong>{t("gm.armor")}</strong>
        <div className="target-rule">
          <select className="select-dropdown" aria-label={t("gm.armor")} value={tg.armorDoes} onChange={e => set({ armorDoes: e.target.value as ArmorDoes })}>
            {ARMOR_DOES.map(w => <option key={w} value={w}>{t(`gm.armorDoes.${w}`)}</option>)}
          </select>
          {(tg.armorDoes === "flat" || tg.armorDoes === "percent") && (<>
            <SavedInput className="session-input-text" list="threshold-resources" aria-label={t("gm.armorBy")} placeholder="DR + 2" value={tg.armorBy} onSave={v => set({ armorBy: v.trim() })} />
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
    </div>
  );
}
