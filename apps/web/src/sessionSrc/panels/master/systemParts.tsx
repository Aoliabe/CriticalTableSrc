// systemParts.tsx — the System tab's parts that are the same on a table and in the system workshop: measuring, rolls (dice,
// attacks and saves, criticals), damage and health. They edit the rules of their SystemProvider (systemSource.tsx).
import {
  CHECK_EXAMPLE, CRIT_EFFECTS, MAIN_DICE, MAX_DEFENSES, ROLL_WAYS, bestOf, checkRoll, cleanSystem, criticalDamage, critMultipliesAll, critOf, isD20, threats, worstOf,
  SAVES, SAVE_EFFECTS, SAVE_BY, type SaveBy, GUARD_LASTS, type GuardLasts, TIES, type Ties, type SaveEffects, type SaveRule, type Beats, type CritEffect, type PlayerTargets, type TargetRules, type Criticals, type Diagonals, type Measures, type RollWay, type Rolls,
  DEGREE_DAMAGE, MAX_CRIT_PUTS, MAX_DEGREES, cleanCritPuts, type CritPut, type DegreeDamage, type SaveDegree, LUCK_WAYS, type LuckWay } from "@criticaltable/shared";
import type { ReactNode } from "react";
import { SavedInput } from "../../../ui/SavedField";
import { Section } from "../drawer/Section";
import { ArmorForm, DamageForm, TokenRulesForm } from "./TargetRulesForm";
import { DeathFaintForm, SoakForm, ThresholdsForm } from "./HealthForm";
import { SheetNames } from "./SheetNames";
import { useSystem } from "./systemSource";
import { t } from "../../../i18n/i18n";

const WAYS: Record<RollWay, string> = { total: t("gm.totalHigherBetter"), under: t("gm.underNumber"), pool: t("gm.asManyDiceAs") };
const DIAGONAL: Record<Diagonals, string> = { one: t("gm.1Cell"), alternate: t("gm.1CellThen2"), double: t("gm.2Cells"), exact: t("gm.exactDistance") };
const EXAMPLE = "1d8+4", EXTRA = "1d6";

/** The unit and how diagonals count; `more`: what a table adds (its map's cell distance). */
export function MeasuresSection({ more }: { more?: ReactNode }) {
  const { system, setSystem } = useSystem();
  const m = system.measures, measuring = (patch: Partial<Measures>) => setSystem({ ...system, measures: { ...m, ...patch } });
  return (
    <Section id="system-measuring" title={t("gm.measuring")}>
      <div className="system-form">
        <label className="system-row">{t("gm.unit")} <select className="select-dropdown" aria-label={t("gm.unit")} value={m.unit} onChange={e => measuring({ unit: e.target.value as Measures["unit"] })}>
          <option value="ft">{t("gm.feet")}</option><option value="m">{t("gm.meters")}</option>
        </select></label>
        <label className="system-row">{t("gm.diagonalCountsAs")} <select className="select-dropdown" aria-label={t("gm.diagonalCountsAs")} value={m.diagonals} onChange={e => measuring({ diagonals: e.target.value as Diagonals })}>
          {Object.entries(DIAGONAL).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
        </select></label>
        {more}
      </div>
    </Section>
  );
}

/** How far a save passed or failed (Rolls): each degree's name, from which margin, and what it changes. */
function DegreesForm({ list, onChange }: { list: SaveDegree[]; onChange: (list: SaveDegree[]) => void }) {
  const put = (i: number, patch: Partial<SaveDegree>) => onChange(list.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const fresh = () => { for (let n = list.length + 1; ; n++) { const name = t("gm.degrees.new", { n }); if (!list.some(d => d.name.toLowerCase() === name.toLowerCase())) return name; } };
  return (
    <div className="system-degrees">
      <span title={t("gm.degrees.hint")}>{t("gm.degrees")}</span>
      {list.map((d, i) => (
        <div key={d.name} className="system-degree">
          <SavedInput className="session-input-text" aria-label={t("gm.degrees.name")} maxLength={40} value={d.name} onSave={v => { if (v.trim() && !list.some((x, j) => j !== i && x.name.toLowerCase() === v.trim().toLowerCase())) put(i, { name: v }); }} />
          <select className="select-dropdown" aria-label={t("gm.degrees")} value={d.made ? "made" : "failed"} onChange={e => put(i, { made: e.target.value === "made" })}>
            <option value="made">{t("gm.degrees.made")}</option><option value="failed">{t("gm.degrees.failed")}</option>
          </select>
          <SavedInput type="number" className="session-input-text" min={1} max={99} aria-label={t("gm.degrees.by")} title={t("gm.degrees.by")} value={String(d.by)} onSave={v => put(i, { by: Number(v) })} />
          <select className="select-dropdown" aria-label={t("gm.damage")} value={d.damage ?? ""} onChange={e => put(i, { damage: (e.target.value || undefined) as DegreeDamage | undefined })}>
            <option value="">{t("gm.degrees.damage")}</option>
            {(Object.keys(DEGREE_DAMAGE) as DegreeDamage[]).map(x => <option key={x} value={x}>{t(`gm.degrees.damage.${x}`)}</option>)}
          </select>
          <select className="select-dropdown" aria-label={t("gm.saveEffects")} value={d.effects ?? ""} onChange={e => put(i, { effects: (e.target.value || undefined) as SaveEffects | undefined })}>
            <option value="">{t("gm.degrees.effects")}</option>
            {SAVE_EFFECTS.map(x => <option key={x} value={x}>{t(`gm.saveEffects.${x}`)}</option>)}
          </select>
          <button type="button" className="drawer-close" title={t("common.remove")} aria-label={`${t("common.remove")} ${d.name}`} onClick={() => onChange(list.filter((_, j) => j !== i))}>×</button>
        </div>
      ))}
      {list.length < MAX_DEGREES && <button type="button" className="grey-button" onClick={() => onChange([...list, { name: fresh(), made: false, by: 5 }])}>{t("gm.degrees.add")}</button>}
    </div>
  );
}

/** What every critical does besides its damage (Rolls): the damage's type, and effects put on who it hits. An attack's own come first. */
function CritDoes({ type, puts, onChange }: { type: string; puts: CritPut[]; onChange: (patch: Partial<Criticals>) => void }) {
  const { system } = useSystem(), { types, elements } = system.targets, names = system.effects.map(e => e.name);
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase(), has = (list: string[], name: string) => list.some(x => same(x, name));
  const put = (i: number, patch: Partial<CritPut>) => onChange({ puts: cleanCritPuts(puts.map((p, j) => (j === i ? { ...p, ...patch } : p))) });
  const free = (but?: string) => names.filter(n => (but && same(n, but)) || !puts.some(p => same(p.name, n)));
  return (<>
    {(types.length + elements.length > 0 || type) && (
      <label title={t("gm.critOwnFirst")}>{t("chat.critType")} <select className="select-dropdown" aria-label={t("chat.critType")} value={[...types, ...elements].find(x => same(x, type)) ?? type} onChange={e => onChange({ type: e.target.value })}>
        <option value="">{t("gm.critType.same")}</option>
        {!!type && !has([...types, ...elements], type) && <option value={type}>{type}</option>}
        {types.length > 0 && <optgroup label={t("chat.damageType")}>{types.map(x => <option key={x} value={x}>{x}</option>)}</optgroup>}
        {elements.length > 0 && <optgroup label={t("chat.element")}>{elements.map(x => <option key={x} value={x}>{x}</option>)}</optgroup>}
      </select></label>
    )}
    {(names.length > 0 || puts.length > 0) && (
      <div className="system-degrees">
        <span title={t("gm.critOwnFirst")}>{t("gm.critPuts")}</span>
        {puts.map((p, i) => (
          <div key={p.name} className="system-crit-put">
            <select className="select-dropdown" aria-label={t("chat.effectName")} value={names.find(n => same(n, p.name)) ?? p.name} onChange={e => put(i, { name: e.target.value })}>
              {!has(names, p.name) && <option value={p.name}>{p.name} ({t("gm.ruleGone")})</option>}
              {free(p.name).map(n => <option key={n} value={n}>{n}</option>)}
            </select>
            <SavedInput className="session-input-text" maxLength={12} aria-label={t("effects.duration")} title={t("effects.duration")} placeholder={t("chat.turns")} value={p.turns ?? ""} onSave={v => put(i, { turns: v })} />
            <button type="button" className="drawer-close" title={t("common.remove")} aria-label={`${t("common.remove")} ${p.name}`} onClick={() => onChange({ puts: puts.filter((_, j) => j !== i) })}>×</button>
          </div>
        ))}
        {puts.length < MAX_CRIT_PUTS && free().length > 0 && <button type="button" className="grey-button" onClick={() => onChange({ puts: [...puts, { name: free()[0]! }] })}>+ {t("chat.effect")}</button>}
      </div>
    )}
  </>);
}

/** Dice, attacks and saves, criticals. */
export function RollsPart() {
  const { system, resources, setSystem } = useSystem();
  const c = system.criticals, set = (patch: Partial<Criticals>) => setSystem({ ...system, criticals: { ...c, ...patch } });
  const check = (name: "sheetThreat" | "sheetTimes" | "confirm" | "missOn1" | "hitOnBest" | "extra", label: string) => (
    <label className="gp-check"><input type="checkbox" checked={c[name]} onChange={e => set({ [name]: e.target.checked })} /> {label}</label>
  );
  const r = system.rolls, pool = r.way === "pool", [from, to] = threats(r);
  // other dice: their best is the critical, until it's said otherwise
  const roll = (patch: Partial<Rolls>) => { const rolls = { ...r, ...patch }; setSystem(cleanSystem({ ...system, rolls, criticals: { ...c, ...Object.keys(patch).every(k => k !== "die" && k !== "count" && k !== "way" && k !== "explode") ? {} : { threat: bestOf(rolls) } } })); };
  const number = CHECK_EXAMPLE[r.way];
  const tg = system.targets, aiming = (patch: Partial<TargetRules>) => setSystem(cleanSystem({ ...system, targets: { ...tg, ...patch } }));
  const { times } = critOf(c, { threat: 20, times: 2 }), example = criticalDamage(EXAMPLE, c.effect, times), multiplies = c.effect !== "none";
  return (<>
    <Section id="system-rolls" title={t("common.rolls")}>
      <div className="system-form">
        <div className="system-row">{t("gm.dice")}
          <span>
            {!pool && <SavedInput type="number" className="session-input-text" min={1} max={5} aria-label={t("gm.howManyDice")} value={String(r.count)} onSave={v => roll({ count: Number(v) })} />}
            <select className="select-dropdown" aria-label={t("gm.mainDie")} value={r.die} onChange={e => roll({ die: Number(e.target.value) })}>
              {MAIN_DICE.map(d => <option key={d} value={d}>d{d}</option>)}
            </select>
          </span>
        </div>
        <label>{t("gm.whatCounts")} <select className="select-dropdown" aria-label={t("gm.whatCounts")} value={r.way} onChange={e => roll({ way: e.target.value as RollWay })}>
          {ROLL_WAYS.map(w => <option key={w} value={w}>{WAYS[w]}</option>)}
        </select></label>
        {pool ? (<>
          <label className="system-row">{t("gm.dieSucceedsWith")}
            <span><SavedInput type="number" className="session-input-text" min={2} max={r.die} aria-label={t("gm.dieSucceedsWith")} value={String(r.success)} onSave={v => roll({ success: Number(v) })} /> {r.success < r.die ? t("gm.orMore") : ""}</span>
          </label>
          <label className="gp-check"><input type="checkbox" checked={r.explode} onChange={e => roll({ explode: e.target.checked })} /> {t("gm.diceExplode")}</label>
        </>) : null}
        <label className="gp-check"><input type="checkbox" checked={r.advantage} onChange={e => roll({ advantage: e.target.checked })} /> {t("gm.advantageDisadvantage")}</label>
        {r.advantage && <label title={t("gm.luckHint")}>{t("gm.luckAdds")} <select className="select-dropdown" aria-label={t("gm.luckAdds")} value={r.luck} onChange={e => roll({ luck: e.target.value as LuckWay })}>
          {LUCK_WAYS.map(w => <option key={w} value={w}>{t(`gm.luck.${w}`)}</option>)}
        </select></label>}
        {r.advantage && pool && <label className="system-row">{t("gm.luckDice")}
          <span><SavedInput type="number" className="session-input-text" min={1} max={5} aria-label={t("gm.luckDice")} value={String(r.luckDice)} onSave={v => roll({ luckDice: Number(v) })} /></span>
        </label>}
        <p className="system-example"><span>{r.way === "total" ? `+${number}` : number}</span><i aria-hidden="true" /><strong>{checkRoll(r, number)}</strong></p>
        {r.advantage && <p className="system-example"><span>adv {r.way === "total" ? `+${number}` : number}</span><i aria-hidden="true" /><strong>{checkRoll(r, number, "adv")}</strong></p>}
      </div>
    </Section>
    <Section id="system-attacks" title={t("gm.attacksSaves")}>
      <div className="system-form">
        <SheetNames title={t("gm.attackFrom")} value={tg.attackFrom} onChange={attackFrom => aiming({ attackFrom })} />
        <label>{t("gm.playersOnTargets")} <select className="select-dropdown" aria-label={t("gm.playersOnTargets")} value={tg.players}
                onChange={e => aiming({ players: e.target.value as PlayerTargets })}>
          <option value="apply">{t("gm.targetsApply")}</option><option value="approve">{t("gm.targetsApprove")}</option>
        </select></label>
        <div className="target-rules" role="list" aria-label={t("gm.defense")} title={t("gm.defense.hint")}>
          <strong>{t("gm.defense")}</strong>
          <div className="target-rule">
            {tg.defense.length ? tg.defense.map(n => (
              <button key={n} type="button" className="target-chip" role="listitem" title={t("common.remove")} onClick={() => aiming({ defense: tg.defense.filter(v => v !== n) })}>{n} ×</button>
            )) : <span>{t("gm.noDefense")}</span>}
          </div>
          {tg.defense.length < MAX_DEFENSES && (
            <select className="select-dropdown" aria-label={t("gm.defense.add")} value="" onChange={e => { if (e.target.value) aiming({ defense: [...tg.defense, e.target.value] }); }}>
              <option value="">+ {t("gm.defense.add")}</option>
              {resources.filter(x => !tg.defense.some(n => n.toLowerCase() === x.name.toLowerCase())).map(x => <option key={x.id} value={x.name}>{x.name}</option>)}
            </select>
          )}
        </div>
        {tg.defense.length > 0 && (<>
          <label>{t("gm.hitsAt")} <select className="select-dropdown" aria-label={t("gm.hitsAt")} value={tg.beats} onChange={e => aiming({ beats: e.target.value as Beats })}>
            <option value="ge">{t("gm.beatsGe")}</option><option value="gt">{t("gm.beatsGt")}</option>
          </select></label>
          <label className="system-row">{t("gm.critMargin")}
            <span><SavedInput type="number" className="session-input-text" min={0} max={99} aria-label={t("gm.critMargin")} value={String(tg.margin)} onSave={v => aiming({ margin: Number(v) })} /></span>
          </label>
          {!pool && check("hitOnBest", t("gm.naturalHits", { n: bestOf(r) }))}
        </>)}
        {!pool && check("missOn1", t("gm.naturalMisses", { n: worstOf(r) }))}
        <SheetNames title={t("gm.saveFrom")} value={tg.saveFrom} onChange={saveFrom => aiming({ saveFrom })} />
        <label title={t("gm.saveBy.hint")}>{t("gm.saveBy")} <select className="select-dropdown" aria-label={t("gm.saveBy")} value={tg.saveBy} onChange={e => aiming({ saveBy: e.target.value as SaveBy })}>
          {SAVE_BY.map(x => <option key={x} value={x}>{t(`gm.saveBy.${x}`)}</option>)}
        </select></label>
        <label title={t("gm.guardLasts.hint")}>{t("gm.guardLasts")} <select className="select-dropdown" aria-label={t("gm.guardLasts")} value={tg.guardLasts} onChange={e => aiming({ guardLasts: e.target.value as GuardLasts })}>
          {GUARD_LASTS.map(x => <option key={x} value={x}>{t(`gm.guardLasts.${x}`)}</option>)}
        </select></label>
        <label className="gp-check" title={t("gm.reactWait.hint")}><input type="checkbox" checked={tg.reactWait} onChange={e => aiming({ reactWait: e.target.checked })} /> {t("gm.reactWait")}</label>
        <label title={t("gm.ties.hint")}>{t("gm.ties")} <select className="select-dropdown" aria-label={t("gm.ties")} value={tg.ties} onChange={e => aiming({ ties: e.target.value as Ties })}>
          {TIES.map(x => <option key={x} value={x}>{t(`gm.ties.${x}`)}</option>)}
        </select></label>
        <label>{t("gm.saveLeaves")} <select className="select-dropdown" aria-label={t("gm.saveLeaves")} value={tg.save} onChange={e => aiming({ save: e.target.value as SaveRule })}>
          {SAVES.map(x => <option key={x} value={x}>{t(`gm.save.${x}`)}</option>)}
        </select></label>
        <label>{t("gm.saveEffects")} <select className="select-dropdown" aria-label={t("gm.saveEffects")} value={tg.saveEffects} onChange={e => aiming({ saveEffects: e.target.value as SaveEffects })}>
          {SAVE_EFFECTS.map(x => <option key={x} value={x}>{t(`gm.saveEffects.${x}`)}</option>)}
        </select></label>
        <DegreesForm list={tg.degrees} onChange={degrees => aiming({ degrees })} />
      </div>
    </Section>
    {!pool && <Section id="system-criticals" title={t("gm.criticals")}>
      <div className="system-form">
        <label className="system-row">{r.count > 1 ? t("gm.diceShow") : t("gm.dShows", { die: r.die })}
          <span><SavedInput type="number" className="session-input-text" min={from} max={to} aria-label={t("gm.criticalFrom")} value={String(c.threat)} onSave={v => set({ threat: Number(v) })} /> {c.threat === bestOf(r) ? "" : r.way === "under" ? t("gm.orLess") : t("gm.orMore")}</span>
        </label>
        {isD20(r) && check("sheetThreat", t("gm.whatSheetSays19"))}
        <label>{t("gm.damageCritical")} <select className="select-dropdown" aria-label={t("gm.damageCritical")} value={c.effect} onChange={e => set({ effect: e.target.value as CritEffect })}>
          {CRIT_EFFECTS.map(x => <option key={x} value={x}>{t(`gm.critDamage.${x}`)}</option>)}
        </select></label>
        {multiplies && (
          <>
            <label className="system-row">{t("gm.times")}
              <span><SavedInput type="number" className="session-input-text" min={2} max={10} aria-label={t("gm.times")} value={String(c.times)} onSave={v => set({ times: Number(v) })} /></span>
            </label>
            {check("sheetTimes", t("gm.whatSheetSaysX3"))}
          </>
        )}
        <p className="system-example"><span>{EXAMPLE}</span><i aria-hidden="true" /><strong>{example.times > 1 ? `(${example.roll}) × ${example.times}` : example.roll}</strong></p>
        <p className="system-example"><span>{t("gm.actions.extra")} {EXTRA}</span><i aria-hidden="true" /><strong>{critMultipliesAll(c.effect) ? `${EXTRA} × ${times}` : EXTRA}</strong></p>
        {multiplies && check("extra", t("gm.criticalExtra"))}
        {check("confirm", t("gm.rolledAgainConfirm"))}
        <CritDoes type={c.type} puts={c.puts} onChange={set} />
      </div>
    </Section>}
  </>);
}

export const DamagePart = () => (<>
  <Section id="system-damage" title={t("gm.damageSection")}><DamageForm /></Section>
  <Section id="system-token-rules" title={t("gm.tokenRules")}><TokenRulesForm /></Section>
  <Section id="system-armor" title={t("gm.armor")}><ArmorForm /></Section>
</>);

export const HealthPart = () => (<>
  <Section id="system-soak" title={t("gm.soak")}><SoakForm /></Section>
  <Section id="system-down" title={t("gm.deathFaint")}><DeathFaintForm /></Section>
  <Section id="system-thresholds" title={t("gm.thresholds")}><ThresholdsForm /></Section>
</>);
